/**
 * #3468: an unknown id must cost PSD one call, not one call per request.
 * Every id-keyed route ends in a cached empty value or a cached not-found
 * marker. Real handlers, real `PsdService`, real `KvCacheService.layer` over
 * the world's KV; only PSD's network is fake (#3980), with the shapes PSD
 * answers an unknown id with (apps/api/CLAUDE.md, PSD notes).
 *
 * Run on Node (`unknown-id-ceilings.test.ts`) and in real workerd
 * (`unknown-id-ceilings.workerd.test.ts`).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { Effect, Layer, type Scope } from "effect";
import { HttpServer } from "effect/http";
import { HttpApiTest } from "effect/http-api";
import { TestClock } from "effect/testing";
import { PsdApi } from "@kcvv/api-contract";
import { PsdService } from "../service";
import { PsdGateService } from "../gate";
import { KvCacheService, TypedKvCacheService } from "../../cache/kv-cache";
import { BackgroundRunnerService } from "../background";
import type { WorkerEnvTag } from "../../env";
import { makeTestEnvLayer } from "../../test-helpers/env-layer";
import { makeSanityProjectionStub } from "../../test-helpers/sanity-projection-stub";
import { fakeHttpClient } from "../../test-helpers/fake-http-client";
import { SanityProjectionService } from "../../sanity/projection";
import { MatchesHandlers } from "../../handlers/matches";
import { RankingHandlers } from "../../handlers/ranking";
import { getOpponentHistoryHandler } from "../../handlers/opponent";
import { DAY_MS, NOW, type PsdWorld } from "./psd-service.harness";

const UNKNOWN = 999999;

const seasons = [
  {
    id: 42,
    name: "current",
    start: new Date(NOW - 30 * DAY_MS).toISOString(),
    end: new Date(NOW + 30 * DAY_MS).toISOString(),
  },
  {
    id: 41,
    name: "previous",
    start: new Date(NOW - 400 * DAY_MS).toISOString(),
    end: new Date(NOW - 31 * DAY_MS).toISOString(),
  },
];

/** PSD as it answers an unknown id, per endpoint. */
const psdAnswer = (url: URL): Response => {
  const path = url.pathname;
  if (path === "/seasons") return Response.json(seasons);
  if (path === "/competitions") return Response.json([]);
  if (path === "/teams") return Response.json([]);
  if (/^\/games\/team\/\d+\/seasons\/\d+$/.test(path))
    return Response.json({ content: [] }); // list endpoint: 200 []
  if (/^\/games\/\d+\/info$/.test(path)) return new Response(""); // 200, empty body
  if (/^\/teams\/\d+\/ranking$/.test(path))
    return new Response("", { status: 404 });
  if (path.startsWith("/statistics/player/")) return new Response(""); // 200, empty body
  throw new Error(`unexpected PSD call: ${path}`);
};

export const unknownIdCeilingsScenarios = (world: PsdWorld) => {
  // A fresh KV and a fresh call log per test.
  const current = {
    kv: undefined as unknown as KVNamespace,
    http: fakeHttpClient(psdAnswer),
  };

  beforeEach(async () => {
    current.kv = await world.freshKv();
    current.http = fakeHttpClient(psdAnswer);
  });

  const callsTo = (fragment: string) =>
    current.http.calls.filter((url) => String(url).includes(fragment)).length;

  const serviceLayer = () => {
    const env = makeTestEnvLayer({ PSD_CACHE: current.kv });
    const base = Layer.mergeAll(
      KvCacheService.layer,
      PsdGateService.layerMemory(),
    ).pipe(Layer.provideMerge(env));
    return PsdService.layerWithoutDependencies.pipe(
      Layer.provideMerge(base),
      Layer.provide(current.http.layer),
      Layer.provide(
        Layer.succeed(SanityProjectionService, makeSanityProjectionStub()),
      ),
    );
  };

  // The clock reads NOW, so the season fixtures above are current.
  const atNow = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.andThen(TestClock.setTime(NOW), effect);

  const run = <A, E>(
    effect: Effect.Effect<
      A,
      E,
      PsdService | KvCacheService | WorkerEnvTag | PsdGateService
    >,
  ) =>
    Effect.runPromise(
      Effect.result(
        atNow(effect).pipe(
          Effect.provide(serviceLayer()),
          Effect.provide(TestClock.layer()),
        ),
      ),
    );

  /** A ported group (#3979, #3982) is read through its client, not a handler function. */
  const readGroup = <ROut, A, E>(
    group: Layer.Layer<
      ROut,
      never,
      PsdService | KvCacheService | TypedKvCacheService
    >,
    program: Effect.Effect<
      A,
      E,
      ROut | Scope.Scope | Layer.Success<typeof HttpServer.layerServices>
    >,
  ) => {
    const layer = group.pipe(
      Layer.provide(TypedKvCacheService.layerWithoutDependencies),
      Layer.provide(BackgroundRunnerService.layerTest),
      Layer.provideMerge(serviceLayer()),
      Layer.provideMerge(HttpServer.layerServices),
      Layer.provideMerge(TestClock.layer()),
    );
    return Effect.runPromise(
      Effect.result(Effect.scoped(atNow(program)).pipe(Effect.provide(layer))),
    );
  };

  const readRanking = (teamId: number) =>
    readGroup(
      RankingHandlers,
      Effect.flatMap(HttpApiTest.groups(PsdApi, ["ranking"]), (client) =>
        client.ranking.getRanking({ params: { teamId } }),
      ),
    );

  const matchesClient = HttpApiTest.groups(PsdApi, ["matches"]);
  const readTeamMatches = (teamId: number) =>
    readGroup(
      MatchesHandlers,
      Effect.flatMap(matchesClient, (client) =>
        client.matches.getMatchesByTeam({ params: { teamId } }),
      ),
    );
  const readMatchDetail = (matchId: number) =>
    readGroup(
      MatchesHandlers,
      Effect.flatMap(matchesClient, (client) =>
        client.matches.getMatchDetail({ params: { matchId } }),
      ),
    );
  const readPlayerStats = (memberId: number) =>
    readGroup(
      MatchesHandlers,
      Effect.flatMap(matchesClient, (client) =>
        client.matches.getPlayerStats({ params: { memberId } }),
      ),
    );

  describe("an unknown id requested twice costs one PSD call (#3468)", () => {
    it("/matches/:teamId", async () => {
      await readTeamMatches(UNKNOWN);
      await readTeamMatches(UNKNOWN);
      expect(callsTo(`/games/team/${UNKNOWN}/`)).toBe(1);
    });

    it("/match/:matchId/detail", async () => {
      const first = await readMatchDetail(UNKNOWN);
      const second = await readMatchDetail(UNKNOWN);
      expect(callsTo(`/games/${UNKNOWN}/info`)).toBe(1);
      expect(first).toMatchObject({ failure: { _tag: "HttpNotFound" } });
      expect(second).toMatchObject({ failure: { _tag: "HttpNotFound" } });
    });

    it("/ranking/:teamId", async () => {
      await readRanking(UNKNOWN);
      await readRanking(UNKNOWN);
      expect(callsTo(`/teams/${UNKNOWN}/ranking`)).toBe(1);
      // The marker must not hide the handler's own 24 h "no table" note.
      expect(
        await current.kv.get(`ranking:none:team:${UNKNOWN}`),
      ).not.toBeNull();
    });

    it("/statistics/player/:memberId", async () => {
      const first = await readPlayerStats(UNKNOWN);
      const second = await readPlayerStats(UNKNOWN);
      expect(callsTo(`/statistics/player/${UNKNOWN}/`)).toBe(1);
      expect(first).toMatchObject({ failure: { _tag: "HttpNotFound" } });
      expect(second).toMatchObject({ failure: { _tag: "HttpNotFound" } });
    });

    it("/matches/opponent/:teamId/:clubId", async () => {
      await run(getOpponentHistoryHandler(UNKNOWN, UNKNOWN));
      const afterFirst = current.http.calls.length;
      const second = await run(getOpponentHistoryHandler(UNKNOWN, UNKNOWN));
      // First: one games call per season; repeat: nothing at all.
      expect(callsTo(`/games/team/${UNKNOWN}/`)).toBe(seasons.length);
      expect(current.http.calls.length).toBe(afterFirst);
      expect(second).toMatchObject({ failure: { _tag: "ResourceNotFound" } });
    });
  });

  describe("/seasons is cached for 24 h (#3468)", () => {
    it("two opponent lookups for different clubs fetch it once", async () => {
      await run(getOpponentHistoryHandler(1, 456));
      await run(getOpponentHistoryHandler(1, 789));
      expect(
        current.http.calls.filter((url) => url.pathname === "/seasons").length,
      ).toBe(1);
    });
  });
};
