/**
 * The team listing loader over `SanityService.layerTest` (#3990, ADR 0003):
 * the rows are typed by Sanity typegen, and the real repository mapper and
 * grouping run.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { TEAMS_LANDING_QUERY } from "@/lib/repositories/team.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type { TEAMS_LANDING_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import { RESERVEN_PSD_ID } from "@/lib/utils/group-teams";
import { loadTeamsPage } from "./loader";

const row = (
  over: Partial<TEAMS_LANDING_QUERY_RESULT[number]>,
): TEAMS_LANDING_QUERY_RESULT[number] => ({
  _id: "team",
  psdId: null,
  name: "KCVV Elewijt",
  displayName: null,
  slug: "kcvv-elewijt",
  age: "A",
  division: null,
  divisionFull: null,
  tagline: null,
  teamImageUrl: null,
  staff: null,
  ...over,
});

const load = (rows: TEAMS_LANDING_QUERY_RESULT) =>
  loadTeamsPage().pipe(
    Effect.provide(SanityService.layerTest({ [TEAMS_LANDING_QUERY]: rows })),
  );

describe("loadTeamsPage", () => {
  it.effect(
    "splits the rows into the two flagships and the directory, named by display name",
    () =>
      Effect.gen(function* () {
        const { aTeam, bTeam, youthByDivision } = yield* load([
          row({
            _id: "u13",
            name: "KCVV Elewijt U13",
            displayName: "U13 Groen",
            slug: "kcvv-elewijt-u13",
            age: "U13",
          }),
          row({
            _id: "b",
            name: "Eerste Elftallen B",
            displayName: "B-kern",
            slug: "eerste-elftallen-b",
          }),
          row({
            _id: "a",
            name: "Eerste Elftallen A",
            displayName: "A-kern",
            slug: "eerste-elftallen-a",
          }),
          row({
            _id: "res",
            name: "Reserven",
            displayName: "Reserven",
            slug: "reserven",
            psdId: RESERVEN_PSD_ID,
          }),
        ]);

        expect(aTeam?.displayName).toBe("A-kern");
        expect(bTeam?.displayName).toBe("B-kern");
        const names = youthByDivision.flatMap((division) =>
          division.teams.map((team) => team.displayName),
        );
        expect(names).toEqual(["Reserven", "U13 Groen"]);
      }),
  );

  it.effect("renders an empty listing when the read fails (#2864)", () =>
    Effect.gen(function* () {
      const failed = yield* loadTeamsPage().pipe(
        Effect.provide(
          SanityService.layerTest({
            [TEAMS_LANDING_QUERY]: () =>
              Effect.fail(
                new SanityReadError({ cause: new Error("HTTP 503") }),
              ),
          }),
        ),
      );
      expect(failed.aTeam).toBeUndefined();
      expect(failed.bTeam).toBeUndefined();
      expect(failed.youthByDivision.flatMap((d) => d.teams)).toEqual([]);
    }),
  );

  it.effect("renders an empty listing when the read dies", () =>
    Effect.gen(function* () {
      const died = yield* loadTeamsPage().pipe(
        Effect.provide(
          SanityService.layerTest({
            [TEAMS_LANDING_QUERY]: () =>
              Effect.die(new Error("Sanity is unreachable")),
          }),
        ),
      );
      expect(died.aTeam).toBeUndefined();
    }),
  );
});
