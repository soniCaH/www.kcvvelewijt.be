/**
 * SPIKE #3942 — one slice, end to end, on Effect 4. Throwaway.
 *
 * Contract (`RankingApi`) → real `RankingApiLive` handler → real web handler
 * (`HttpRouter.toWebHandler`, as `index.ts` builds it) → typed client
 * (`HttpApiClient.make`, as the web's `BffService` builds it). Only PSD and
 * KV are fakes. The handler gets PLAIN objects from PSD, as in production
 * (`transforms.ts` never calls `new RankingTable`).
 */
import { describe, expect, it } from "vitest";
import { Effect, Layer } from "effect";
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder, HttpApiClient } from "effect/http-api";
import { PsdApi, type RankingTable } from "@kcvv/api-contract";
import { RankingApiLive } from "./handlers/ranking";
import { MatchesApiLive } from "./handlers/matches";
import { OpponentApiLive } from "./handlers/opponent";
import { RelatedApiLive } from "./handlers/related";
import { SearchApiLive } from "./handlers/search";
import { FormsApiLive } from "./handlers/forms";
import { PsdService, type PsdServiceInterface } from "./psd/service";
import {
  KvCacheService,
  TypedKvCacheService,
  type KvCacheInterface,
} from "./cache/kv-cache";
import { noopDurableKv } from "./test-helpers/kv-cache-mock";
import { testEnvLayer } from "./test-helpers/env-layer";
import { PsdGateTest } from "./psd/gate";
import { UpstreamUnavailableError } from "./psd/errors";

const table = {
  competition_id: 222464,
  competition_name: "3de Afdeling Voetb Vl A",
  entries: [
    {
      position: 1,
      team_id: 101,
      team_name: "KCVV Elewijt",
      played: 20,
      won: 15,
      drawn: 3,
      lost: 2,
      goals_for: 45,
      goals_against: 20,
      goal_difference: 25,
      points: 48,
    },
  ],
} as RankingTable;

const kv: KvCacheInterface = {
  get: () => Effect.succeed(null),
  set: () => Effect.succeed(undefined),
  delete: () => Effect.succeed(undefined),
  durable: noopDurableKv,
};

const worker = (getRanking: PsdServiceInterface["getRanking"]) => {
  // Every service a handler body yields goes in here, per request.
  // SPIKE #3957: the ranking group now reads `TypedKvCacheService` too.
  const services = TypedKvCacheService.layerWithoutDependencies.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        Layer.succeed(PsdService, { getRanking } as PsdServiceInterface),
        Layer.succeed(KvCacheService, kv),
        PsdGateTest,
        testEnvLayer,
      ),
    ),
  );
  // The whole API must be implemented, or the layer does not build.
  const app = HttpApiBuilder.layer(PsdApi).pipe(
    Layer.provide([
      MatchesApiLive,
      OpponentApiLive,
      RankingApiLive,
      RelatedApiLive,
      SearchApiLive,
      FormsApiLive,
    ]),
    // SPIKE #3954: the ranking group reads its services at group build, so a
    // plain `Layer.provide` is enough. The other five groups are not called.
    Layer.provide(services as never),
    Layer.provide(HttpServer.layerServices),
  );
  return HttpRouter.toWebHandler(app as never, { disableLogger: true });
};

const get = (
  getRanking: PsdServiceInterface["getRanking"],
  path: string,
): Promise<Response> =>
  worker(getRanking).handler(new Request(`http://bff.test${path}`));

describe("ranking slice on Effect 4: raw HTTP", () => {
  it("200: plain objects from PSD are encoded to the wire", async () => {
    const res = await get(() => Effect.succeed([table]), "/ranking/7");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([table]);
  });

  it("404: no table answers the declared HttpNotFound, with its body", async () => {
    const res = await get(() => Effect.succeed([]), "/ranking/7");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      _tag: "HttpNotFound",
      error: "Not found",
    });
  });

  it("503: PSD down answers the declared HttpServiceUnavailable", async () => {
    const res = await get(
      () => Effect.fail(new UpstreamUnavailableError({ message: "down" })),
      "/ranking/7",
    );
    expect(res.status).toBe(503);
  });

  it.each(["abc", "1.5", "%20", "1e3"])(
    "400: path id %j never reaches PSD",
    async (id) => {
      const res = await get(
        () => Effect.die("PSD was called"),
        `/ranking/${id}`,
      );
      expect(res.status).toBe(400);
    },
  );
});

describe("ranking slice on Effect 4: the web's typed client", () => {
  const client = (getRanking: PsdServiceInterface["getRanking"]) =>
    HttpApiClient.make(PsdApi, { baseUrl: "http://bff.test" }).pipe(
      Effect.provide(FetchHttpClient.layer),
      Effect.provideService(FetchHttpClient.Fetch, ((
        input: RequestInfo | URL,
        init?: RequestInit,
      ) =>
        worker(getRanking).handler(new Request(input, init))) as typeof fetch),
    );

  it("decodes a 200 into RankingTable instances", async () => {
    const tables = await Effect.runPromise(
      client(() => Effect.succeed([table])).pipe(
        Effect.flatMap((api) =>
          api.ranking.getRanking({ params: { teamId: 7 } }),
        ),
      ),
    );
    expect(tables[0]?.entries[0]?.team_name).toBe("KCVV Elewijt");
  });

  it("a 404 arrives as the typed HttpNotFound, catchable by tag", async () => {
    const tag = await Effect.runPromise(
      client(() => Effect.succeed([])).pipe(
        Effect.flatMap((api) =>
          api.ranking.getRanking({ params: { teamId: 7 } }),
        ),
        Effect.as("ok"),
        Effect.catchTag("HttpNotFound", (e) => Effect.succeed(e._tag)),
      ),
    );
    expect(tag).toBe("HttpNotFound");
  });
});
