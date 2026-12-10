/**
 * The match strip's data (#3995): `buildStripData` is pure, and
 * `loadFirstTeamStrip` runs the real team read over `SanityService.layerTest`
 * and the feed read over `BffService.layerTest`.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { afterEach, beforeEach, vi } from "vitest";
import type { Match } from "@kcvv/api-contract";
import { BffError, BffService } from "@/lib/effect/bff-service";
import { TEAMS_QUERY } from "@/lib/repositories/team.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type { TEAMS_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import {
  buildStripData,
  loadFirstTeamStrip,
  loadFirstTeamStripOrNull,
  pickFirstTeamPsdId,
  RESULT_RECENCY_MS,
} from "../match-data";

const NOW = new Date("2026-08-06T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 60 * 60 * 1000);
const hoursAhead = (h: number) => new Date(NOW.getTime() + h * 60 * 60 * 1000);

const match = (id: number, over: Partial<Match>): Match => ({
  id,
  date: hoursAhead(48),
  home_team: { id: 1235, name: "KCVV Elewijt" },
  away_team: { id: 2, name: "Opponent FC" },
  status: "scheduled",
  competition: "3e Provinciale A",
  competitionType: "league",
  is_home: true,
  ...over,
});

const TEAMS = [
  { psdId: "222", age: "U15", slug: "u15" },
  { psdId: "111", age: null, slug: "eerste-elftallen-a" },
  { psdId: "112", age: null, slug: "eerste-elftallen-b" },
];

const teamRow = (
  over: Partial<TEAMS_QUERY_RESULT[number]>,
): TEAMS_QUERY_RESULT[number] => ({
  _id: "team",
  psdId: null,
  name: "Team",
  displayName: null,
  slug: "team",
  age: null,
  division: null,
  divisionFull: null,
  teamImageUrl: null,
  ...over,
});

const A_ROWS = [
  teamRow({ _id: "u15", psdId: "222", age: "U15", slug: "u15" }),
  teamRow({ _id: "a", psdId: "111", slug: "eerste-elftallen-a" }),
  teamRow({ _id: "b", psdId: "112", slug: "eerste-elftallen-b" }),
];

describe("pickFirstTeamPsdId", () => {
  it("picks the A side, not the B side or a youth team", () => {
    expect(pickFirstTeamPsdId(TEAMS)).toBe(111);
  });

  it("ignores senior teams without a psdId", () => {
    expect(
      pickFirstTeamPsdId([
        { psdId: null, age: null, slug: "eerste-elftallen-a" },
        { psdId: "112", age: null, slug: "eerste-elftallen-b" },
      ]),
    ).toBe(112);
  });

  it("returns null when only youth teams carry a psdId", () => {
    expect(
      pickFirstTeamPsdId([{ psdId: "999", age: "U21", slug: "u21" }]),
    ).toBe(null);
  });
});

describe("buildStripData", () => {
  const build = (matches: Match[]) => buildStripData(matches, NOW);

  it("returns the last result and the next fixture", () => {
    const data = build([
      match(1, { status: "finished", date: hoursAgo(24) }),
      match(2, { status: "scheduled", date: hoursAhead(48) }),
    ]);
    expect(data?.result?.id).toBe(1);
    expect(data?.fixture?.id).toBe(2);
  });

  it("drops a result older than the recency window", () => {
    const staleHours = RESULT_RECENCY_MS / (60 * 60 * 1000) + 1;
    const data = build([
      match(1, { status: "finished", date: hoursAgo(staleHours) }),
      match(2, { status: "scheduled", date: hoursAhead(48) }),
    ]);
    expect(data?.result).toBeNull();
    expect(data?.fixture?.id).toBe(2);
  });

  it("never headlines a pitch reservation as the last result (#2688)", () => {
    const data = build([
      match(1, {
        status: "scheduled",
        date: hoursAgo(24),
        is_placeholder: true,
      }),
      match(2, { status: "scheduled", date: hoursAhead(48) }),
    ]);
    expect(data?.result).toBeNull();
  });

  it("keeps a result exactly on the recency boundary", () => {
    const edgeHours = RESULT_RECENCY_MS / (60 * 60 * 1000);
    const data = build([
      match(1, { status: "finished", date: hoursAgo(edgeHours) }),
    ]);
    expect(data?.result?.id).toBe(1);
  });

  it("keeps last weekend's result across a bye weekend", () => {
    // The one absolute-valued assertion in this file, deliberately: every other
    // window test derives its dates from `RESULT_RECENCY_MS`, so all of them
    // still pass if the constant is narrowed. This one fails, which is the
    // point: the window's whole job is to outlast a gap in the calendar. Ten
    // days back is a fortnight-ago Saturday seen from the next weekend.
    const data = build([
      match(1, { status: "finished", date: hoursAgo(10 * 24) }),
      match(2, { status: "scheduled", date: hoursAhead(48) }),
    ]);
    expect(data?.result?.id).toBe(1);
    expect(data?.fixture?.id).toBe(2);
  });

  it("returns the fixture alone when there is no recent result", () => {
    const data = build([
      match(2, { status: "scheduled", date: hoursAhead(6) }),
    ]);
    expect(data?.result).toBeNull();
    expect(data?.fixture?.id).toBe(2);
  });

  it("returns the result alone when there is no upcoming fixture", () => {
    const data = build([match(1, { status: "finished", date: hoursAgo(2) })]);
    expect(data?.result?.id).toBe(1);
    expect(data?.fixture).toBeNull();
  });

  it("headlines a forfeit settled before its kickoff (#2423)", () => {
    // The strip shares `pickLastResult` with <FirstTeamsBlock>; a forfeit
    // awarded hours ahead of kickoff is inside the recency window by
    // definition, so it must reach the strip rather than fall through it.
    const data = build([
      match(1, {
        status: "forfeited",
        date: hoursAhead(8),
        home_team: { id: 1235, name: "KCVV Elewijt", score: 5 },
        away_team: { id: 2, name: "Opponent FC", score: 0 },
      }),
      match(2, { status: "scheduled", date: hoursAhead(48) }),
    ]);
    expect(data?.result?.id).toBe(1);
    expect(data?.fixture?.id).toBe(2);
  });

  it("returns null when the feed has neither side", () => {
    expect(build([])).toBeNull();
  });
});

describe("loadFirstTeamStrip", () => {
  // The loader reads `new Date()`: pin it, and nothing else.
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const load = (
    rows: TEAMS_QUERY_RESULT | (() => Effect.Effect<never, SanityReadError>),
    getMatches: BffService["Service"]["getMatches"],
  ) =>
    loadFirstTeamStrip().pipe(
      Effect.provide([
        SanityService.layerTest({ [TEAMS_QUERY]: rows }),
        BffService.layerTest({ getMatches }),
      ]),
    );

  it.effect("reads the feed of the A side, and nothing else", () =>
    Effect.gen(function* () {
      const asked: number[] = [];
      const data = yield* load(A_ROWS, (psdId) =>
        Effect.sync(() => {
          asked.push(psdId);
          return [match(2, { status: "scheduled", date: hoursAhead(48) })];
        }),
      );
      expect(asked).toEqual([111]);
      expect(data?.fixture?.id).toBe(2);
    }),
  );

  it.effect(
    "returns null, and reads no feed, when no senior team carries a psdId",
    () =>
      Effect.gen(function* () {
        const asked: number[] = [];
        const data = yield* load(
          [
            teamRow({ psdId: null, slug: "eerste-elftallen-a" }),
            teamRow({ psdId: "999", age: "U21", slug: "u21" }),
          ],
          (psdId) =>
            Effect.sync(() => {
              asked.push(psdId);
              return [];
            }),
        );
        expect(data).toBeNull();
        expect(asked).toEqual([]);
      }),
  );

  it.effect(
    "fails when the teams read fails, and reads no feed: the caller hides the strip",
    () =>
      Effect.gen(function* () {
        const asked: number[] = [];
        const exit = yield* load(
          () =>
            Effect.fail(new SanityReadError({ cause: new Error("HTTP 503") })),
          (psdId) =>
            Effect.sync(() => {
              asked.push(psdId);
              return [];
            }),
        ).pipe(Effect.exit);
        expect(Exit.isFailure(exit)).toBe(true);
        expect(asked).toEqual([]);
      }),
  );

  it.effect("fails when the feed read fails: the caller hides the strip", () =>
    Effect.gen(function* () {
      const exit = yield* load(A_ROWS, () =>
        Effect.fail(new BffError({ reason: "transient" })),
      ).pipe(Effect.exit);
      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );
});

describe("loadFirstTeamStripOrNull", () => {
  const load = (
    getMatches: BffService["Service"]["getMatches"],
    rows:
      | TEAMS_QUERY_RESULT
      | (() => Effect.Effect<never, SanityReadError>) = A_ROWS,
  ) =>
    loadFirstTeamStripOrNull().pipe(
      Effect.provide([
        SanityService.layerTest({ [TEAMS_QUERY]: rows }),
        BffService.layerTest({ getMatches }),
      ]),
    );

  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect("hides the strip, with a warning, when the BFF read fails", () =>
    Effect.gen(function* () {
      const asked: number[] = [];
      const data = yield* load((psdId) =>
        Effect.sync(() => asked.push(psdId)).pipe(
          Effect.andThen(Effect.fail(new BffError({ reason: "transient" }))),
        ),
      );

      expect(data).toBeNull();
      // The BFF was asked: the strip hid because of its failure, not Sanity's.
      expect(asked).toEqual([111]);
      expect(console.warn).toHaveBeenCalledWith(
        expect.stringContaining("[MatchStrip] strip read failed"),
        expect.anything(),
      );
    }),
  );

  it.effect("hides the strip, with a warning, when the teams read fails", () =>
    Effect.gen(function* () {
      const data = yield* load(
        () => Effect.succeed([]),
        () =>
          Effect.fail(new SanityReadError({ cause: new Error("HTTP 503") })),
      );

      expect(data).toBeNull();
      expect(console.warn).toHaveBeenCalledWith(
        expect.stringContaining("[MatchStrip] strip read failed"),
        expect.anything(),
      );
    }),
  );
});
