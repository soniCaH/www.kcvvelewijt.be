/**
 * The `/kalender` loader over `SanityService.layerTest` and
 * `BffService.layerTest` (#3992, ADR 0003): the real mappers and the real feed
 * builder run; Sanity and the BFF are the edges.
 */
import { afterEach, beforeEach, vi } from "vitest";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
  BffError,
  BffService,
  type BffServiceInterface,
} from "@/lib/effect/bff-service";
import type { Match } from "@/lib/effect/match.schema";
import {
  EVENTS_QUERY,
  EVENT_ARTICLES_QUERY,
} from "@/lib/repositories/event.repository";
import { TEAMS_QUERY } from "@/lib/repositories/team.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type {
  EVENTS_QUERY_RESULT,
  TEAMS_QUERY_RESULT,
} from "@/lib/sanity/sanity.types";
import { loadCalendarPage } from "./loader";

const teamRow = (
  psdId: number | null,
  over: Partial<TEAMS_QUERY_RESULT[number]> = {},
): TEAMS_QUERY_RESULT[number] => ({
  _id: `team-${psdId}`,
  name: `Team ${psdId}`,
  displayName: `Team ${psdId}`,
  slug: `team-${psdId}`,
  age: null,
  psdId: psdId === null ? null : String(psdId),
  division: null,
  divisionFull: null,
  teamImageUrl: null,
  ...over,
});

const eventRow = (): EVENTS_QUERY_RESULT[number] => ({
  id: "event-1",
  title: "Mosselfestijn",
  slug: "mosselfestijn",
  eventType: "Clubevent",
  dateStart: "2026-04-14T22:00:00.000Z",
  dateEnd: null,
  location: "Sportpark Driesput, Elewijt",
  href: "#",
  coverImageUrl: null,
  featuredOnHome: false,
});

const match = (id: number, over: Partial<Match> = {}): Match =>
  ({
    id,
    date: new Date("2026-04-15T14:00:00.000Z"),
    time: "16:00",
    home_team: { id: 1235, name: "KCVV Elewijt" },
    away_team: { id: 2, name: "KFC Turnhout" },
    status: "scheduled",
    competition: "2e Nationale",
    ...over,
  }) as Match;

const load = (
  sanity: {
    teams: TEAMS_QUERY_RESULT;
    events?: EVENTS_QUERY_RESULT;
  },
  bff: Partial<BffServiceInterface> = {},
) =>
  loadCalendarPage().pipe(
    Effect.provide(
      SanityService.layerTest({
        [TEAMS_QUERY]: sanity.teams,
        [EVENTS_QUERY]: sanity.events ?? [],
        [EVENT_ARTICLES_QUERY]: [],
      }),
    ),
    Effect.provide(
      BffService.layerTest({
        getNextMatches: () => Effect.succeed([]),
        ...bff,
      }),
    ),
  );

describe("loadCalendarPage", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect("offers the teams that have a PSD id, by their display name", () =>
    Effect.gen(function* () {
      const data = yield* load(
        {
          teams: [teamRow(1235, { displayName: "A-ploeg" }), teamRow(null)],
        },
        { getMatches: () => Effect.succeed([]) },
      );

      expect(data.teams).toEqual([
        { id: "team-1235", name: "A-ploeg", psdId: 1235, label: "A-ploeg" },
      ]);
    }),
  );

  it.effect(
    "merges every team's matches with the event feed, labelled by team, one entry per match id",
    () =>
      Effect.gen(function* () {
        const data = yield* load(
          {
            teams: [
              teamRow(1235, { displayName: "A-ploeg" }),
              teamRow(2, { displayName: "B-ploeg" }),
            ],
            events: [eventRow()],
          },
          // Both teams play match 12345: it counts once, under the first team.
          {
            getMatches: (teamId) =>
              Effect.succeed(
                teamId === 1235 ? [match(12345)] : [match(12345), match(999)],
              ),
          },
        );

        expect(
          data.feed.map(({ source, id, kalenderType }) => ({
            source,
            id,
            kalenderType,
          })),
        ).toEqual([
          { source: "event", id: "event-1", kalenderType: "Clubevent" },
          { source: "match", id: "match-12345", kalenderType: "Wedstrijden" },
          { source: "match", id: "match-999", kalenderType: "Wedstrijden" },
        ]);
        const first = data.feed.find((item) => item.id === "match-12345");
        expect(first?.source === "match" && first.match.team).toBe("A-ploeg");
      }),
  );

  it.effect("asks the BFF for the season of each team that has a PSD id", () =>
    Effect.gen(function* () {
      const asked: number[] = [];

      yield* load(
        { teams: [teamRow(1235), teamRow(null), teamRow(2)] },
        {
          getMatches: (teamId) => {
            asked.push(teamId);
            return Effect.succeed([]);
          },
        },
      );

      expect(asked).toEqual([1235, 2]);
    }),
  );

  it.effect("keeps the other teams' matches when one team's read fails", () =>
    Effect.gen(function* () {
      const data = yield* load(
        { teams: [teamRow(1235), teamRow(2)] },
        {
          getMatches: (teamId) =>
            teamId === 1235
              ? Effect.fail(new BffError({ reason: "transient" }))
              : Effect.succeed([match(7)]),
        },
      );

      expect(data.feed.map((item) => item.id)).toEqual(["match-7"]);
      expect(console.warn).toHaveBeenCalledWith(
        expect.stringContaining("Team 1235"),
        expect.anything(),
      );
    }),
  );

  it.effect(
    "renders the matches alone when the event feed cannot be read",
    () =>
      Effect.gen(function* () {
        const data = yield* loadCalendarPage().pipe(
          Effect.provide(
            SanityService.layerTest({
              [TEAMS_QUERY]: [teamRow(1235)],
              [EVENTS_QUERY]: () =>
                Effect.fail(new SanityReadError({ cause: new Error("down") })),
              [EVENT_ARTICLES_QUERY]: [],
            }),
          ),
          Effect.provide(
            BffService.layerTest({
              getMatches: () => Effect.succeed([match(7)]),
              getNextMatches: () => Effect.succeed([]),
            }),
          ),
        );

        expect(data.feed.map((item) => item.id)).toEqual(["match-7"]);
      }),
  );

  it.effect(
    "fails when the team list cannot be read: it is the page's subject",
    () =>
      Effect.gen(function* () {
        const failure = yield* loadCalendarPage().pipe(
          Effect.provide(
            SanityService.layerTest({
              [TEAMS_QUERY]: () =>
                Effect.fail(new SanityReadError({ cause: new Error("down") })),
              [EVENTS_QUERY]: [],
              [EVENT_ARTICLES_QUERY]: [],
            }),
          ),
          Effect.provide(
            BffService.layerTest({ getNextMatches: () => Effect.succeed([]) }),
          ),
          Effect.flip,
        );

        expect(failure).toBeInstanceOf(SanityReadError);
      }),
  );

  it.effect("hands over the agenda's matches", () =>
    Effect.gen(function* () {
      const next = match(501);

      const data = yield* load(
        { teams: [] },
        { getNextMatches: () => Effect.succeed([next]) },
      );

      expect(data.upcoming).toEqual([next]);
    }),
  );

  it.effect(
    "marks the agenda unavailable, and keeps the calendar, when its read fails",
    () =>
      Effect.gen(function* () {
        const data = yield* load(
          { teams: [teamRow(1235)] },
          {
            getMatches: () => Effect.succeed([match(7)]),
            getNextMatches: () =>
              Effect.fail(
                new BffError({ reason: "transient", upstreamStatus: 502 }),
              ),
          },
        );

        expect(data.upcoming).toBeNull();
        expect(data.feed.map((item) => item.id)).toEqual(["match-7"]);
      }),
  );

  it.effect(
    "marks the agenda unavailable when its read dies, not only when it fails",
    () =>
      Effect.gen(function* () {
        const data = yield* load(
          { teams: [] },
          { getNextMatches: () => Effect.die(new Error("boom")) },
        );

        expect(data.upcoming).toBeNull();
      }),
  );
});
