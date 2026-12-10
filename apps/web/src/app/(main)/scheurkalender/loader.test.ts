/**
 * The scheurkalender loader over `SanityService.layerTest` and
 * `BffService.layerTest` (#3992, ADR 0003): the real filters and mappers run;
 * Sanity and the BFF are the edges.
 */
import { afterEach, beforeEach, vi } from "vitest";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { BffError, BffService } from "@/lib/effect/bff-service";
import type { Match } from "@/lib/effect/match.schema";
import { TEAMS_QUERY } from "@/lib/repositories/team.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type { TEAMS_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import { loadScheurkalenderPage } from "./loader";

const teamRow = (
  psdId: string | null,
  name: string,
  over: Partial<TEAMS_QUERY_RESULT[number]> = {},
): TEAMS_QUERY_RESULT[number] => ({
  _id: `team-${psdId}`,
  name,
  displayName: name,
  slug: name.toLowerCase().replaceAll(" ", "-"),
  age: "A",
  psdId,
  division: null,
  divisionFull: null,
  teamImageUrl: null,
  ...over,
});

const match = (id: number, over: Partial<Match> = {}): Match =>
  ({
    id,
    date: new Date("2026-09-06T00:00:00.000Z"),
    time: "15:00",
    home_team: { id: 1235, name: "KCVV Elewijt" },
    away_team: { id: 2, name: "KFC Turnhout" },
    status: "scheduled",
    competition: "2e Nationale",
    competitionType: "league",
    is_home: true,
    ...over,
  }) as Match;

const TEAMS = [
  teamRow("101", "KCVV Elewijt"),
  teamRow("102", "KCVV Elewijt B"),
];

const load = (
  teams: TEAMS_QUERY_RESULT,
  getMatches: (teamId: number) => Effect.Effect<readonly Match[], BffError>,
) =>
  loadScheurkalenderPage().pipe(
    Effect.provide(SanityService.layerTest({ [TEAMS_QUERY]: teams })),
    Effect.provide(BffService.layerTest({ getMatches })),
  );

describe("loadScheurkalenderPage", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect(
    "labels each fixture by the squad it was read for, opponent from KCVV's side",
    () =>
      Effect.gen(function* () {
        const { matches } = yield* load(TEAMS, (teamId) =>
          Effect.succeed(
            teamId === 101
              ? [match(1)]
              : [
                  match(2, {
                    is_home: false,
                    home_team: { id: 7, name: "KFC Mol" },
                    away_team: { id: 1235, name: "KCVV Elewijt B" },
                  }),
                ],
          ),
        );

        expect(matches).toEqual([
          {
            id: 1,
            date: "2026-09-06",
            time: "15:00",
            opponent: "KFC Turnhout",
            kcvvLabel: "A",
            kcvvIsHome: true,
          },
          {
            id: 2,
            date: "2026-09-06",
            time: "15:00",
            opponent: "KFC Mol",
            kcvvLabel: "B",
            kcvvIsHome: false,
          },
        ]);
      }),
  );

  it.effect(
    "keeps league fixtures only, once per match id, by date then kickoff",
    () =>
      Effect.gen(function* () {
        const { matches } = yield* load(TEAMS, () =>
          Effect.succeed([
            match(3, { time: "20:00" }),
            match(1, { time: "14:00" }),
            match(1, { time: "14:00" }),
            match(2, { competitionType: "cup" }),
            match(4, { date: new Date("2026-08-30T00:00:00.000Z") }),
          ]),
        );

        expect(matches.map((m) => m.id)).toEqual([4, 1, 3]);
      }),
  );

  it.effect("leaves the youth teams and Reserven off the poster", () =>
    Effect.gen(function* () {
      const asked: number[] = [];

      yield* load(
        [
          teamRow("101", "KCVV Elewijt"),
          teamRow("102", "KCVV Elewijt U15", { age: "U15" }),
          teamRow(null, "KCVV Elewijt Zonder Id"),
        ],
        (teamId) => {
          asked.push(teamId);
          return Effect.succeed([]);
        },
      );

      expect(asked).toEqual([101]);
    }),
  );

  it.effect("derives the season label from the first fixture's date", () =>
    Effect.gen(function* () {
      const { season } = yield* load(TEAMS, () => Effect.succeed([match(1)]));

      expect(season).toBe("’26/’27");
    }),
  );

  it.effect("keeps the other team's fixtures when one team's read fails", () =>
    Effect.gen(function* () {
      const { matches } = yield* load(TEAMS, (teamId) =>
        teamId === 101
          ? Effect.fail(new BffError({ reason: "transient" }))
          : Effect.succeed([match(2)]),
      );

      expect(matches.map((m) => m.id)).toEqual([2]);
      expect(console.warn).toHaveBeenCalled();
    }),
  );

  it.effect(
    "fails when the team list cannot be read: it is the sheet's subject",
    () =>
      Effect.gen(function* () {
        const failure = yield* loadScheurkalenderPage().pipe(
          Effect.provide(
            SanityService.layerTest({
              [TEAMS_QUERY]: () =>
                Effect.fail(new SanityReadError({ cause: new Error("down") })),
            }),
          ),
          Effect.provide(BffService.layerTest()),
          Effect.flip,
        );

        expect(failure).toBeInstanceOf(SanityReadError);
      }),
  );
});
