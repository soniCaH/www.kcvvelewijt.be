/**
 * KCVV API — the Worker's composition (#3987). `index.ts` is the entry and
 * exports nothing but the default handler and the Durable Object class, since
 * Cloudflare reads every named export of the main module as an entrypoint.
 *
 * Implements PsdApi from @kcvv/api-contract using HttpApiBuilder.
 * Proxies ProSoccerData API calls with Cloudflare KV caching.
 *
 * Per-request handler: env (KV namespace, secrets) is injected fresh each
 * request via WorkerEnvService, so we build and dispose the runtime per-request.
 */
import {
  FetchHttpClient,
  HttpClient,
  HttpRouter,
  HttpServer,
} from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { Cause, Clock, ConfigProvider, Effect, Layer } from "effect";
import { PsdApi } from "@kcvv/api-contract";
import { WorkerEnvService, type WorkerEnv } from "./env";
import { workerConfigProvider } from "./config";
import { PsdTeamClientService } from "./sync/psd-team-client";
import { PsdService } from "./psd/service";
import { PsdGateService } from "./psd/gate";
import { BackgroundRunnerService } from "./psd/background";
import { KvCacheService, TypedKvCacheService } from "./cache/kv-cache";
import { MatchesHandlers } from "./handlers/matches";
import { OpponentHandlers } from "./handlers/opponent";
import { RankingHandlers } from "./handlers/ranking";
import { RelatedHandlers } from "./handlers/related";
import { SearchHandlers } from "./handlers/search";
import { FormsHandlers } from "./handlers/forms";
import { EmailTransportService } from "./email/resend";
import { EmbeddingService } from "./search/embedding";
import { VectorizeService } from "./search/vectorize";
import { AiAnswerService } from "./search/ai-answer";
import { SearchRateLimiterService } from "./search/rate-limiter";
import {
  runSanityIndexSync,
  type PrunePhaseOutcome,
} from "./search/sanity-index-sync";
import { pruneJobOutcome, type JobOutcome } from "./search/prune-outcome";
import { SanityClientService } from "./sanity/client";
import { SanityMutationService } from "./sanity/mutation";
import { SanityProjectionService } from "./sanity/projection";
import {
  BIRTHDAY_CRON,
  BIRTHDAY_JOB,
  runBirthdayPost,
} from "./sync/birthday-post";
import { cleanupJobOutcome } from "./sync/cleanup-outcome";
import { runSync } from "./sync/psd-sanity-sync";
import {
  runStaffGapsCheck,
  STAFF_GAPS_CRON,
  STAFF_GAPS_JOB,
} from "./sync/staff-gaps-check";
import { handleIndexWebhook } from "./webhooks/index-handler";
import { handleDartsPaidWebhook } from "./webhooks/darts-paid-handler";
import { reportScheduledJobOutcome } from "./psd/job-alert";
import { refuseUnlessBffKey } from "./auth/bff-key";

/**
 * What the Worker reaches the outside world through. Production gives the
 * fetch client and the real Sanity client; a test of an entry point gives a
 * fake `HttpClient` and `SanityClientService.layerTest`, so no test replaces
 * the global `fetch` (spec #3965 seam 4, #3987). Every outgoing call below
 * goes through these two layers, and they are provided here, at the entry
 * point, once.
 */
export interface WorkerEdges {
  readonly http: Layer.Layer<HttpClient.HttpClient>;
  readonly sanityClient: Layer.Layer<SanityClientService>;
}

export const productionEdges: WorkerEdges = {
  http: FetchHttpClient.layer,
  sanityClient: SanityClientService.layer,
};

/**
 * The service layers every entry point provides: the HTTP app, the webhooks
 * and the scheduled jobs. A layer sits above the layers it reads, so the env
 * layer is the last one and `Layer.provideMerge` keeps the config provider in
 * what the stack outputs (#3943 rule 9).
 */
const buildServices = (
  env: WorkerEnv,
  ctx: ExecutionContext,
  edges: WorkerEdges,
) =>
  Layer.empty.pipe(
    Layer.provideMerge(EmailTransportService.layerWithoutDependencies),
    Layer.provideMerge(SearchRateLimiterService.layer),
    Layer.provideMerge(EmbeddingService.layer),
    Layer.provideMerge(VectorizeService.layer),
    Layer.provideMerge(AiAnswerService.layer),
    Layer.provideMerge(PsdService.layerWithoutDependencies),
    // The sync's raw PSD rows (the nightly job reads them).
    Layer.provideMerge(PsdTeamClientService.layerWithoutDependencies),
    // Reads the runner, the gate, KV and the client once, so it sits above all
    // of them: a wrong order leaves a requirement open and does not compile
    // (#3979).
    Layer.provideMerge(TypedKvCacheService.layerWithoutDependencies),
    // The SWR background runner keeps the read path fresh without storming
    // PSD (#2328).
    Layer.provideMerge(BackgroundRunnerService.layer(env, ctx)),
    // One Sanity client for both services and the webhooks (#3986).
    Layer.provideMerge(SanityProjectionService.layerWithoutDependencies),
    Layer.provideMerge(SanityMutationService.layerWithoutDependencies),
    Layer.provideMerge(edges.sanityClient),
    // Global PSD gate (token bucket + single-flight). Below SanityMutationService
    // on purpose: the portrait download takes a gate token too (#3469).
    Layer.provideMerge(PsdGateService.layer),
    Layer.provideMerge(KvCacheService.layer),
    // The one network: PSD, Sanity's portrait download and every Slack POST.
    Layer.provideMerge(edges.http),
    Layer.provideMerge(WorkerEnvService.layer(env)),
  );

/**
 * Creates an application layer that builds the PsdApi runtime wired with live service implementations and the provided worker environment.
 *
 * The service layers go to the router with `HttpRouter.provideRequest` (a
 * handler's services are per-request requirements) and, for a ported group
 * that reads them at build, with `Layer.provide`; and `Layer.provideMerge` of
 * `WorkerEnvService.layer` keeps the config provider in what they output, so a config
 * read inside a handler sees it.
 *
 * @param env - The Worker environment (bindings such as KV namespaces and secrets) to supply to the runtime
 * @returns A Layer supplying the PsdApi implementation composed with live services (matches, ranking, search, embedding, vectorization, HTTP client, KV cache) and required platform services
 */
const buildAppLayer = (
  env: WorkerEnv,
  ctx: ExecutionContext,
  edges: WorkerEdges,
) => {
  const services = buildServices(env, ctx, edges);
  return HttpApiBuilder.layer(PsdApi).pipe(
    Layer.provide([
      MatchesHandlers,
      OpponentHandlers,
      RankingHandlers,
      RelatedHandlers,
      SearchHandlers,
      FormsHandlers,
    ]),
    // Two lines while groups are ported (#3954): a group that still reads in
    // its handler bodies needs `provideRequest`; a ported group (ranking, matches, opponent,
    // search, related, forms) reads at build and needs the plain `Layer.provide`.
    HttpRouter.provideRequest(services),
    Layer.provide(services),
    Layer.provide(HttpServer.layerServices),
  );
};

/**
 * Runs a signed webhook with the Worker's services. The layer is provided
 * before the catch, so a layer that fails to build also answers the generic
 * 500, and nothing about the failure reaches the response body.
 */
const runWebhook = (
  handler: (
    request: Request,
  ) => Effect.Effect<
    Response,
    never,
    Layer.Success<ReturnType<typeof buildServices>>
  >,
  request: Request,
  services: ReturnType<typeof buildServices>,
) =>
  Effect.runPromise(
    Effect.suspend(() => handler(request)).pipe(
      Effect.provide(services),
      Effect.catchCause((cause) =>
        Effect.sync(() => {
          console.error("[webhook] unhandled error:", Cause.pretty(cause));
          return Response.json(
            { ok: false, code: "internal_error" },
            { status: 500 },
          );
        }),
      ),
    ),
  );

/** Settles a scheduled job into an outcome instead of throwing, so the
 * caller reports from a `const` rather than a `let` straddling a try/catch.
 * Logging the failure here keeps every cron on one format. Carries `run()`'s
 * resolved value on success (#2855 review) — a caller that needs it (the
 * search-index sweep's prunePhase) reads it off `outcome.value`. */
type SettledJob<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: unknown };

const settleJob = async <T>(
  job: string,
  run: () => Promise<T>,
): Promise<SettledJob<T>> => {
  try {
    const value = await run();
    return { ok: true, value };
  } catch (error) {
    console.error(
      `[scheduled] ${job} failed:`,
      String(error),
      error instanceof Error ? error.stack : "",
    );
    return { ok: false, error };
  }
};

/** Logs the job's own wall-clock, success or failure, from the `Clock`. */
const withWallClock = <A, E, R>(job: string, effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const startedAt = yield* Clock.currentTimeMillis;
    return yield* effect.pipe(
      Effect.ensuring(
        Effect.gen(function* () {
          const elapsed = (yield* Clock.currentTimeMillis) - startedAt;
          yield* Effect.log(`[scheduled] ${job} wall-clock: ${elapsed}ms`);
        }),
      ),
    );
  });

/**
 * The Worker, over the edges it talks through. `export default` below is the
 * production Worker; a test of an entry point (the `fetch` path and the five
 * `scheduled` paths: `tests/worker.workerd.test.ts`) builds its own over fakes.
 */
export const makeWorker = (edges: WorkerEdges) => ({
  async fetch(
    request: Request,
    env: WorkerEnv,
    ctx: ExecutionContext,
  ): Promise<Response> {
    // Webhook routes use Effect internally but keep raw Request/Response entry point
    if (
      request.method === "POST" &&
      new URL(request.url).pathname === "/webhooks/index"
    ) {
      return runWebhook(
        handleIndexWebhook,
        request,
        buildServices(env, ctx, edges),
      );
    }

    // Darts `Betaald` mail (#3812): same signed-webhook shape as /webhooks/index.
    if (
      request.method === "POST" &&
      new URL(request.url).pathname === "/webhooks/darts-paid"
    ) {
      return runWebhook(
        handleDartsPaidWebhook,
        request,
        buildServices(env, ctx, edges),
      );
    }

    // Old `footbalisto.be/calendar` subscribers: calendar apps hold no BFF key,
    // so this answers before the check below and never touches a service
    // (#3578). `teams` becomes `teamIds`; `side` is kept (the old API took
    // the same home/away/all); every other parameter is dropped.
    const url = new URL(request.url);
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      url.pathname === "/calendar"
    ) {
      const target = new URL("https://www.kcvvelewijt.be/api/calendar.ics");
      const teams = url.searchParams.get("teams");
      const side = url.searchParams.get("side");
      if (teams) target.searchParams.set("teamIds", teams);
      if (side) target.searchParams.set("side", side);
      return Response.redirect(target.toString(), 308);
    }

    // Everything else: only the website's Next server, holding the shared
    // secret, gets past here — before any KV/DO/PSD/Sanity/AI work (#3485).
    // No CORS middleware: no browser ever calls this worker.
    const refused = await Effect.runPromise(
      refuseUnlessBffKey(request).pipe(
        Effect.provideService(
          ConfigProvider.ConfigProvider,
          workerConfigProvider(env),
        ),
      ),
    );
    if (refused) return refused;

    const { handler, dispose } = HttpRouter.toWebHandler(
      buildAppLayer(env, ctx, edges),
      // The Worker logs no request line and no decode error of a refused request.
      { disableLogger: true },
    );
    try {
      return await handler(request);
    } finally {
      await dispose();
    }
  },

  async scheduled(
    event: ScheduledEvent,
    env: WorkerEnv,
    ctx: ExecutionContext,
  ): Promise<void> {
    // One stack for every job: the same layers the request path builds, with
    // the env layer merged in, so a config read inside a job sees the Worker's
    // vars (#3943 rule 9). Each cron builds its own copy.
    const services = buildServices(env, ctx, edges);

    // Debounced Slack failure/recovery signal for every cron (#2870).
    // Deliberately independent of PsdGateService/IncidentTracker — see the
    // "scheduled-job failures" rule in apps/api/CLAUDE.md and
    // psd/job-alert.ts's doc comment: `reportScheduledJobOutcome`'s signature
    // reaches KV and the client only. Additive: it never replaces the
    // console.error in `settleJob`, and it no-ops silently without
    // SLACK_ALERT_WEBHOOK_URL (staging).
    const envLayer = WorkerEnvService.layer(env);
    const jobAlertLayer = Layer.mergeAll(KvCacheService.layer, edges.http).pipe(
      Layer.provideMerge(envLayer),
    );

    // Reports the outcome and NEVER throws itself — a `KvCacheService`
    // hiccup or a dropped Slack POST inside the report must not be mistaken
    // for the scheduled job it's reporting on failing (#2870 review:
    // `reportJobOutcome` used to run *inside* the sync's own try/catch, so a
    // reporting error there posted a false "job failed" alert for a sync
    // that actually succeeded, and rethrew to fail a healthy invocation).
    const reportJobOutcome = (job: string, outcome: JobOutcome) =>
      Effect.runPromise(
        reportScheduledJobOutcome(job, outcome).pipe(
          Effect.provide(jobAlertLayer),
        ),
      ).catch((e) => {
        console.error(
          `[scheduled] job-alert report failed for "${job}":`,
          String(e),
        );
      });

    // The two short crons: settle the job, report it strictly after, rethrow.
    const runJob = async <A, E>(
      job: string,
      effect: Effect.Effect<A, E, Layer.Success<typeof services>>,
    ) => {
      const outcome = await settleJob(job, () =>
        Effect.runPromise(Effect.provide(effect, services)),
      );
      await reportJobOutcome(job, outcome);
      if (!outcome.ok) throw outcome.error;
    };

    if (event.cron === "30 2 * * *") {
      // Search embedding index sync — separate invocation budget. Its
      // reconciliation step (#2831) reads/writes its id manifest through
      // KvCacheService's durable operations (#2873).
      // Awaited, not ctx.waitUntil() — same reason as the PSD sync below
      // (#2900): waitUntil() only buys the ~30s grace after the invocation
      // returns, which a full re-embed can outrun. Awaited, the ceiling is
      // the Cron Trigger's own 15-minute wall clock (#2845).
      await (async () => {
        const outcome = await settleJob("sanity-index-sync", () =>
          Effect.runPromise(Effect.provide(runSanityIndexSync(), services)),
        );
        // Reported strictly AFTER the sync settles — see the comment on
        // reportJobOutcome above.
        await reportJobOutcome("sanity-index-sync", outcome);
        // Undefined when the sweep failed outright (never reached its
        // `return`, so there's no `.value` to read) — `pruneJobOutcome`
        // treats that the same as its own "not-run" case: report nothing.
        const prunePhase: PrunePhaseOutcome | undefined = outcome.ok
          ? outcome.value.prunePhase
          : undefined;
        // Own job name (#2855): the sweep itself succeeded even when the
        // prune was refused/failed, so conflating the two would mark a
        // healthy indexing run as failed. pruneJobOutcome returns null
        // (nothing reported) both when the sweep failed outright and when
        // reconciliation never ran this sweep — see its doc comment.
        const pruneOutcome = pruneJobOutcome(prunePhase);
        if (pruneOutcome !== null) {
          await reportJobOutcome("search-index-prune", pruneOutcome);
        }
        // The terminal line `scripts/backfill-staging-search.sh` waits for.
        // It prints after the reports, so stopping `wrangler dev` then cuts
        // nothing off, and it states the outcome in words rather than
        // leaving it to how wrangler answers a thrown handler (#2845).
        console.log(
          `[scheduled] sanity-index-sync settled: ${outcome.ok ? "ok" : "failed"}`,
        );
        if (!outcome.ok) throw outcome.error;
      })();
    } else if (event.cron === "0 2 * * *") {
      // PSD → Sanity player/team/staff sync. PsdGateService paces this job's
      // PSD calls against the same global ≤5/s budget the request path uses —
      // without it the nightly fan-out is unmetered. Pacing only: PSD incident
      // alerting (IncidentTracker / gate.reportOutcome) still does not cover
      // this path (see the note in sync/psd-team-client.ts) — that gap is
      // deliberate, not this one. The separate job-failure signal below
      // (#2870) is independent of it.
      //
      // Awaited, not ctx.waitUntil() (#2900). waitUntil() only buys the ~30s
      // Cloudflare grants after the invocation would otherwise end — nowhere
      // near enough for a team whose photos all changed (four runs, ~30s
      // each, to sync one team — see the issue). Awaiting here keeps the
      // invocation itself alive for the sync's duration, so the real ceiling
      // becomes the Workers Paid plan's Cron Trigger wall-clock limit — 15
      // minutes for this daily (>= 1h interval) cron — not a 30s afterthought.
      // Measured, not assumed: the log line from `withWallClock` records the
      // actual wall-clock per run; see the PR for before/after numbers.
      // https://developers.cloudflare.com/workers/platform/limits/
      //
      // `settleJob` never throws, and the wall-clock line is logged by the job
      // itself, so it measures only the sync's own work: the report below
      // comes after it.
      const outcome = await settleJob("psd-sanity-sync", () =>
        Effect.runPromise(
          Effect.provide(withWallClock("psd-sanity-sync", runSync), services),
        ),
      );
      // Reported strictly AFTER the wall-clock log — reporting first would
      // fold the report's own KV read/write and Slack POST into the
      // "wall-clock" number #2900 measures against the 15-minute Cron
      // Trigger ceiling (#2870 review).
      await reportJobOutcome("psd-sanity-sync", outcome);
      // Own job name (#3564): a skipped cycle-end cleanup does not fail the
      // sync, which did its work. Null (reported nothing) on a failed sync, a
      // night with no cycle end and a manual run — see cleanupJobOutcome.
      const cleanupOutcome = cleanupJobOutcome(
        outcome.ok ? outcome.value.cleanup : undefined,
      );
      if (cleanupOutcome !== null) {
        await reportJobOutcome("psd-sanity-sync-cleanup", cleanupOutcome);
      }
      if (!outcome.ok) throw outcome.error;
    } else if (event.cron === STAFF_GAPS_CRON) {
      // Weekly staff-gaps nudge (#3561) — one Sanity read and at most one
      // Slack POST, so it runs on its own cron instead of eating into the
      // nightly sync's 15-minute ceiling. Own job name in the job-alert state.
      await runJob(STAFF_GAPS_JOB, runStaffGapsCheck);
    } else if (event.cron === BIRTHDAY_CRON) {
      // Daily birthday post (#3570) — one Sanity read, at most two Slack POSTs.
      await runJob(
        BIRTHDAY_JOB,
        runBirthdayPost(new Date(event.scheduledTime)),
      );
    } else {
      await Effect.runPromise(
        Effect.logWarning(`[scheduled] unknown cron expression: ${event.cron}`),
      );
    }
  },
});
