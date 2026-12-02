/**
 * SPIKE #3955: the three test shapes of the seams ticket, on Vitest 4 with
 * plain `vitest` (no `@effect/vitest`, which needs Vitest 5). Throwaway.
 */
import { describe, expect, it } from "vitest";
import { Clock, Effect, Fiber, Layer } from "effect";
import { TestClock } from "effect/testing";
import { HttpClient, HttpClientResponse, HttpServer } from "effect/http";
import { HttpApiTest } from "effect/http-api";
import { PsdApi, type RankingTable } from "@kcvv/api-contract";
import { RankingApiLive } from "./handlers/ranking";
import { PsdService, type PsdServiceInterface } from "./psd/service";
import {
  KvCacheService,
  TypedKvCacheService,
  type KvCacheInterface,
} from "./cache/kv-cache";
import { noopDurableKv } from "./test-helpers/kv-cache-mock";
import { makeTestEnvLayer } from "./test-helpers/env-layer";
import { PsdGateTest } from "./psd/gate";

const table = {
  competition_id: 222464,
  competition_name: "3de Afdeling Voetb Vl A",
  entries: [],
} as unknown as RankingTable;

const kv: KvCacheInterface = {
  get: () => Effect.succeed(null),
  set: () => Effect.succeed(undefined),
  delete: () => Effect.succeed(undefined),
  durable: noopDurableKv,
};

describe("spike 3955: seam test shapes on Vitest 4", () => {
  it("handler test: HttpApiTest gives a typed client over fake services", async () => {
    // SPIKE #3957: the group now reads `TypedKvCacheService` too.
    const services = Layer.mergeAll(
      Layer.succeed(PsdService, {
        getRanking: () => Effect.succeed([table]),
      } as unknown as PsdServiceInterface),
      TypedKvCacheService.layerWithoutDependencies,
    ).pipe(
      Layer.provideMerge(PsdGateTest),
      Layer.provideMerge(Layer.succeed(KvCacheService, kv)),
      Layer.provideMerge(makeTestEnvLayer({})),
    );
    const program = Effect.gen(function* () {
      const client = yield* HttpApiTest.groups(PsdApi, ["ranking"]);
      return yield* client.ranking.getRanking({ params: { teamId: 7 } });
    }).pipe(
      Effect.scoped,
      Effect.provide(RankingApiLive.pipe(Layer.provide(services))),
      Effect.provide(HttpServer.layerServices),
    );
    const tables = await Effect.runPromise(program);
    expect(tables).toHaveLength(1);
  });

  it("service test: a fake HttpClient.make client answers the call", async () => {
    const seen: string[] = [];
    const fake = HttpClient.make((request, url) =>
      Effect.sync(() => {
        seen.push(url.toString());
        return HttpClientResponse.fromWeb(request, Response.json({ ok: 7 }));
      }),
    );
    const program = Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      const response = yield* client.get("https://psd.test/teams/7/ranking");
      return yield* response.json;
    }).pipe(Effect.provide(Layer.succeed(HttpClient.HttpClient, fake)));
    expect(await Effect.runPromise(program)).toEqual({ ok: 7 });
    expect(seen).toEqual(["https://psd.test/teams/7/ranking"]);
  });

  it("clock test: TestClock.layer() provided by hand moves time", async () => {
    const program = Effect.gen(function* () {
      const before = yield* Clock.currentTimeMillis;
      const fiber = yield* Effect.forkChild(Effect.sleep("1 hour"));
      yield* TestClock.adjust("1 hour");
      yield* Fiber.join(fiber);
      return (yield* Clock.currentTimeMillis) - before;
    }).pipe(Effect.provide(TestClock.layer()));
    expect(await Effect.runPromise(program)).toBe(3_600_000);
  });
});
