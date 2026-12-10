/**
 * The calendar feed's loader over `SanityService.layerTest` and
 * `BffService.layerTest` (#4126, ADR 0003): the team ids a request may select
 * (#3486, #3898), the matches fan-out, and the ICS body. The route's HTTP shape
 * is `route.test.ts`; the feed's own rendering is `lib/utils/ical.test.ts`.
 */
import { describe, expect, it } from "@effect/vitest";
import { Cause, Effect, Exit } from "effect";
import { vi } from "vitest";
import type { Match } from "@kcvv/api-contract";
import { BffService } from "@/lib/effect/bff-service";
import {
  EVENTS_QUERY,
  EVENT_ARTICLES_QUERY,
  findUpcomingEventFeed,
  type EventListItemVM,
} from "@/lib/repositories/event.repository";
import {
  HIDDEN_TEAM_PSD_IDS_QUERY,
  TEAMS_QUERY,
} from "@/lib/repositories/team.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type { TEAMS_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import {
  CALENDAR_EVENTS_PARAM_VALUE,
  normalizeCacheKey,
} from "@/lib/utils/ical";
import {
  calendarCacheControl,
  calendarFailureResponse,
  composeCalendar,
  emptyWhenFailed,
  orNullWhenFailed,
  parseSide,
  planMatchesRead,
  readMatches,
  readSelectableTeamIds,
  readUpcomingEvents,
  selectTeamIds,
  type SelectableTeamIds,
} from "./loader";

const makeMatch = (overrides: Partial<Match> = {}): Match =>
  ({
    id: 12345,
    date: new Date("2026-04-15T14:00:00.000Z"),
    time: "16:00",
    venue: undefined,
    home_team: { id: 1235, name: "KCVV Elewijt", score: undefined },
    away_team: { id: 2, name: "KFC Turnhout", score: undefined },
    status: "scheduled",
    competition: "2e Nationale",
    competitionType: "league",
    ...overrides,
  }) as Match;

const makeEventItem = (
  overrides: Partial<EventListItemVM> = {},
): EventListItemVM => ({
  id: "event-1",
  title: "Mosselfestijn",
  href: "/evenementen/mosselfestijn",
  dateStart: "2026-04-14T22:00:00.000Z",
  dateEnd: null,
  eventType: "Clubevent",
  location: "Sportpark Driesput, Elewijt",
  source: "event",
  ...overrides,
});

const makeTeam = (psdId: number | null): TEAMS_QUERY_RESULT[number] => ({
  _id: `team-${psdId}`,
  name: `Team ${psdId}`,
  displayName: `Team ${psdId}`,
  slug: `team-${psdId}`,
  age: null,
  psdId: psdId === null ? null : String(psdId),
  division: null,
  divisionFull: null,
  teamImageUrl: null,
});

const failing = () =>
  Effect.fail(new SanityReadError({ cause: new Error("Sanity down") }));

/** The shown and hidden `psdId`s the teams reads answer with. */
const teamsLayer = (
  shown: readonly (number | null)[],
  hidden: readonly string[] | (() => ReturnType<typeof failing>) = [],
) =>
  SanityService.layerTest({
    [TEAMS_QUERY]: shown.map(makeTeam),
    [HIDDEN_TEAM_PSD_IDS_QUERY]: hidden as never,
  });

const selectable = (
  shown: readonly (number | null)[],
  hidden: readonly string[] = [],
) => readSelectableTeamIds().pipe(Effect.provide(teamsLayer(shown, hidden)));

/** The ids `readMatches` asks the BFF for, one match per id (its id in the UID). */
const fanOut = (teamIds: readonly number[] | null, shown: number[] = []) =>
  Effect.gen(function* () {
    const asked: number[] = [];
    const matches = yield* readMatches(teamIds).pipe(
      Effect.provide(teamsLayer(shown)),
      Effect.provide(
        BffService.layerTest({
          getMatches: (id: number) => {
            asked.push(id);
            return Effect.succeed([
              makeMatch({
                id: id * 1000,
                home_team: { id, name: `Team ${id}`, score: undefined },
              }),
            ]);
          },
        }),
      ),
    );
    return { asked, matches };
  });

const uid = (teamId: number) => `kcvv-match-${teamId * 1000}@kcvvelewijt.be`;

const known = (
  shown: readonly number[],
  hidden: readonly number[] = [],
): SelectableTeamIds => ({ shown, hidden });

describe("composeCalendar", () => {
  const matches = [makeMatch()];
  const events = [makeEventItem()];

  it("without the events flag, returns exactly today's matches-only feed (a pinned test: an existing subscription is unaffected)", () => {
    const { body, filename } = composeCalendar(matches, [], false, "all");

    expect(body).toContain("kcvv-match-12345@kcvvelewijt.be");
    expect(body).not.toContain("kcvv-event-");
    expect(body).toContain("X-WR-CALNAME:KCVV Elewijt");
    expect(body).not.toContain("Activiteiten");
    expect(filename).toBe("kcvv-wedstrijden.ics");
  });

  it("with the flag, returns the fixtures plus every upcoming club activity", () => {
    const { body, filename } = composeCalendar(matches, events, true, "all");

    expect(body).toContain("kcvv-match-12345@kcvvelewijt.be");
    expect(body).toContain("kcvv-event-event-1@kcvvelewijt.be");
    expect(body).toContain("SUMMARY:Mosselfestijn");
    expect(filename).toBe("kcvv-wedstrijden-en-activiteiten.ics");
  });

  it("composes each body from its own flag: nothing is shared between a matches-only and an events request", () => {
    const matchesOnly = composeCalendar(matches, [], false, "all").body;
    const withEvents = composeCalendar(matches, events, true, "all").body;

    expect(matchesOnly).not.toContain("kcvv-event-");
    expect(withEvents).toContain("kcvv-event-event-1@kcvvelewijt.be");
  });

  it("only `events=1` turns the flag on", () => {
    expect(CALENDAR_EVENTS_PARAM_VALUE).toBe("1");
  });
});

describe("calendarCacheControl", () => {
  it("is publicly cacheable outside preview mode", () => {
    expect(calendarCacheControl(false)).toBe("max-age=900, s-maxage=900");
  });

  it("is private and uncached in preview mode, which reads unpublished changes (#3619)", () => {
    expect(calendarCacheControl(true)).toBe("private, no-store");
  });
});

describe("parseSide", () => {
  it.each([
    ["home", "home"],
    ["away", "away"],
    ["all", "all"],
    ["x", "all"],
    [null, "all"],
  ] as const)("%s is %s", (raw, side) => {
    expect(parseSide(raw)).toBe(side);
  });
});

describe("the event read", () => {
  it.effect(
    "leaves a failed read in the error channel, never a degraded list (so Next keeps the last good entry)",
    () =>
      Effect.gen(function* () {
        const error = yield* findUpcomingEventFeed().pipe(
          Effect.provide(
            SanityService.layerTest({
              [EVENTS_QUERY]: failing,
              [EVENT_ARTICLES_QUERY]: [],
            }),
          ),
          Effect.flip,
        );

        expect(error._tag).toBe("SanityReadError");
      }),
  );

  it("emptyWhenFailed degrades a failed read to the matches-only feed, not a 500", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(
      emptyWhenFailed(() => Promise.reject(new Error("Sanity is down"))),
    ).resolves.toEqual([]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("event-feed lookup failed"),
      expect.anything(),
    );
    warn.mockRestore();
  });

  it("emptyWhenFailed rethrows Next's own control-flow signal instead of reading it as a failed lookup", async () => {
    const redirectSignal = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/x;307;",
    });

    await expect(
      emptyWhenFailed(() => Promise.reject(redirectSignal)),
    ).rejects.toBe(redirectSignal);
  });

  // The route's cached callback runs this: `unstable_cache` keeps its last good
  // entry only when the callback rejects, and a degraded `[]` would be cached.
  it.effect(
    "readUpcomingEvents dies on a failed read, so the cache never stores an empty list",
    () =>
      Effect.gen(function* () {
        const exit = yield* readUpcomingEvents().pipe(
          Effect.provide(
            SanityService.layerTest({
              [EVENTS_QUERY]: failing,
              [EVENT_ARTICLES_QUERY]: [],
            }),
          ),
          Effect.exit,
        );

        expect(Exit.isFailure(exit)).toBe(true);
        expect(Exit.isFailure(exit) && Cause.hasDies(exit.cause)).toBe(true);
      }),
  );

  it.effect("readUpcomingEvents hands a successful read through", () =>
    Effect.gen(function* () {
      const events = yield* readUpcomingEvents().pipe(
        Effect.provide(
          SanityService.layerTest({
            [EVENTS_QUERY]: [],
            [EVENT_ARTICLES_QUERY]: [],
          }),
        ),
      );

      expect(events).toEqual([]);
    }),
  );

  it("emptyWhenFailed hands a successful read through", async () => {
    await expect(
      emptyWhenFailed(() => Promise.resolve([makeEventItem()])),
    ).resolves.toEqual([makeEventItem()]);
  });
});

describe("orNullWhenFailed", () => {
  it("is null, with a warning, when the team read fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(
      orNullWhenFailed(() => Promise.reject(new Error("Sanity down"))),
    ).resolves.toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("team lookup failed"),
      expect.anything(),
    );
    warn.mockRestore();
  });

  it("hands a successful read through", async () => {
    await expect(orNullWhenFailed(() => Promise.resolve(1))).resolves.toBe(1);
  });

  it("rethrows Next's own control-flow signal instead of reading it as a failed lookup", async () => {
    const redirectSignal = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/x;307;",
    });

    await expect(
      orNullWhenFailed(() => Promise.reject(redirectSignal)),
    ).rejects.toBe(redirectSignal);
  });
});

describe("readSelectableTeamIds", () => {
  it.effect(
    "reads the shown ids in Sanity order and the hidden ones apart",
    () =>
      Effect.gen(function* () {
        expect(yield* selectable([1235, 1, 9999], ["23"])).toEqual({
          shown: [1235, 1, 9999],
          hidden: [23],
        });
      }),
  );

  it.effect("drops a team with no psdId", () =>
    Effect.gen(function* () {
      expect((yield* selectable([1, null])).shown).toEqual([1]);
    }),
  );

  it.effect(
    "reads a hidden team's Sanity psdId as strictly as a request id (#3898)",
    () =>
      Effect.gen(function* () {
        expect((yield* selectable([1], ["0x17", " 23 ", "23"])).hidden).toEqual(
          [23],
        );
      }),
  );

  it.effect("fails with the read's own error when the hidden read fails", () =>
    Effect.gen(function* () {
      const error = yield* readSelectableTeamIds().pipe(
        Effect.provide(teamsLayer([1, 1235], failing)),
        Effect.flip,
      );

      expect(error._tag).toBe("SanityReadError");
    }),
  );
});

/**
 * #3486: the matches cache key and the PSD fan-out are built from ONE parsed
 * list: strict ids, deduped, sorted, known-team `psdId`s only, capped. No
 * query-string variation mints a fresh cache entry or an extra PSD call.
 */
describe("planMatchesRead team-id parsing (#3486)", () => {
  const healthy = known([1, 2, 1235]);
  const keyFor = (raw: string | null, k: SelectableTeamIds | null = healthy) =>
    planMatchesRead(raw, "all", k).cacheKey;

  it("gives ?teamIds=1,1,01 and ?teamIds=1 the same cache key", () => {
    expect(keyFor("1,1,01")).toBe(keyFor("1"));
  });

  it("gives ?teamIds=1,x1 and ?teamIds=1,x2 the same cache key", () => {
    expect(keyFor("1,x1")).toBe(keyFor("1,x2"));
  });

  it("orders the key, so ?teamIds=2,1 and ?teamIds=1,2 share it", () => {
    expect(keyFor("2,1")).toBe(keyFor("1,2"));
  });

  it("keys on the selection and side alone: no events dimension, so an events=1 request shares the matches cache entry (#2711 round 2)", () => {
    expect(keyFor("1235")).toBe(normalizeCacheKey([1235], "all"));
    expect(keyFor("1235")).toBe("ical:1235:all");
    expect(planMatchesRead("1235", "home", healthy).cacheKey).toBe(
      "ical:1235:home",
    );
  });

  it("selects an id that is not a known team psdId for nobody", () => {
    expect(planMatchesRead("1,424242,x7", "all", healthy).teamIds).toEqual([1]);
  });

  it("caps at MAX_TEAM_IDS (20) after dedupe", () => {
    const ids = Array.from({ length: 25 }, (_, i) => i + 1);
    // 1 repeated 10 times up front: a cap before dedupe would keep only 11 ids.
    const raw = [...Array(10).fill(1), ...ids].join(",");

    const plan = planMatchesRead(raw, "all", known(ids));

    expect(plan.teamIds).toEqual(ids.slice(0, 20));
    expect(plan.cacheKey).toBe(`ical:${ids.slice(0, 20).join(",")}:all`);
  });

  it("falls back to the all-teams feed when no valid id remains, same as an empty teamIds", () => {
    const junk = planMatchesRead("x1,424242", "all", healthy);

    expect(junk).toEqual(planMatchesRead("", "all", healthy));
    expect(junk).toEqual(planMatchesRead(null, "all", healthy));
    expect(junk).toEqual({ teamIds: [1, 2, 1235], cacheKey: "ical:all:all" });
  });

  it("keeps a selected-team feed under the key a healthy read would use when the team read fails", () => {
    const failed = planMatchesRead("1,1,01", "all", null);

    expect(failed.cacheKey).toBe(keyFor("1,1,01"));
    expect(failed.teamIds).toEqual([1]);
  });

  it("looks up the all-teams entry before reading the teams: with no list, the plan names none and reads nothing", () => {
    expect(planMatchesRead("", "all", null)).toEqual({
      teamIds: null,
      cacheKey: "ical:all:all",
    });
  });

  it.effect("reads the all-teams list on a miss only, and fans out to it", () =>
    Effect.gen(function* () {
      const { asked } = yield* fanOut(null, [1, 2, 1235]);

      expect(asked).toEqual([1, 2, 1235]);
    }),
  );

  it.effect(
    "never calls getMatches for an id that is not a known team psdId",
    () =>
      Effect.gen(function* () {
        const { teamIds } = planMatchesRead("1,424242,x7", "all", healthy);

        expect((yield* fanOut(teamIds)).asked).toEqual([1]);
      }),
  );
});

/**
 * #3898: a hidden team (`showInNavigation: false`) is served only when its PSD
 * id is named in `teamIds`. The all-teams feed never holds it, and a failed
 * team read never adds it to a feed that did not name it.
 */
describe("planMatchesRead hidden teams (#3898)", () => {
  const HIDDEN = 23;
  const withHidden = known([1, 1235], [HIDDEN]);

  it.effect("?teamIds=23 returns only the hidden team's matches", () =>
    Effect.gen(function* () {
      const { teamIds } = planMatchesRead(String(HIDDEN), "all", withHidden);
      const { asked, matches } = yield* fanOut(teamIds);
      const { body } = composeCalendar(matches, [], false, "all");

      expect(asked).toEqual([HIDDEN]);
      expect(body).toContain(uid(HIDDEN));
      expect(body).not.toContain(uid(1235));
    }),
  );

  it.effect("?teamIds=1235,23 returns both teams' matches", () =>
    Effect.gen(function* () {
      const { teamIds } = planMatchesRead(`1235,${HIDDEN}`, "all", withHidden);
      const { asked, matches } = yield* fanOut(teamIds);
      const { body } = composeCalendar(matches, [], false, "all");

      expect(asked).toEqual([HIDDEN, 1235]);
      expect(body).toContain(uid(HIDDEN));
      expect(body).toContain(uid(1235));
    }),
  );

  it.each([
    ["no teamIds", null],
    ["an empty teamIds", ""],
    ["nothing valid left", "x1,424242"],
  ])("%s gives the all-teams feed, without the hidden team", (_label, raw) => {
    expect(planMatchesRead(raw, "all", withHidden)).toEqual({
      teamIds: [1, 1235],
      cacheKey: "ical:all:all",
    });
  });

  it("never selects an id that is no team, next to a named hidden one", () => {
    expect(
      planMatchesRead(`424242,${HIDDEN}`, "all", withHidden).teamIds,
    ).toEqual([HIDDEN]);
  });

  it.effect(
    "reads a hidden team's Sanity psdId as strictly as a request id: a malformed one is never selectable",
    () =>
      Effect.gen(function* () {
        const read = yield* selectable([1, 1235], ["0x17", " 23 "]);

        expect(planMatchesRead(String(HIDDEN), "all", read).teamIds).toEqual([
          1, 1235,
        ]);
      }),
  );

  it("gives ?teamIds=23,23,023 and ?teamIds=23 one cache key", () => {
    const key = planMatchesRead(
      `${HIDDEN},${HIDDEN},0${HIDDEN}`,
      "all",
      withHidden,
    ).cacheKey;

    expect(key).toBe(
      planMatchesRead(String(HIDDEN), "all", withHidden).cacheKey,
    );
    expect(key).toBe(`ical:${HIDDEN}:all`);
  });

  it("counts hidden ids toward MAX_TEAM_IDS (20) like any other", () => {
    const shown = Array.from({ length: 10 }, (_, i) => i + 1);
    const hidden = Array.from({ length: 15 }, (_, i) => i + 11);

    expect(
      selectTeamIds([...shown, ...hidden].join(","), [...shown, ...hidden]),
    ).toEqual([...shown, ...hidden].slice(0, 20));
  });

  describe("when the hidden-team read fails (the plan gets no known list)", () => {
    it("keeps the hidden team out of the all-teams feed", () => {
      expect(planMatchesRead("", "all", null)).toEqual({
        teamIds: null,
        cacheKey: "ical:all:all",
      });
    });

    it.effect(
      "keeps it out of the all-teams fan-out, which reads the shown list only",
      () =>
        Effect.gen(function* () {
          expect((yield* fanOut(null, [1, 1235])).asked).toEqual([1, 1235]);
        }),
    );

    // Strict ids, no known-team filter: the same rule a failed read already
    // applies to a shown team's id (#3486).
    it("still serves a named hidden id, under the key a healthy read uses", () => {
      const plan = planMatchesRead(String(HIDDEN), "all", null);

      expect(plan.cacheKey).toBe(`ical:${HIDDEN}:all`);
      expect(plan.teamIds).toEqual([HIDDEN]);
    });
  });

  it("serves a shown-team subscription as it was: the hidden list never changes its plan", () => {
    expect(planMatchesRead("1235", "all", known([1, 1235], []))).toEqual(
      planMatchesRead("1235", "all", known([1, 1235], [HIDDEN])),
    );
  });
});

describe("calendarFailureResponse", () => {
  it.effect("answers a failed read with a generic 500 and no detail", () =>
    Effect.gen(function* () {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const rejection = yield* Effect.promise(() =>
        Effect.runPromise(
          readUpcomingEvents().pipe(
            Effect.provide(
              SanityService.layerTest({
                [EVENTS_QUERY]: failing,
                [EVENT_ARTICLES_QUERY]: [],
              }),
            ),
          ),
        ).then(
          () => undefined,
          (reason: unknown) => reason,
        ),
      );

      const response = calendarFailureResponse(rejection);

      expect(response.status).toBe(500);
      expect(yield* Effect.promise(() => response.json())).toEqual({
        error: "Internal server error",
      });
      expect(error).toHaveBeenCalledWith(
        "[Calendar API] Error:",
        expect.anything(),
      );
      error.mockRestore();
    }),
  );
});
