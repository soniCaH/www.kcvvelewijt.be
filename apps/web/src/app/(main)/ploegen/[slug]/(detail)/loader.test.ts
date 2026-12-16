/**
 * The team detail loader over `SanityService.layerTest` and
 * `BffService.layerTest` (#3990, ADR 0003): the related-article rows are typed
 * by Sanity typegen, a failed BFF read is a real `BffError`, and the real
 * classification runs.
 *
 * `apps/api/src/handlers/ranking.ts` maps BOTH "no ranking published yet"
 * (an empty upstream table list — the handler's own `tables.length === 0`
 * guard) AND a genuinely unknown/stale PSD team id
 * (`classifyHttpError` in `apps/api/src/psd/service.ts`, any upstream 404)
 * to the exact same `HttpNotFound`. The loader resolves that 404 to `[]` BEFORE
 * `degradeIfPermanent` ever classifies it (#2795):
 *
 * - `HttpNotFound` on the ranking read → `[]` (`no-table`) — never `null`
 *   (`ranking-unavailable`). Measured against production, five real youth teams
 *   get `HttpNotFound` from `/ranking/{id}` every single time, because their
 *   table genuinely has no rows yet, not because anything is broken.
 * - A permanent `BffError` (a response this deploy cannot decode) → `null`.
 *
 * Both cases keep the fixtures that fulfilled.
 */
import { describe, expect, it, vi } from "@effect/vitest";
import { Effect } from "effect";
import { HttpNotFound } from "@kcvv/api-contract";
import type { Match, RankingTable } from "@kcvv/api-contract";
import { BffError, BffService } from "@/lib/effect/bff-service";
import { RELATED_ARTICLES_QUERY } from "@/lib/repositories/article.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type { RELATED_ARTICLES_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import { teamVM } from "../team.fixtures";
import { loadTeamPage, teamMetadata } from "./loader";

const match = (id: number): Match => ({
  id,
  date: new Date("2026-09-12T15:00:00Z"),
  home_team: { id: 1235, name: "KCVV Elewijt" },
  away_team: { id: 42, name: "FC Perk" },
  status: "scheduled",
  competition: "3e Provinciale A",
  competitionType: "league",
  is_home: true,
});

const table: RankingTable = {
  competition_id: 1,
  competition_name: "3de Afdeling Voetb Vl A",
  entries: [],
};

const article: RELATED_ARTICLES_QUERY_RESULT[number] = {
  id: "article-1",
  title: "Zege tegen Perk",
  slug: "zege-tegen-perk",
  publishedAt: "2026-09-01T10:00:00Z",
  featured: false,
  tags: [],
  coverImageUrl: null,
};

type Bff = Parameters<typeof BffService.layerTest>[0];

const load = (
  bff: Bff,
  team = teamVM(),
  related: RELATED_ARTICLES_QUERY_RESULT = [],
) =>
  loadTeamPage(team).pipe(
    Effect.provide(
      SanityService.layerTest({ [RELATED_ARTICLES_QUERY]: related }),
    ),
    Effect.provide(BffService.layerTest(bff)),
  );

const transient = () => Effect.fail(new BffError({ reason: "transient" }));

describe("loadTeamPage", () => {
  it.effect("reads the fixtures and the ranking of the team's PSD id", () =>
    Effect.gen(function* () {
      const getMatches = vi.fn(() => Effect.succeed([match(7)]));
      const getRanking = vi.fn(() => Effect.succeed([table]));

      const data = yield* load({ getMatches, getRanking });

      expect(getMatches).toHaveBeenCalledWith(9401);
      expect(getRanking).toHaveBeenCalledWith(9401);
      expect(data.psdTeamId).toBe(9401);
      expect(data.bffData).toEqual({
        matches: [match(7)],
        standings: [table],
        teamId: 9401,
      });
    }),
  );

  it.effect(
    "reads a 404 ranking (the BFF's ONLY shape for 'no table yet') as an empty table, fixtures kept (#2795)",
    () =>
      Effect.gen(function* () {
        const data = yield* load({
          getMatches: () => Effect.succeed([match(7)]),
          getRanking: () =>
            Effect.fail(new HttpNotFound({ error: "unknown psd team id" })),
        });

        expect(data.bffData).toEqual({
          matches: [match(7)],
          standings: [],
          teamId: 9401,
        });
      }),
  );

  it.effect(
    "degrades a permanent ranking failure to null, never to an empty table, fixtures kept (#2795)",
    () =>
      Effect.gen(function* () {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const data = yield* load({
          getMatches: () => Effect.succeed([match(7)]),
          getRanking: () => Effect.fail(new BffError({ reason: "permanent" })),
        });
        warn.mockRestore();

        expect(data.bffData).toEqual({
          matches: [match(7)],
          standings: null,
          teamId: 9401,
        });
      }),
  );

  it.effect(
    "degrades a permanent fixtures failure to 'unavailable', whatever the ranking did (#2636)",
    () =>
      Effect.gen(function* () {
        const permanent = yield* load({
          getMatches: () => Effect.fail(new BffError({ reason: "permanent" })),
          getRanking: () => Effect.succeed([table]),
        });
        const notFound = yield* load({
          getMatches: () => Effect.fail(new HttpNotFound({ error: "gone" })),
          getRanking: () => Effect.succeed([table]),
        });
        const bothFailed = yield* load({
          getMatches: () => Effect.fail(new BffError({ reason: "permanent" })),
          getRanking: transient,
        });

        expect(permanent.bffData).toBe("unavailable");
        expect(notFound.bffData).toBe("unavailable");
        expect(bothFailed.bffData).toBe("unavailable");
      }),
  );

  it.effect(
    "fails on a transient failure of either read, so ISR keeps the last good page",
    () =>
      Effect.gen(function* () {
        const fixtures = yield* Effect.flip(
          load({
            getMatches: transient,
            getRanking: () => Effect.succeed([table]),
          }),
        );
        const ranking = yield* Effect.flip(
          load({
            getMatches: () => Effect.succeed([match(7)]),
            getRanking: transient,
          }),
        );

        expect(fixtures).toMatchObject({
          _tag: "BffError",
          reason: "transient",
        });
        expect(ranking).toMatchObject({
          _tag: "BffError",
          reason: "transient",
        });
      }),
  );

  // `parseInt` read "01" as 1 and "12abc" as 12 — a different team's data (#3642).
  it.effect.each(["01", "12abc", null])(
    "treats psdId %j as no PSD id: no match or ranking read",
    (psdId) =>
      Effect.gen(function* () {
        const getMatches = vi.fn(() => Effect.succeed([match(7)]));
        const getRanking = vi.fn(() => Effect.succeed([table]));

        const data = yield* load({ getMatches, getRanking }, teamVM({ psdId }));

        expect(getMatches).not.toHaveBeenCalled();
        expect(getRanking).not.toHaveBeenCalled();
        expect(data.psdTeamId).toBeNull();
        expect(data.bffData).toBeNull();
      }),
  );

  it.effect("reads the team's related articles", () =>
    Effect.gen(function* () {
      const data = yield* load({}, teamVM({ psdId: null }), [article]);

      expect(data.relatedArticles.map((a) => a.slug)).toEqual([
        "zege-tegen-perk",
      ]);
    }),
  );

  it.effect(
    "renders without the related row when its read fails or dies: it is a section, not the subject",
    () =>
      Effect.gen(function* () {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const failed = yield* loadTeamPage(teamVM({ psdId: null })).pipe(
          Effect.provide(
            SanityService.layerTest({
              [RELATED_ARTICLES_QUERY]: () =>
                Effect.fail(
                  new SanityReadError({ cause: new Error("HTTP 503") }),
                ),
            }),
          ),
          Effect.provide(BffService.layerTest({})),
        );
        const died = yield* loadTeamPage(teamVM({ psdId: null })).pipe(
          Effect.provide(
            SanityService.layerTest({
              [RELATED_ARTICLES_QUERY]: () =>
                Effect.die(new Error("Sanity is unreachable")),
            }),
          ),
          Effect.provide(BffService.layerTest({})),
        );
        warn.mockRestore();

        expect(failed.relatedArticles).toEqual([]);
        expect(died.relatedArticles).toEqual([]);
      }),
  );
});

describe("teamMetadata", () => {
  it("describes a senior team with no division as a KCVV Ploeg", () => {
    const metadata = teamMetadata(
      "a",
      teamVM({ teamType: "senior", displayName: "A-Ploeg" }),
    );

    expect(metadata.description).toBe("A-Ploeg - KCVV Elewijt Ploeg");
  });

  it("describes a team by its tagline, then its division", () => {
    const tagline = teamMetadata(
      "a",
      teamVM({ tagline: "Onze jongste spelers", division: "3B" }),
    );
    const division = teamMetadata("a", teamVM({ division: "3B" }));

    expect(tagline.description).toBe("U13 - Onze jongste spelers");
    expect(division.description).toBe("U13 - 3B");
  });

  it("shares the team photo when the team has one", () => {
    const metadata = teamMetadata(
      "a",
      teamVM({ teamImageUrl: "https://cdn/team.jpg" }),
    );

    expect(metadata.openGraph?.images).toEqual([
      { url: "https://cdn/team.jpg", alt: "U13 teamfoto" },
    ]);
  });
});
