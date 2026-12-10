/**
 * The background runner's tests, run on Node (`background.test.ts`) and in
 * real workerd (`background.workerd.test.ts`): a refresh that runs after the
 * request runtime is shut down (#3957, #4011).
 *
 * The request goes through the real router, the real ranking group, the real
 * `PsdService` and the real runner (`BackgroundRunnerService.layer`), with the
 * services provided the way `worker.ts` does. Fake only at the edges: PSD and
 * Slack answer through one fake `HttpClient`. Every refresh the runner forks is
 * held before its first operation until `dispose()` of
 * `HttpRouter.toWebHandler` has finished, so its config read, gate token, PSD
 * call, KV write, outcome report and Slack alert all happen after the request
 * runtime is gone. The fake network reads the dispose flag at transport entry,
 * before any await. The runner gives the refresh the env layer and nothing else.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { Effect, Layer, Schema as S } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { HttpApi, HttpApiBuilder } from "effect/http-api";
import { RankingApi } from "@kcvv/api-contract";
import { RankingHandlers } from "../../handlers/ranking";
import { KvCacheService, TypedKvCacheService } from "../../cache/kv-cache";
import { WorkerEnvService } from "../../env";
import { SanityProjectionService } from "../../sanity/projection";
import { BackgroundRunnerService } from "../background";
import { PsdGateService, type PsdOutcome } from "../gate";
import { PsdService } from "../service";
import { makeTestEnv, type TestEnv } from "../../test-helpers/env-layer";
import { fakeHttpClient } from "../../test-helpers/fake-http-client";
import type { KvWorld } from "../../test-helpers/kv-world";
import { makeSanityProjectionStub } from "../../test-helpers/sanity-projection-stub";

/** What differs between Node and workerd: the gate, the bindings and the
 * execution context the runner parks its refresh on. */
export interface RefreshRig {
  readonly world: KvWorld;
  /** Bindings besides `PSD_CACHE`: none on Node, the real gate in workerd. */
  readonly bindings: Partial<TestEnv>;
  /** A fresh gate per test: in memory on Node, the Durable Object in workerd. */
  readonly gate: () => Layer.Layer<PsdGateService, never, WorkerEnvService>;
  /** The context the runner gets, and how a test waits for what it parked. */
  readonly execution: () => {
    readonly ctx: ExecutionContext;
    readonly settle: () => Promise<unknown>;
  };
}

const Tables = S.Array(S.Struct({ competition_name: S.String }));
const Cached = S.Struct({ value: Tables, fetchedAt: S.Finite });

/** Only the ranking group: the refresh under test is its. */
class RankingOnlyApi extends HttpApi.make("psd").add(RankingApi) {}

const KEY = "ranking:team:7";
const PSD_API_KEY = "key-4011";
const SLACK_URL = "https://hooks.slack.test/services/T0/B0/refresh";

const rankingEntry = (clubName: string) => ({
  id: 2,
  rank: 1,
  matchesPlayed: 20,
  wins: 15,
  draws: 3,
  losses: 2,
  goalsScored: 45,
  goalsConceded: 12,
  points: 48,
  team: { id: 20, club: { id: 200, localName: clubName, name: clubName } },
});

/** What PSD answers once it is allowed to: one OFFICIAL table. */
const freshAnswer = [
  {
    id: 222464,
    name: "Voetbal : Voetbal Vlaanderen - FRESH",
    type: "OFFICIAL",
    teams: [rankingEntry("KCVV Elewijt")],
  },
];

const staleEntry = JSON.stringify({
  value: [{ competition_id: 1, competition_name: "STALE", entries: [] }],
  fetchedAt: 1,
});

interface Seed {
  /** A drift marker older than a day: the stale read pings Slack. */
  readonly drifting: boolean;
  readonly psd: () => Response;
}

const run = async (rig: RefreshRig, seed: Seed) => {
  const kv = await rig.world.freshKv();
  await kv.put(KEY, staleEntry);
  // Dated after the entry, as a stale read writes it (see `kv-cache.ts`).
  if (seed.drifting) await kv.put(`stale-since:${KEY}`, "2");

  const env = makeTestEnv({
    ...rig.bindings,
    PSD_CACHE: kv,
    PSD_API_KEY,
    SLACK_ALERT_WEBHOOK_URL: SLACK_URL,
  });
  const { ctx, settle } = rig.execution();

  const state = { disposed: false };
  const released = Promise.withResolvers<void>();
  const answers: { readonly url: string; readonly afterDispose: boolean }[] =
    [];
  const network = fakeHttpClient(async (url) => {
    answers.push({ url: String(url), afterDispose: state.disposed });
    return url.host === new URL(SLACK_URL).host
      ? new Response("ok")
      : seed.psd();
  });

  const gate = rig.gate();
  const outcomes: PsdOutcome[] = [];
  const spiedGate = Layer.effect(
    PsdGateService,
    Effect.map(PsdGateService, (real) => ({
      ...real,
      reportOutcome: (outcome: PsdOutcome) =>
        Effect.suspend(() => {
          outcomes.push(outcome);
          return real.reportOutcome(outcome);
        }),
    })),
  ).pipe(Layer.provide(gate));

  // The real runner, with each refresh held before its first operation.
  const heldRunner = Layer.effect(
    BackgroundRunnerService,
    Effect.map(BackgroundRunnerService, (real) => ({
      fork: (label: string, effect: Effect.Effect<void, unknown>) =>
        real.fork(
          label,
          Effect.andThen(
            Effect.promise(() => released.promise),
            effect,
          ),
        ),
    })),
  ).pipe(Layer.provide(BackgroundRunnerService.layer(env, ctx)));

  const services = Layer.mergeAll(
    PsdService.layerWithoutDependencies,
    TypedKvCacheService.layerWithoutDependencies,
  ).pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        network.layer,
        KvCacheService.layer,
        spiedGate,
        heldRunner,
        Layer.succeed(SanityProjectionService, makeSanityProjectionStub()),
      ),
    ),
    Layer.provideMerge(WorkerEnvService.layer(env)),
  );
  const app = HttpApiBuilder.layer(RankingOnlyApi).pipe(
    Layer.provide(RankingHandlers),
    Layer.provide(services),
    Layer.provide(HttpServer.layerServices),
  );

  const probe = <A>(effect: Effect.Effect<A, never, PsdGateService>) =>
    Effect.runPromise(
      effect.pipe(
        Effect.provide(gate),
        Effect.provide(WorkerEnvService.layer(env)),
      ),
    );
  const dailyCount = () =>
    probe(Effect.flatMap(PsdGateService, (g) => g.getDailyCount));
  const countBefore = await dailyCount();

  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const { handler, dispose } = HttpRouter.toWebHandler(app, {
    disableLogger: true,
  });
  const response = await handler(new Request("http://bff.test/ranking/7"));
  const served = S.decodeUnknownSync(Tables)(await response.json());
  await dispose();
  state.disposed = true;
  const staleAtDispose = (await kv.get(KEY)) === staleEntry;

  released.resolve();
  await settle();
  const unhandled = errors.mock.calls.map((call) => call.map(String).join(" "));

  const after = await kv.get(KEY);
  const slackRequests = network.requests.filter(
    (request) => new URL(request.url).host === new URL(SLACK_URL).host,
  );
  return {
    status: response.status,
    served: served.map((table) => table.competition_name),
    staleAtDispose,
    answers,
    psdCalls: network.requests
      .filter((request) => request.url.includes("/teams/7/ranking"))
      .map((request) => ({
        url: request.url,
        apiKey: request.headers["x-api-key"],
      })),
    tokensTaken: (await dailyCount()) - countBefore,
    after,
    negativeMarker: await kv.get(`neg:${KEY}`),
    outcomes,
    slackTexts: slackRequests.map((request) =>
      request.body._tag === "Uint8Array"
        ? new TextDecoder().decode(request.body.body)
        : "",
    ),
    // A free flight means `endFlight` ran: the refresh reached its last line.
    // The probe gives its own flight back: the real gate is shared by the file.
    flightFree: await probe(
      Effect.flatMap(PsdGateService, (g) =>
        Effect.flatMap(g.beginFlight(KEY), (token) =>
          token === null
            ? Effect.succeed(false)
            : Effect.as(g.endFlight(KEY, token), true),
        ),
      ),
    ),
    unhandled,
  };
};

export const backgroundRefreshScenarios = (rig: RefreshRig) => {
  describe("a refresh after the request runtime is shut down", () => {
    // The `console.error` spy of `run` must not outlive a test that throws.
    afterEach(() => vi.restoreAllMocks());

    it("calls PSD, reads its config, takes a gate token and writes KV", async () => {
      const result = await run(rig, {
        drifting: false,
        psd: () => Response.json(freshAnswer),
      });

      // The request served the stale table, and KV still held it at dispose.
      expect(result.status).toBe(200);
      expect(result.served).toEqual(["STALE"]);
      expect(result.staleAtDispose).toBe(true);
      // PSD answered after dispose, once, with the key read from the config.
      expect(result.answers).toEqual([
        {
          url: "https://clubapi.prosoccerdata.com/teams/7/ranking",
          afterDispose: true,
        },
      ]);
      expect(result.psdCalls.map((call) => call.apiKey)).toEqual([PSD_API_KEY]);
      expect(result.tokensTaken).toBe(1);
      // The fresh table is in KV, and the refresh reported a healthy outcome.
      const stored = S.decodeUnknownSync(S.fromJsonString(Cached))(
        result.after,
      );
      expect(stored.value.map((table) => table.competition_name)).toEqual([
        "FRESH",
      ]);
      expect(stored.fetchedAt).toBeGreaterThan(1);
      expect(result.negativeMarker).toBeNull();
      expect(result.outcomes).toEqual([{ ok: true, key: KEY }]);
      expect(result.slackTexts).toEqual([]);
      expect(result.flightFree).toBe(true);
      expect(result.unhandled).toEqual([]);
    });

    it("that fails still reports its outcome, writes the negative marker and sends the Slack alert", async () => {
      const result = await run(rig, {
        drifting: true,
        psd: () => new Response("", { status: 503 }),
      });

      expect(result.status).toBe(200);
      expect(result.served).toEqual(["STALE"]);
      expect(result.staleAtDispose).toBe(true);
      // PSD was called after dispose, took its token, and refused.
      expect(
        result.answers.filter((answer) => answer.url.includes("/teams/7/")),
      ).toEqual([
        {
          url: "https://clubapi.prosoccerdata.com/teams/7/ranking",
          afterDispose: true,
        },
      ]);
      expect(result.tokensTaken).toBe(1);
      // The outcome reached the gate, with the status PSD answered.
      expect(result.outcomes).toEqual([
        expect.objectContaining({ ok: false, key: KEY, status: 503 }),
      ]);
      // The negative marker is written and the stale table is kept.
      expect(result.negativeMarker).toBe("1");
      expect(result.after).toBe(staleEntry);
      // One Slack alert, sent after dispose: the table is drifting.
      expect(
        result.answers.filter((answer) => answer.url.startsWith(SLACK_URL)),
      ).toEqual([{ url: SLACK_URL, afterDispose: true }]);
      expect(result.slackTexts).toHaveLength(1);
      expect(result.slackTexts[0]).toContain(KEY);
      expect(result.flightFree).toBe(true);
      expect(result.unhandled).toEqual([]);
    });
  });
};
