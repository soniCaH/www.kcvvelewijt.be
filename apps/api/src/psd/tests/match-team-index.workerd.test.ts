/**
 * #3489: the match-team index build (about 21 PSD calls) runs under a gate
 * flight, against the REAL KV + Durable Object gate. N concurrent readers on an
 * expired index used to rebuild it N times; now exactly one builds and the
 * rest wait, then read the leader's cached result.
 */
import { env } from "cloudflare:test";
import { describe, it, expect } from "vitest";
import { Effect, Layer } from "effect";
import { PsdService } from "../service";
import { PsdGateService } from "../gate";
import { KvCacheService } from "../../cache/kv-cache";
import { SanityProjectionService } from "../../sanity/projection";
import { makeTestEnvLayer } from "../../test-helpers/env-layer";
import { makeSanityProjectionStub } from "../../test-helpers/sanity-projection-stub";
import { fakeHttpClient } from "../../test-helpers/fake-http-client";

const sanity = makeSanityProjectionStub({
  getVisibleTeamPsdIds: () => Effect.succeed(["1"]),
});

// Live clock, not a TestClock: the real gate makes followers wait in real
// time, so the season spans the real today.
const season = {
  id: 42,
  name: "2024-2025",
  start: new Date(Date.now() - 30 * 86_400_000).toISOString(),
  end: new Date(Date.now() + 30 * 86_400_000).toISOString(),
};

const detail = {
  general: {
    id: 99,
    date: "2025-01-15 15:00",
    homeClub: { id: 123, name: "KCVV Elewijt" },
    awayClub: { id: 456, name: "Opponent FC" },
    goalsHomeTeam: 2,
    goalsAwayTeam: 0,
    competitionType: { id: 1, name: "3de Nationale", type: "LEAGUE" },
    viewGameReport: true,
    status: 0,
  },
};

describe("getMatchTeamIndex single flight (workerd)", () => {
  it("N concurrent callers on an expired index trigger exactly one build", async () => {
    // Seed everything but the index, so the only `/games/team/` traffic is the build.
    await env.PSD_CACHE.put("psd:teams-by-id", "{}");
    await env.PSD_CACHE.put("psd:current-season-id", JSON.stringify(season));
    await env.PSD_CACHE.put("psd:competition-labels", "{}");

    const json = (body: unknown) => Response.json(body);
    const http = fakeHttpClient(async (input) => {
      const url = String(input);
      if (url.includes("/games/team/")) {
        await new Promise((r) => setTimeout(r, 150)); // long enough for followers to pile up
        return json({ content: [] });
      }
      if (url.includes("/teams")) {
        return json([
          {
            id: 1,
            name: "KCVV Elewijt A",
            age: "A",
            gender: "mannen",
            footbelId: 123,
            active: true,
          },
        ]);
      }
      return json(detail);
    });

    const layer = PsdService.layerWithoutDependencies.pipe(
      Layer.provideMerge(
        Layer.mergeAll(
          KvCacheService.layer,
          PsdGateService.layer,
          Layer.succeed(SanityProjectionService, sanity),
          http.layer,
        ),
      ),
      Layer.provideMerge(
        makeTestEnvLayer({ PSD_CACHE: env.PSD_CACHE, PSD_GATE: env.PSD_GATE }),
      ),
    );

    const read = () =>
      Effect.runPromise(
        Effect.gen(function* () {
          const service = yield* PsdService;
          return yield* service.getMatchDetail(99);
        }).pipe(Effect.provide(layer)),
      );

    const results = await Promise.all(Array.from({ length: 5 }, read));

    expect(results).toHaveLength(5);
    // One team in the index fixture, so one build = one games call.
    expect(
      http.calls.filter((url) => url.pathname.startsWith("/games/team/")),
    ).toHaveLength(1);
  });
});
