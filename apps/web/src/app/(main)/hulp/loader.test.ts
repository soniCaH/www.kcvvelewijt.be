/**
 * The `/hulp` loader over `SanityService.layerTest` (#3995, ADR 0003): the rows
 * are typed by Sanity typegen and the real mappers run.
 */
import { afterEach, beforeEach, vi } from "vitest";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { RESPONSIBILITY_PATHS_QUERY } from "@/lib/repositories/responsibility.repository";
import { TEAMS_LANDING_QUERY } from "@/lib/repositories/team.repository";
import { ORGANIGRAM_NODES_QUERY } from "@/lib/repositories/staff.repository";
import { SanityService } from "@/lib/sanity/sanity-service";
import type { TEAMS_LANDING_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import { loadHulpPage } from "./loader";

type SanityRows = Parameters<typeof SanityService.layerTest>[0];

const NOW = new Date("2026-12-08T10:00:00Z");

const load = (rows: SanityRows) =>
  loadHulpPage(NOW).pipe(Effect.provide(SanityService.layerTest(rows)));

const landingTeam = (
  over: Partial<TEAMS_LANDING_QUERY_RESULT[number]>,
): TEAMS_LANDING_QUERY_RESULT[number] => ({
  _id: "team-1",
  psdId: null,
  name: "U15",
  displayName: null,
  slug: "u15",
  age: "U15",
  division: null,
  divisionFull: null,
  tagline: null,
  teamImageUrl: null,
  staff: [],
  ...over,
});

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("loadHulpPage", () => {
  it.effect("reduces the reads to the view's data", () =>
    Effect.gen(function* () {
      const data = yield* load({
        [ORGANIGRAM_NODES_QUERY]: [],
        [RESPONSIBILITY_PATHS_QUERY]: [],
        [TEAMS_LANDING_QUERY]: [
          landingTeam({}),
          landingTeam({ _id: "team-2", slug: "x", age: "not-an-age" }),
        ],
      });
      expect(data.members).toEqual([]);
      expect(data.responsibilityPaths).toEqual([]);
      expect(data.faqEntries).toEqual([]);
      // The team with no recognisable age is left out of the card.
      expect(data.youthTeamCard.teams.map((t) => t.slug)).toEqual(["u15"]);
      expect(data.youthTeamCard.teams[0]?.hasStaff).toBe(false);
      expect(data.youthTeamCard.calendarYear).toBe(2026);
      expect(data.youthTeamCard.seasonYear).toBe(2026);
    }),
  );

  it.effect("drops only the team card when the team read fails", () =>
    Effect.gen(function* () {
      const data = yield* load({
        [ORGANIGRAM_NODES_QUERY]: [],
        [RESPONSIBILITY_PATHS_QUERY]: [],
      });
      expect(data.youthTeamCard.teams).toEqual([]);
      expect(console.warn).toHaveBeenCalled();
    }),
  );

  it.effect("fails the page when the org structure read fails", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        load({ [RESPONSIBILITY_PATHS_QUERY]: [], [TEAMS_LANDING_QUERY]: [] }),
      );
      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );
});
