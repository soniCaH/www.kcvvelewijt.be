/**
 * `PsdService.getOpponentHistory`, run on Node (`opponent.test.ts`) and in
 * real workerd (`opponent.workerd.test.ts`): the real service over a fake
 * `HttpClient` (#3980).
 */
import { describe, expect, it } from "vitest";
import { Schema as S } from "effect";
import { OpponentHistory } from "@kcvv/api-contract";
import { isPartialFanout } from "../service";
import type { UpstreamUnavailableError } from "../errors";
import { CLUB_VENUE } from "../venue";
import { runPsd } from "./psd-service.harness";
import type { KvWorld } from "../../test-helpers/kv-world";

const kvSeed: Record<string, string> = {
  // An empty label map, so getCompetitionLabels() makes no /competitions call.
  "psd:competition-labels": "{}",
  "psd:teams-by-id": JSON.stringify({
    "1": { name: "Eerste Elftallen A", age: "A" },
    "9": { name: "KCVVE U10", age: "U10" },
  }),
};

/** PSD by path: `/seasons`, then one games list per season id. */
const psdAnswers =
  (seasons: unknown, perSeason: Record<number, Response | (() => Response)>) =>
  (url: URL): Response | undefined => {
    if (url.pathname === "/seasons") return Response.json(seasons);
    const season = /^\/games\/team\/\d+\/seasons\/(\d+)$/.exec(url.pathname);
    const answer = season ? perSeason[Number(season[1])] : undefined;
    // undefined: runPsd fails the test, even when the service swallows it.
    if (!answer) return undefined;
    return typeof answer === "function" ? answer() : answer;
  };

const json = (body: unknown) => () => Response.json(body);
const status = (code: number) => () => new Response("", { status: code });

const allSeasons = [
  {
    id: 1,
    name: "2023-2024",
    start: "2023-08-01T00:00:00Z",
    end: "2024-06-30T23:59:59Z",
  },
  {
    id: 2,
    name: "2024-2025",
    start: "2024-08-01T00:00:00Z",
    end: "2025-06-30T23:59:59Z",
  },
];

// Season 1: KCVV (teamId=1) is home, wins 2-1 against club 456
const season1Matches = {
  content: [
    {
      id: 101,
      status: 0,
      date: "2024-01-15 00:00",
      time: "15:00",
      homeClub: { id: 100, name: "KCVV Elewijt", logo: "https://cdn/100.png" },
      awayClub: { id: 456, name: "Opponent FC", logo: "https://cdn/456.png" },
      homeTeamId: 1,
      awayTeamId: 99,
      goalsHomeTeam: 2,
      goalsAwayTeam: 1,
      competitionType: { id: 1, name: "3de Nationale", type: "LEAGUE" },
    },
  ],
};

// Season 2: KCVV (teamId=1) is away, loses 0-3 against club 456
const season2Matches = {
  content: [
    {
      id: 201,
      status: 0,
      date: "2024-10-20 00:00",
      time: "15:00",
      homeClub: { id: 456, name: "Opponent FC", logo: "https://cdn/456.png" },
      awayClub: { id: 100, name: "KCVV Elewijt", logo: "https://cdn/100.png" },
      homeTeamId: 99,
      awayTeamId: 1,
      goalsHomeTeam: 3,
      goalsAwayTeam: 0,
      competitionType: { id: 2, name: "3de Nationale", type: "LEAGUE" },
    },
    // A match against a different club — must be filtered out
    {
      id: 202,
      status: 0,
      date: "2024-11-05 00:00",
      time: "15:00",
      homeClub: { id: 100, name: "KCVV Elewijt", logo: "https://cdn/100.png" },
      awayClub: { id: 789, name: "Other Club", logo: null },
      homeTeamId: 1,
      awayTeamId: 88,
      goalsHomeTeam: 1,
      goalsAwayTeam: 1,
      competitionType: { id: 2, name: "3de Nationale", type: "LEAGUE" },
    },
  ],
};

export const opponentScenarios = (world: KvWorld) => {
  const run = runPsd(world);

  describe("PsdService.getOpponentHistory", () => {
    const history = (
      teamId: number,
      answer: (url: URL) => Response | undefined,
    ) =>
      run((psd) => psd.getOpponentHistory(teamId, 456), {
        kv: kvSeed,
        answer,
      });

    it("returns opponent info, W/D/L summary and filtered sorted matches across all seasons", async () => {
      const { result } = await history(
        1,
        psdAnswers(allSeasons, {
          1: json(season1Matches),
          2: json(season2Matches),
        }),
      );

      expect(result._tag).toBe("Success");
      if (result._tag === "Success") {
        const history = result.success;
        expect(isPartialFanout(history)).toBe(false);

        // Opponent info
        expect(history.opponent.id).toBe(456);
        expect(history.opponent.name).toBe("Opponent FC");

        // Summary: season1=WIN(2-1), season2=LOSS(0-3). Match 202 filtered out.
        expect(history.summary.wins).toBe(1);
        expect(history.summary.draws).toBe(0);
        expect(history.summary.losses).toBe(1);
        expect(history.summary.goalsFor).toBe(2); // 2 (home win) + 0 (away loss)
        expect(history.summary.goalsAgainst).toBe(4); // 1 + 3

        // Only 2 matches against club 456, sorted descending by date
        expect(history.matches).toHaveLength(2);
        expect(history.matches[0]!.id).toBe(201); // 2024-10-20 comes after 2024-01-15
        expect(history.matches[1]!.id).toBe(101);

        // is_home set correctly
        expect(history.matches[0]!.is_home).toBe(false); // KCVV away in match 201
        expect(history.matches[1]!.is_home).toBe(true); // KCVV home in match 101

        // kcvv_team_label from the cached team map: "Eerste Elftallen A" → "A-Ploeg" (#3235)
        expect(history.matches[0]!.kcvv_team_label).toBe("A-Ploeg");
        expect(history.matches[1]!.kcvv_team_label).toBe("A-Ploeg");

        // Schema validation
        expect(() =>
          S.decodeUnknownSync(OpponentHistory)(history),
        ).not.toThrow();
      }
    });

    // #4085: an unreadable date used to throw inside the season loop.
    it("drops a game with a bad date and answers the rest", async () => {
      const { result } = await history(
        1,
        psdAnswers(allSeasons, {
          1: json({
            content: [
              ...season1Matches.content,
              { ...season1Matches.content[0]!, id: 102, date: "garbage" },
            ],
          }),
          2: json(season2Matches),
        }),
      );

      expect(result._tag).toBe("Success");
      if (result._tag === "Success") {
        expect(result.success.matches.map((m) => m.id)).toEqual([201, 101]);
      }
    });

    it("returns only scheduled (0 goals) matches without counting them in W/D/L", async () => {
      const scheduledMatch = {
        content: [
          {
            id: 301,
            status: 0,
            date: "2099-05-01 00:00",
            time: "15:00",
            homeClub: { id: 100, name: "KCVV Elewijt", logo: null },
            awayClub: { id: 456, name: "Opponent FC", logo: null },
            homeTeamId: 1,
            awayTeamId: 99,
            goalsHomeTeam: null,
            goalsAwayTeam: null,
            competitionType: { id: 1, name: "3de Nationale", type: "LEAGUE" },
          },
        ],
      };
      const { result } = await history(
        1,
        psdAnswers([allSeasons[0]], { 1: json(scheduledMatch) }),
      );

      expect(result._tag).toBe("Success");
      if (result._tag === "Success") {
        expect(result.success.matches).toHaveLength(1);
        // No finished matches → all zero
        expect(result.success.summary.wins).toBe(0);
        expect(result.success.summary.draws).toBe(0);
        expect(result.success.summary.losses).toBe(0);
        expect(result.success.summary.goalsFor).toBe(0);
        expect(result.success.summary.goalsAgainst).toBe(0);
      }
    });

    it("fails with ResourceNotFoundError when no matches found against the club", async () => {
      const { result } = await history(
        1,
        psdAnswers([allSeasons[0]], { 1: json({ content: [] }) }),
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure._tag).toBe("ResourceNotFound");
      }
    });

    it("fails with UpstreamUnavailableError when seasons fetch fails", async () => {
      const { result } = await history(
        1,
        () => new Response("", { status: 503 }),
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure._tag).toBe("UpstreamUnavailable");
        expect((result.failure as UpstreamUnavailableError).status).toBe(503);
      }
    });

    it("labels nothing when the team is unknown to /teams", async () => {
      const { result } = await history(
        2,
        psdAnswers([allSeasons[0]], { 1: json(season1Matches) }),
      );

      expect(result._tag).toBe("Success");
      if (result._tag === "Success") {
        expect(result.success.matches).toHaveLength(1);
        expect(result.success.matches[0]!.kcvv_team_label).toBeUndefined();
      }
    });

    it("hides a U10 team's scores and so counts no result (#3428)", async () => {
      const { result } = await history(
        9,
        psdAnswers([allSeasons[0]], { 1: json(season1Matches) }),
      );

      expect(result._tag).toBe("Success");
      if (result._tag === "Success") {
        expect(result.success.matches[0]!.home_team.score).toBeUndefined();
        expect(result.success.matches[0]!.away_team.score).toBeUndefined();
        expect(result.success.summary).toEqual({
          wins: 0,
          draws: 0,
          losses: 0,
          goalsFor: 0,
          goalsAgainst: 0,
        });
      }
    });

    it("fails with UpstreamUnavailableError when some seasons fail and no opponent matches are found", async () => {
      // Season 1 fails, season 2 succeeds but has no matches against club 456
      const noOpponentMatches = {
        content: [
          {
            id: 999,
            status: 0,
            date: "2024-03-01 00:00",
            time: "15:00",
            homeClub: { id: 100, name: "KCVV Elewijt", logo: null },
            awayClub: { id: 789, name: "Other Club", logo: null },
            homeTeamId: 1,
            awayTeamId: 88,
            goalsHomeTeam: null,
            goalsAwayTeam: null,
            competitionType: { id: 1, name: "3de Nationale", type: "LEAGUE" },
          },
        ],
      };
      const { result } = await history(
        1,
        psdAnswers(allSeasons, {
          1: status(502),
          2: json(noOpponentMatches),
        }),
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure._tag).toBe("UpstreamUnavailable");
        expect((result.failure as UpstreamUnavailableError).status).toBe(503);
      }
    });

    it("skips failed season fetches and continues with available seasons", async () => {
      const { result } = await history(
        1,
        psdAnswers(allSeasons, { 1: status(500), 2: json(season2Matches) }),
      );

      expect(result._tag).toBe("Success");
      if (result._tag === "Success") {
        // Only match 201 (from season 2) against club 456
        expect(result.success.matches).toHaveLength(1);
        expect(result.success.matches[0]!.id).toBe(201);
        expect(result.success.summary.wins).toBe(0);
        expect(result.success.summary.losses).toBe(1);
        // A season failed: the history is incomplete and cached briefly (#3489).
        expect(isPartialFanout(result.success)).toBe(true);
      }
    });

    // #2491 review: a season with fewer than 2 games can't resolve
    // `deriveOwnClubId`, and the game carries no `homeTeamId`/`teamId` either
    // — the exact combination that used to ship `is_home: true` (patched on
    // after the fact from the caller-supplied `clubId`) with `venue:
    // undefined` (resolved earlier, from the unresolved pre-fallback
    // `isHome`). Both are now derived from the same `perGameOwnClubId`, so a
    // home fixture reached only through this fallback still gets its venue.
    it("resolves a consistent is_home + venue via the clubId fallback when the season has too few games to derive ownClubId", async () => {
      const oneGameSeason = {
        content: [
          {
            id: 401,
            status: 0,
            date: "2025-01-01 00:00",
            time: "15:00",
            homeClub: { id: 100, name: "KCVV Elewijt", logo: null },
            awayClub: { id: 456, name: "Opponent FC", logo: null },
            // No homeTeamId/awayTeamId/teamId — forces the ownClubId branch.
            goalsHomeTeam: 2,
            goalsAwayTeam: 0,
            competitionType: { id: 1, name: "3de Nationale", type: "LEAGUE" },
          },
        ],
      };
      const { result } = await history(
        1,
        psdAnswers([allSeasons[0]], { 1: json(oneGameSeason) }),
      );

      expect(result._tag).toBe("Success");
      if (result._tag === "Success") {
        expect(result.success.matches).toHaveLength(1);
        const match = result.success.matches[0]!;
        // KCVV (100) is home, the opponent (456) is away → is_home: true,
        // and — the point of this test — a venue to match.
        expect(match.is_home).toBe(true);
        expect(match.venue).toBe(CLUB_VENUE);
      }
    });
  });
};
