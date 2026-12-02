/**
 * SPIKE #3954 — the read-at-group-build handler shape on Effect 4. Throwaway.
 *
 * Only the ranking group is ported. The other five groups still read their
 * services in handler bodies, so the whole-app layer is cast, as in the first
 * spike test; the type claim is made on the ranking group alone.
 */
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder, type HttpApiGroup } from "effect/http-api";
import { PsdApi, type RankingTable } from "@kcvv/api-contract";
import { MatchesApiLive } from "./handlers/matches";
import { OpponentApiLive } from "./handlers/opponent";
import { RelatedApiLive } from "./handlers/related";
import { SearchApiLive } from "./handlers/search";
import { FormsApiLive } from "./handlers/forms";
import { PsdGateService } from "./psd/gate";
import { RankingApiLive } from "./handlers/ranking";
import { PsdService, PsdServiceLive } from "./psd/service";
import type { PsdServiceInterface } from "./psd/service";
import {
  HARD_TTL_DEFAULT,
  HARD_TTL_LONG,
  TTL,
  KvCacheService,
  TypedKvCacheService,
  type KvCacheInterface,
} from "./cache/kv-cache";
import { noopDurableKv } from "./test-helpers/kv-cache-mock";
import { makeTestEnvLayer, type TestEnv } from "./test-helpers/env-layer";
import { PsdGateTest } from "./psd/gate";
import { SanityProjection } from "./sanity/projection";
import {
  BackgroundRunnerService,
  type BackgroundRunner,
} from "./psd/background";

const table = {
  competition_id: 222464,
  competition_name: "3de Afdeling Voetb Vl A",
  entries: [],
} as unknown as RankingTable;

const makeKv = () => {
  const sets: Array<{ key: string; ttl: number | undefined }> = [];
  const kv: KvCacheInterface = {
    get: () => Effect.succeed(null),
    set: (key, _value, ttl) =>
      Effect.sync(() => {
        sets.push({ key, ttl });
      }),
    delete: () => Effect.succeed(undefined),
    durable: noopDurableKv,
  };
  return { kv, sets };
};

const fakePsd = (getRanking: PsdServiceInterface["getRanking"]) =>
  Layer.succeed(PsdService, { getRanking } as PsdServiceInterface);

// Entry point shape of rules 9 + 10: the env layer merged in with
// `Layer.provideMerge`, then everything handed over with a plain
// `Layer.provide`. No `HttpRouter.provideRequest` anywhere.
const servicesOf = (
  psd: Layer.Layer<PsdService, never, KvCacheService | PsdGateService>,
  kv: KvCacheInterface,
  env: Partial<TestEnv>,
  extra:
    Layer.Layer<never> | Layer.Layer<BackgroundRunnerService> = Layer.empty,
) =>
  // SPIKE #3957: the group now reads `TypedKvCacheService`, whose layer reads
  // the optional runner at build, so the runner sits below it.
  Layer.mergeAll(psd, TypedKvCacheService.layerWithoutDependencies).pipe(
    Layer.provideMerge(extra),
    Layer.provideMerge(PsdGateTest),
    Layer.provideMerge(Layer.succeed(KvCacheService, kv)),
    Layer.provideMerge(makeTestEnvLayer(env)),
  );

const worker = (
  psd: Layer.Layer<PsdService, never, KvCacheService | PsdGateService>,
  kv: KvCacheInterface,
  env: Partial<TestEnv> = {},
  extra:
    Layer.Layer<never> | Layer.Layer<BackgroundRunnerService> = Layer.empty,
) => {
  const app = HttpApiBuilder.layer(PsdApi).pipe(
    Layer.provide([
      MatchesApiLive,
      OpponentApiLive,
      RankingApiLive,
      RelatedApiLive,
      SearchApiLive,
      FormsApiLive,
    ]),
    Layer.provide(servicesOf(psd, kv, env, extra)),
    Layer.provide(HttpServer.layerServices),
  );
  return HttpRouter.toWebHandler(app as never, { disableLogger: true }).handler;
};

const get = (handler: ReturnType<typeof worker>, path = "/ranking/7") =>
  handler(new Request(`http://bff.test${path}`));

afterEach(() => vi.unstubAllGlobals());

describe("read-at-group-build: ranking under a plain Layer.provide", () => {
  it("type: the group asks for its three services at build, and for nothing once they are provided", () => {
    expectTypeOf(RankingApiLive).toEqualTypeOf<
      Layer.Layer<
        HttpApiGroup.Service<"psd", "ranking">,
        never,
        PsdService | KvCacheService | TypedKvCacheService
      >
    >();
    const provided = RankingApiLive.pipe(
      Layer.provide(
        servicesOf(
          fakePsd(() => Effect.succeed([table])),
          makeKv().kv,
          {},
        ),
      ),
    );
    expectTypeOf(provided).toEqualTypeOf<
      Layer.Layer<HttpApiGroup.Service<"psd", "ranking">, never, never>
    >();
  });

  it("200 / 404 / 400 through the real web handler", async () => {
    const ok = worker(
      fakePsd(() => Effect.succeed([table])),
      makeKv().kv,
    );
    expect((await get(ok)).status).toBe(200);
    expect((await get(ok, "/ranking/abc")).status).toBe(400);
    const none = worker(
      fakePsd(() => Effect.succeed([])),
      makeKv().kv,
    );
    expect((await get(none)).status).toBe(404);
  });

  it("the services are built once per worker, not once per request", async () => {
    const builds = { n: 0 };
    const psd = Layer.effect(
      PsdService,
      Effect.sync(() => {
        builds.n += 1;
        return {
          getRanking: () => Effect.succeed([table]),
        } as unknown as PsdServiceInterface;
      }),
    );
    const handler = worker(psd, makeKv().kv);
    await get(handler);
    await get(handler, "/ranking/8");
    expect(builds.n).toBe(1);
  });

  it("config read in the handler body (the cache helper reads CACHE_LONG_TTL)", async () => {
    const off = makeKv();
    await get(
      worker(
        fakePsd(() => Effect.succeed([table])),
        off.kv,
      ),
    );
    expect(off.sets.map((s) => s.ttl)).toContain(HARD_TTL_DEFAULT);

    const on = makeKv();
    await get(
      worker(
        fakePsd(() => Effect.succeed([table])),
        on.kv,
        {
          CACHE_LONG_TTL: "true",
        },
      ),
    );
    expect(on.sets.map((s) => s.ttl)).toContain(HARD_TTL_LONG);
  });

  it("config read in a service method (the real PsdService reads its PSD vars per call)", async () => {
    const calls: Array<{ url: string; key: string | null }> = [];
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
      calls.push({ url, key: new Headers(init?.headers).get("x-api-key") });
      return Promise.resolve(Response.json([]));
    });
    const realPsd = PsdServiceLive.pipe(
      Layer.provide(Layer.succeed(SanityProjection, {} as never)),
    );
    const res = await get(
      worker(realPsd, makeKv().kv, { PSD_API_KEY: "key-3954" }),
    );
    expect(res.status).toBe(404); // PSD answered no tables
    expect(calls).toEqual([
      {
        url: "https://clubapi.prosoccerdata.com/teams/7/ranking",
        key: "key-3954",
      },
    ]);

    // A missing var fails only the read that needs it: 503, not a dead worker.
    const missing = await get(
      worker(realPsd, makeKv().kv, { PSD_API_KEY: undefined }),
    );
    expect(missing.status).toBe(503);
  });

  it("an optional service read in the handler body (the SWR runner) is found, though the group never names it", async () => {
    // `HttpApiBuilder.group` hands its whole build context to every handler
    // (effect 4.1.7, `http-api/HttpApiBuilder.ts` lines 166 and 176).
    // Since #3957 `TypedKvCacheService` reads the optional runner once, at
    // build. Stale value in KV → a refresh is forked on the runner.
    const forks: string[] = [];
    const runner: BackgroundRunner = {
      fork: (label) => Effect.sync(() => void forks.push(label)),
    };
    const store = new Map<string, string>();
    const kv: KvCacheInterface = {
      get: (key) => Effect.sync(() => store.get(key) ?? null),
      set: (key, value) => Effect.sync(() => void store.set(key, value)),
      delete: (key) => Effect.sync(() => void store.delete(key)),
      durable: noopDurableKv,
    };
    const handler = worker(
      fakePsd(() => Effect.succeed([table])),
      kv,
      {},
      Layer.succeed(BackgroundRunnerService, runner),
    );
    vi.useFakeTimers({ toFake: ["Date"] });
    await get(handler); // cold: fills the cache
    vi.setSystemTime(Date.now() + (TTL.RANKING + 60) * 1000);
    const res = await get(handler); // stale: serves it, refreshes behind
    vi.useRealTimers();
    expect(res.status).toBe(200);
    expect(forks).toContain("refresh:ranking:team:7");
  });
});
