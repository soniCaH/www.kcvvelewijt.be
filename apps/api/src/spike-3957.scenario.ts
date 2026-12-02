/**
 * SPIKE #3957 — does a background refresh still work after the request
 * runtime is shut down, with the services it already holds? Throwaway.
 *
 * One scenario, run on Node (fake KV, in-memory gate) and in real workerd
 * (real KV, real Durable Object gate): a stale ranking is served, `dispose()`
 * of `HttpRouter.toWebHandler` finishes, and only then is PSD allowed to
 * answer. The runner gives the refresh the env layer and nothing else.
 */
import { vi } from "vitest";
import { Effect, Layer, Schema as S } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { PsdApi } from "@kcvv/api-contract";
import { MatchesApiLive } from "./handlers/matches";
import { OpponentApiLive } from "./handlers/opponent";
import { RankingApiLive } from "./handlers/ranking";
import { RelatedApiLive } from "./handlers/related";
import { SearchApiLive } from "./handlers/search";
import { FormsApiLive } from "./handlers/forms";
import { WorkerEnvLive, type WorkerEnv, type WorkerEnvTag } from "./env";
import { PsdGateService } from "./psd/gate";
import { PsdServiceLive } from "./psd/service";
import { KvCacheService, TypedKvCacheService } from "./cache/kv-cache";
import { SanityProjection } from "./sanity/projection";
import { BackgroundRunnerService } from "./psd/background";
import { BackgroundRunnerThinLive } from "./psd/background-live";

export const KEY = "ranking:team:7";

const Tables = S.Array(S.Struct({ competition_name: S.String }));
const CachedRanking = S.Struct({ fetchedAt: S.Finite, value: Tables });
export const PSD_KEY = "key-3957";

const entry = (clubName: string) => ({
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
const psdAnswer = [
  {
    id: 222464,
    name: "Voetbal : Voetbal Vlaanderen - FRESH",
    type: "OFFICIAL",
    teams: [entry("KCVV Elewijt")],
  },
];

const staleEntry = JSON.stringify({
  value: [{ competition_id: 1, competition_name: "STALE", entries: [] }],
  fetchedAt: 1,
});

export interface Scenario {
  readonly env: WorkerEnv;
  readonly kv: Layer.Layer<KvCacheService, never, WorkerEnvTag>;
  readonly gate: Layer.Layer<PsdGateService, never, WorkerEnvTag>;
  /** Where the runner parks its promise, and how the test waits for it. */
  readonly ctx: Pick<ExecutionContext, "waitUntil">;
  readonly settle: () => Promise<unknown>;
  /**
   * `thin`: the runner of decision 3, as production would have it. The
   * refresh starts during the request and is stopped at the PSD call until
   * `dispose()` is done.
   * `late`: the whole refresh starts after `dispose()` is done.
   */
  readonly mode: "thin" | "late";
}

export const runScenario = async (o: Scenario) => {
  const envLayer = WorkerEnvLive(o.env);
  const base = Layer.mergeAll(o.kv, o.gate).pipe(Layer.provideMerge(envLayer));
  const peek = <A>(
    effect: Effect.Effect<A, never, KvCacheService | PsdGateService>,
  ) => Effect.runPromise(Effect.provide(effect, base));
  const kvGet = (key: string) => peek(KvCacheService.use((kv) => kv.get(key)));
  const dailyCount = () => peek(PsdGateService.use((g) => g.getDailyCount));

  await peek(KvCacheService.use((kv) => kv.set(KEY, staleEntry, 3600)));
  const countBefore = await dailyCount();

  const state = { disposed: false };
  const released = Promise.withResolvers<void>();
  // Not a claim, a reading: with real bindings the gate calls are I/O, so the
  // request can be over before the PSD call starts, even on the thin runner.
  const startedAfterDispose: boolean[] = [];
  const calls: Array<{
    url: string;
    key: string | null;
    answeredAfterDispose: boolean;
  }> = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const call = {
      url: String(url),
      key: new Headers(init?.headers).get("x-api-key"),
      answeredAfterDispose: false,
    };
    calls.push(call);
    startedAfterDispose.push(state.disposed);
    await released.promise;
    call.answeredAfterDispose = state.disposed;
    return Response.json(psdAnswer);
  });
  const bgErrors: string[] = [];
  const errorSpy = vi
    .spyOn(console, "error")
    .mockImplementation((...args: unknown[]) => {
      bgErrors.push(args.map(String).join(" "));
    });

  const runner =
    o.mode === "thin"
      ? BackgroundRunnerThinLive(o.env, o.ctx)
      : Layer.succeed(BackgroundRunnerService, {
          fork: (_label, effect) =>
            Effect.sync(() => {
              o.ctx.waitUntil(
                released.promise.then(() =>
                  Effect.runPromise(
                    Effect.provide(
                      effect as Effect.Effect<void, unknown>,
                      WorkerEnvLive(o.env),
                    ),
                  ),
                ),
              );
            }),
        });

  const services = Layer.mergeAll(
    PsdServiceLive,
    TypedKvCacheService.layerWithoutDependencies,
  ).pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        o.kv,
        o.gate,
        runner,
        Layer.succeed(SanityProjection, {} as never),
      ),
    ),
    Layer.provideMerge(envLayer),
  );
  // The other five groups still read services in handler bodies, so the
  // whole-app layer is cast, as in the #3954 spike test. Only /ranking is hit.
  const app = HttpApiBuilder.layer(PsdApi).pipe(
    Layer.provide([
      MatchesApiLive,
      OpponentApiLive,
      RankingApiLive,
      RelatedApiLive,
      SearchApiLive,
      FormsApiLive,
    ]),
    Layer.provide(services),
    Layer.provide(HttpServer.layerServices),
  );
  const { handler, dispose } = HttpRouter.toWebHandler(app as never, {
    disableLogger: true,
  });

  const response = await handler(new Request("http://bff.test/ranking/7"));
  const served = S.decodeUnknownSync(Tables)(await response.json());
  await dispose();
  state.disposed = true;
  const kvAtDispose = await kvGet(KEY);

  released.resolve();
  await o.settle();
  errorSpy.mockRestore();
  vi.unstubAllGlobals();

  const after = await kvGet(KEY);
  return {
    status: response.status,
    served: served.map((t) => t.competition_name),
    staleStillThereAtDispose: kvAtDispose === staleEntry,
    calls,
    startedAfterDispose,
    after:
      after === null
        ? null
        : S.decodeUnknownSync(S.fromJsonString(CachedRanking))(after),
    tokensTaken: (await dailyCount()) - countBefore,
    // A free flight means `endFlight` ran: the refresh reached its last line.
    // The probe gives its own flight back: in workerd the gate is shared by
    // every test of the file.
    flightFreeAfter: await peek(
      PsdGateService.use((g) =>
        Effect.flatMap(g.beginFlight(KEY), (token) =>
          token === null
            ? Effect.succeed(false)
            : Effect.as(g.endFlight(KEY, token), true),
        ),
      ),
    ),
    bgErrors,
  };
};

export const expected = {
  status: 200,
  served: ["STALE"],
  staleStillThereAtDispose: true,
  calls: [
    {
      url: "https://clubapi.prosoccerdata.com/teams/7/ranking",
      key: PSD_KEY,
      answeredAfterDispose: true,
    },
  ],
  tokensTaken: 1,
  flightFreeAfter: true,
  bgErrors: [],
};
