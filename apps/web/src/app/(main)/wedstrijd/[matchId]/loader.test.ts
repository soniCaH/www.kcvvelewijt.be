/**
 * The match loader over `SanityService.layerTest` and `BffService.layerTest`
 * (#3995, ADR 0003): Sanity rows are typed by typegen, the real mappers run,
 * and a failed BFF read is a real `BffError`.
 */
import { afterEach, beforeEach, vi } from "vitest";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { HttpNotFound, type RankingTable } from "@kcvv/api-contract";
import { KCVV_CLUB_ID } from "@/lib/constants";
import {
  BffError,
  BffService,
  type BffServiceInterface,
} from "@/lib/effect/bff-service";
import { MATCH_ARTICLES_QUERY } from "@/lib/repositories/article.repository";
import { GALLERIES_BY_MATCH_QUERY } from "@/lib/repositories/photoGallery.repository";
import {
  KEEPER_PSD_IDS_QUERY,
  __resetKeeperCacheForTests,
} from "@/lib/repositories/player.repository";
import { MATCHBAL_BY_MATCH_QUERY } from "@/lib/repositories/sponsor.repository";
import { TEAMS_QUERY } from "@/lib/repositories/team.repository";
import { SanityService } from "@/lib/sanity/sanity-service";
import type {
  MATCHBAL_BY_MATCH_QUERY_RESULT,
  MATCH_ARTICLES_QUERY_RESULT,
  TEAMS_QUERY_RESULT,
} from "@/lib/sanity/sanity.types";
import { createMatchDetail } from "./match-detail.fixtures";
import { loadMatchPage, loadStandings } from "./loader";

type SanityRows = Parameters<typeof SanityService.layerTest>[0];

const OPPONENT_ID = 4321;

const teamRow = (
  over: Partial<TEAMS_QUERY_RESULT[number]>,
): TEAMS_QUERY_RESULT[number] => ({
  _id: "team",
  psdId: null,
  name: "KCVV Elewijt",
  displayName: null,
  slug: "eerste-elftallen-a",
  age: "A",
  division: null,
  divisionFull: null,
  teamImageUrl: null,
  ...over,
});

const A_TEAM = teamRow({ _id: "team-a", psdId: "1", displayName: "A-ploeg" });

const leagueMatch = (over = {}) =>
  createMatchDetail({
    id: 3602,
    home_team: { id: KCVV_CLUB_ID, name: "KCVV Elewijt" },
    away_team: { id: OPPONENT_ID, name: "Opponent FC" },
    competitionType: "league",
    kcvv_team_id: 1,
    ...over,
  });

const entry = (clubId: number) => ({
  position: 1,
  team_id: clubId * 10,
  club_id: clubId,
  team_name: `Club ${clubId}`,
  played: 1,
  won: 1,
  drawn: 0,
  lost: 0,
  goals_for: 1,
  goals_against: 0,
  goal_difference: 1,
  points: 3,
});

const table = (id: number, clubIds: number[]): RankingTable => ({
  competition_id: id,
  competition_name: `Reeks ${id}`,
  entries: clubIds.map(entry),
});

const sanityRows = (over: Record<string, unknown> = {}) => ({
  [MATCHBAL_BY_MATCH_QUERY]: null as MATCHBAL_BY_MATCH_QUERY_RESULT,
  [KEEPER_PSD_IDS_QUERY]: [] as (string | null)[],
  [MATCH_ARTICLES_QUERY]: [] as MATCH_ARTICLES_QUERY_RESULT,
  [GALLERIES_BY_MATCH_QUERY]: [],
  [TEAMS_QUERY]: [A_TEAM],
  ...over,
});

const bff = (over: Partial<BffServiceInterface> = {}) =>
  BffService.layerTest({
    getRanking: () => Effect.succeed([table(1, [KCVV_CLUB_ID, OPPONENT_ID])]),
    ...over,
  });

const load = (
  match = leagueMatch(),
  rows: SanityRows = sanityRows(),
  bffAnswers: Partial<BffServiceInterface> = {},
) =>
  loadMatchPage(String(match.id), match.id, match).pipe(
    Effect.provide(SanityService.layerTest(rows)),
    Effect.provide(bff(bffAnswers)),
  );

beforeEach(() => {
  __resetKeeperCacheForTests();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("loadStandings", () => {
  const standings = (
    match: ReturnType<typeof leagueMatch>,
    answers: Partial<BffServiceInterface>,
  ) => loadStandings(match).pipe(Effect.provide(bff(answers)));

  it.effect("picks the table that holds both sides of the match", () =>
    Effect.gen(function* () {
      const result = yield* standings(leagueMatch(), {
        getRanking: () =>
          Effect.succeed([
            table(1, [KCVV_CLUB_ID, 999]),
            table(2, [KCVV_CLUB_ID, OPPONENT_ID]),
          ]),
      });
      expect(result?.map((e) => e.club_id)).toEqual([
        KCVV_CLUB_ID,
        OPPONENT_ID,
      ]);
    }),
  );

  it.effect("falls back to the table that holds only one side", () =>
    Effect.gen(function* () {
      const result = yield* standings(leagueMatch(), {
        getRanking: () =>
          Effect.succeed([table(1, [999]), table(2, [OPPONENT_ID, 998])]),
      });
      expect(result?.map((e) => e.club_id)).toEqual([OPPONENT_ID, 998]);
    }),
  );

  it.effect("asks nothing for a match that is not a league fixture", () =>
    Effect.gen(function* () {
      // `layerTest` dies on a read it has no answer for: a call would fail this.
      const result = yield* loadStandings(
        leagueMatch({ competitionType: "cup" }),
      ).pipe(Effect.provide(BffService.layerTest()));
      expect(result).toEqual([]);
    }),
  );

  it.effect("asks nothing for a pitch-reservation placeholder", () =>
    Effect.gen(function* () {
      const result = yield* loadStandings(
        leagueMatch({ is_placeholder: true }),
      ).pipe(Effect.provide(BffService.layerTest()));
      expect(result).toEqual([]);
    }),
  );

  it.effect("treats a 404 as no ranking yet, not as a failure", () =>
    Effect.gen(function* () {
      const result = yield* standings(leagueMatch(), {
        getRanking: () =>
          Effect.fail(new HttpNotFound({ error: "no ranking yet" })),
      });
      expect(result).toEqual([]);
    }),
  );

  it.effect(
    "degrades a permanent failure to null, so the section says so (#2576)",
    () =>
      Effect.gen(function* () {
        const result = yield* standings(leagueMatch(), {
          getRanking: () => Effect.fail(new BffError({ reason: "permanent" })),
        });
        expect(result).toBeNull();
      }),
  );

  it.effect("keeps a transient failure in the error channel", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        standings(leagueMatch(), {
          getRanking: () => Effect.fail(new BffError({ reason: "transient" })),
        }),
      );
      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );
});

describe("loadMatchPage", () => {
  it.effect("reduces a league match to its view data", () =>
    Effect.gen(function* () {
      const data = yield* load();
      expect(data.matchId).toBe("3602");
      expect(data.numericId).toBe(3602);
      expect(data.standings).toHaveLength(2);
      expect(data.body.sections.map((s) => s.key)).toEqual(["standings"]);
      // The KCVV team (psd id 1) and the opponent link into the related row.
      expect(data.relatedRowItems.map((i) => i.badge)).toEqual([
        "PLOEG",
        "TEGENSTANDER",
      ]);
    }),
  );

  it.effect("names the Matchbal Sponsor of this match", () =>
    Effect.gen(function* () {
      const sponsor = {
        id: "sponsor-1",
        name: "Alupoort",
        url: "https://www.alupoort.be",
        logoUrl: null,
      };
      const data = yield* load(
        leagueMatch(),
        sanityRows({ [MATCHBAL_BY_MATCH_QUERY]: sponsor }),
      );
      expect(data.matchbalSponsor).toEqual(sponsor);
    }),
  );

  it.effect("puts a linked article first in the related row", () =>
    Effect.gen(function* () {
      const data = yield* load(
        leagueMatch(),
        sanityRows({
          [MATCH_ARTICLES_QUERY]: [
            {
              id: "a1",
              title: "Verslag",
              lead: "",
              slug: "verslag",
              publishedAt: null,
              articleType: "matchRecap",
              coverImageUrl: null,
            },
          ],
        }),
      );
      expect(data.relatedRowItems[0]).toMatchObject({
        badge: "VERSLAG",
        href: "/nieuws/verslag",
      });
    }),
  );

  it.effect(
    "degrades every Sanity section on a read that fails, and still renders",
    () =>
      Effect.gen(function* () {
        // No rows at all: each Sanity read dies, each degrades to its fallback.
        const data = yield* load(leagueMatch(), {});
        expect(data.matchbalSponsor).toBeNull();
        expect(data.relatedRowItems.map((i) => i.badge)).toEqual([]);
        expect(data.standings).toHaveLength(2);
        expect(console.warn).toHaveBeenCalled();
      }),
  );

  it.effect("flags the KCVV keeper from Sanity, and the other side by #1", () =>
    Effect.gen(function* () {
      const player = (id: number, number: number) => ({
        id,
        name: `P${id}`,
        number,
        isCaptain: false,
        status: "starter" as const,
      });
      const data = yield* load(
        leagueMatch({
          lineup: {
            home: [player(10, 5), player(11, 1)],
            away: [player(20, 1), player(21, 5)],
          },
        }),
        sanityRows({ [KEEPER_PSD_IDS_QUERY]: ["10"] }),
      );
      // `MatchDetail` carries no KCVV side, so both sides use jersey #1.
      expect(data.homeLineup.map((p) => p.isKeeper)).toEqual([false, true]);
      expect(data.awayLineup.map((p) => p.isKeeper)).toEqual([true, false]);
    }),
  );

  it.effect("shows no lineup, events or standings on a pitch reservation", () =>
    Effect.gen(function* () {
      const data = yield* load(
        leagueMatch({
          is_placeholder: true,
          home_team: { id: KCVV_CLUB_ID, name: "KCVV Elewijt" },
          away_team: { id: KCVV_CLUB_ID, name: "KCVV Elewijt" },
        }),
      );
      expect(data.isReduced).toBe(true);
      expect(data.body.sections).toEqual([]);
    }),
  );

  it.effect("rejects with a transient ranking failure", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        load(leagueMatch(), sanityRows(), {
          getRanking: () => Effect.fail(new BffError({ reason: "transient" })),
        }),
      );
      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );

  describe("related row", () => {
    it.effect("shows the KCVV team's picture and no placeholder artefact", () =>
      Effect.gen(function* () {
        const data = yield* load(
          leagueMatch(),
          sanityRows({
            [TEAMS_QUERY]: [
              teamRow({
                _id: "team-a",
                psdId: "1",
                displayName: "A-ploeg",
                teamImageUrl: "https://cdn.example.com/a-ploeg.jpg",
              }),
            ],
          }),
        );
        const team = data.relatedRowItems.find((i) => i.badge === "PLOEG");
        expect(team?.imageUrl).toBe("https://cdn.example.com/a-ploeg.jpg");
        expect(team?.artefact).toBeUndefined();
      }),
    );

    it.effect("gives a KCVV team without a picture the team artefact", () =>
      Effect.gen(function* () {
        const data = yield* load();
        const team = data.relatedRowItems.find((i) => i.badge === "PLOEG");
        expect(team?.imageUrl).toBeUndefined();
        expect(team?.artefact).toEqual({ kind: "team" });
      }),
    );

    it.effect("links the home side as the opponent when KCVV is away", () =>
      Effect.gen(function* () {
        const data = yield* load(
          leagueMatch({
            home_team: { id: OPPONENT_ID, name: "Opponent FC" },
            away_team: { id: KCVV_CLUB_ID, name: "KCVV Elewijt" },
          }),
        );
        const opponent = data.relatedRowItems.find(
          (i) => i.badge === "TEGENSTANDER",
        );
        expect(opponent).toMatchObject({
          title: "Opponent FC",
          href: `/tegenstander/${OPPONENT_ID}`,
        });
      }),
    );

    it.effect("links no opponent when neither side is KCVV", () =>
      Effect.gen(function* () {
        const data = yield* load(
          leagueMatch({
            home_team: { id: 11, name: "Club A" },
            away_team: { id: 12, name: "Club B" },
          }),
        );
        expect(data.relatedRowItems.map((i) => i.badge)).toEqual(["PLOEG"]);
      }),
    );

    it.effect("shows the opponent's logo and no placeholder artefact", () =>
      Effect.gen(function* () {
        const data = yield* load(
          leagueMatch({
            away_team: {
              id: OPPONENT_ID,
              name: "Opponent FC",
              logo: "https://cdn.example.com/opponent.png",
            },
          }),
        );
        const opponent = data.relatedRowItems.find(
          (i) => i.badge === "TEGENSTANDER",
        );
        expect(opponent?.imageUrl).toBe("https://cdn.example.com/opponent.png");
        expect(opponent?.artefact).toBeUndefined();
      }),
    );

    it.effect("gives an opponent without a logo a club artefact", () =>
      Effect.gen(function* () {
        const data = yield* load();
        const opponent = data.relatedRowItems.find(
          (i) => i.badge === "TEGENSTANDER",
        );
        expect(opponent?.imageUrl).toBeUndefined();
        expect(opponent?.artefact).toEqual({
          kind: "club",
          name: "Opponent FC",
        });
      }),
    );
  });
});
