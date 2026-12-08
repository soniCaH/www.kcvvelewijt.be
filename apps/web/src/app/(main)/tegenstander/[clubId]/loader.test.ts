/**
 * The opponent loader over `SanityService.layerTest` and
 * `BffService.layerTest` (#3989, ADR 0003): the team rows are typed by Sanity
 * typegen, the real mappers run, and a failed BFF read is a real `BffError`.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { HttpNotFound } from "@kcvv/api-contract";
import type { Match, OpponentHistory } from "@kcvv/api-contract";
import {
  BffError,
  BffService,
  type BffServiceInterface,
} from "@/lib/effect/bff-service";
import { TEAMS_QUERY } from "@/lib/repositories/team.repository";
import { SanityService } from "@/lib/sanity/sanity-service";
import type { TEAMS_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import { RESERVEN_PSD_ID } from "@/lib/utils/group-teams";
import { loadOpponentPage } from "./loader";

const CLUB_ID = 11001;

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
const B_TEAM = teamRow({
  _id: "team-b",
  psdId: "2",
  displayName: "B-ploeg",
  slug: "eerste-elftallen-b",
});
// Present in the team list the way production Sanity is (#2463's own
// regression): proves `selectSeniorTeams` keeps Reserven off this page.
const RESERVEN_TEAM = teamRow({
  _id: "team-reserven",
  psdId: RESERVEN_PSD_ID,
  displayName: "Reserven",
  slug: "reserven",
});

const match = (id: number, date: string): Match => ({
  id,
  date: new Date(date),
  home_team: { id: 1235, name: "KCVV Elewijt" },
  away_team: { id: CLUB_ID, name: "Opponent FC" },
  status: "finished",
  competition: "3e Provinciale A",
  competitionType: "league",
  is_home: true,
});

const history = (wins: number, matches: Match[]): OpponentHistory => ({
  opponent: { id: CLUB_ID, name: "Opponent FC" },
  summary: { wins, draws: 0, losses: 0, goalsFor: wins * 2, goalsAgainst: 0 },
  matches,
});

const load = (
  teams: TEAMS_QUERY_RESULT,
  getOpponentHistory: BffServiceInterface["getOpponentHistory"],
) =>
  loadOpponentPage(CLUB_ID).pipe(
    Effect.provide(SanityService.layerTest({ [TEAMS_QUERY]: teams })),
    Effect.provide(BffService.layerTest({ getOpponentHistory })),
  );

const unknownPairing = () =>
  Effect.fail(new HttpNotFound({ error: "unknown" }));

describe("loadOpponentPage", () => {
  it.effect("reads each senior squad's own history, never Reserven's", () =>
    Effect.gen(function* () {
      const reads: Array<[number, number]> = [];
      const data = yield* load(
        [A_TEAM, B_TEAM, RESERVEN_TEAM],
        (teamId, clubId) => {
          reads.push([teamId, clubId]);
          return teamId === 1
            ? Effect.succeed(history(4, [match(1, "2026-02-14")]))
            : Effect.succeed(history(3, [match(2, "2026-02-15")]));
        },
      );

      expect(reads.toSorted()).toEqual([
        [1, CLUB_ID],
        [2, CLUB_ID],
      ]);
      expect(data?.opponentName).toBe("Opponent FC");
      expect(data?.squadOrder).toEqual(["A-ploeg", "B-ploeg"]);
      // One summary per squad, never summed together (#2463).
      expect(data?.sections.map((s) => [s.squadLabel, s.summary.wins])).toEqual(
        [
          ["A-ploeg", 4],
          ["B-ploeg", 3],
        ],
      );
    }),
  );

  it.effect(
    "keeps a squad that never met the opponent out of the sections",
    () =>
      Effect.gen(function* () {
        const data = yield* load([A_TEAM, B_TEAM], (teamId) =>
          teamId === 1
            ? Effect.succeed(history(1, [match(1, "2026-02-14")]))
            : unknownPairing(),
        );
        expect(data?.sections.map((s) => s.squadLabel)).toEqual(["A-ploeg"]);
        expect(data?.squadOrder).toEqual(["A-ploeg"]);
        expect(data?.unavailableSquads).toEqual([]);
      }),
  );

  it.effect("is null when no squad has any history, so the page 404s", () =>
    Effect.gen(function* () {
      const data = yield* load([A_TEAM, B_TEAM], unknownPairing);
      expect(data).toBeNull();
    }),
  );

  it.effect("is null, with no BFF read, when there is no senior squad", () =>
    Effect.gen(function* () {
      const data = yield* load([RESERVEN_TEAM], () =>
        Effect.die(new Error("no read expected")),
      );
      expect(data).toBeNull();
    }),
  );

  it.effect("skips a squad whose psdId is not a strict id", () =>
    Effect.gen(function* () {
      const reads: number[] = [];
      yield* load([A_TEAM, { ...B_TEAM, psdId: "02" }], (teamId) => {
        reads.push(teamId);
        return Effect.succeed(history(1, [match(1, "2026-02-14")]));
      });
      expect(reads).toEqual([1]);
    }),
  );

  it.effect(
    "names a squad the upstream refused (503) instead of failing the page",
    () =>
      // Production 2026-10-19: PSD's daily budget refused the B-ploeg read
      // (503) while the A-ploeg history was cached; the whole page 500'd.
      Effect.gen(function* () {
        const data = yield* load([A_TEAM, B_TEAM], (teamId) =>
          teamId === 1
            ? Effect.succeed(history(4, [match(1, "2026-02-14")]))
            : Effect.fail(
                new BffError({ reason: "transient", upstreamStatus: 503 }),
              ),
        );
        expect(data?.squadOrder).toEqual(["A-ploeg", "B-ploeg"]);
        expect(data?.sections.map((s) => s.squadLabel)).toEqual(["A-ploeg"]);
        expect(data?.unavailableSquads).toEqual(["B-ploeg"]);
      }),
  );

  it.effect("keeps a failed A-ploeg above a loaded B-ploeg", () =>
    Effect.gen(function* () {
      const data = yield* load([A_TEAM, B_TEAM], (teamId) =>
        teamId === 2
          ? Effect.succeed(history(3, [match(2, "2026-02-15")]))
          : Effect.fail(
              new BffError({ reason: "transient", upstreamStatus: 503 }),
            ),
      );
      expect(data?.squadOrder).toEqual(["A-ploeg", "B-ploeg"]);
    }),
  );

  it.effect(
    "fails the read when a squad timed out, so ISR keeps its last good page",
    () =>
      // A timeout or a transport failure is no upstream refusal: before this
      // page was a loader it threw too, and a section that vanished for a
      // blip would be cached for the whole 15-minute window.
      Effect.gen(function* () {
        const failure = yield* Effect.flip(
          load([A_TEAM, B_TEAM], (teamId) =>
            teamId === 1
              ? Effect.succeed(history(4, [match(1, "2026-02-14")]))
              : Effect.fail(new BffError({ reason: "transient" })),
          ),
        );
        expect(failure).toMatchObject({
          _tag: "BffError",
          reason: "transient",
        });
      }),
  );

  it.effect(
    "dies when every squad failed, so ISR keeps serving its last good page",
    () =>
      Effect.gen(function* () {
        const exit = yield* Effect.exit(
          load([A_TEAM, B_TEAM], () =>
            Effect.fail(
              new BffError({ reason: "transient", upstreamStatus: 503 }),
            ),
          ),
        );
        expect(Exit.hasDies(exit)).toBe(true);
      }),
  );

  it.effect(
    "does not read a permanent failure as 'never played': it fails the read",
    () =>
      // A decode failure would otherwise cache a wrong "no history" read for
      // the whole 15-minute ISR window (#2782).
      Effect.gen(function* () {
        const failure = yield* Effect.flip(
          load([A_TEAM, B_TEAM], (teamId) =>
            teamId === 1
              ? Effect.succeed(history(4, [match(1, "2026-02-14")]))
              : Effect.fail(new BffError({ reason: "permanent" })),
          ),
        );
        expect(failure).toMatchObject({
          _tag: "BffError",
          reason: "permanent",
        });
      }),
  );
});
