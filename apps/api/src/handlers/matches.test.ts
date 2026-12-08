import { describe, it, expect, vi } from "vitest";
import { Effect, Layer, Schema as S } from "effect";
import {
  getMatchesByTeamHandler,
  getNextMatchesHandler,
  getMatchesWindowHandler,
  getUpcomingMatchesHandler,
  getMatchDetailHandler,
  getPlayerStatsHandler,
  matchDetailTtl,
  teamMatchesTtl,
  needsInlineRefresh,
  nextMatchesTtl,
  matchesWindowTtl,
  IN_PLAY_MS,
  CACHE_VERSION,
} from "./matches";
import { HARD_TTL_DEFAULT, TTL } from "../cache/kv-cache";
import {
  PsdService,
  markPartial,
  type PsdServiceInterface,
} from "../psd/service";
import type { BffError } from "../psd/errors";
import { UpstreamUnavailableError, ResourceNotFoundError } from "../psd/errors";
import { KvCacheService, type KvCacheInterface } from "../cache/kv-cache";
import { noopDurableKv } from "../test-helpers/kv-cache-mock";
import { WorkerEnvTag } from "../env";
import { testEnvLayer } from "../test-helpers/env-layer";
import { decodeCachedPartial } from "../test-helpers/cached-partial";
import { wireDate } from "../test-helpers/wire-date";
import { PsdGateService } from "../psd/gate";
import {
  MatchesArray,
  MatchDetail,
  PlayerSeasonStats,
  type Match as MatchType,
  type MatchDetail as MatchDetailType,
} from "@kcvv/api-contract";

const baseMatch: MatchType = {
  id: 1,
  date: new Date("2025-01-15T15:00:00.000Z"),
  time: "15:00",
  home_team: { id: 123, name: "KCVV Elewijt", score: 3 },
  away_team: { id: 456, name: "Opponent FC", score: 1 },
  status: "finished",
  competition: "LEAGUE",
};

const baseDetail: MatchDetailType = {
  id: 99,
  date: new Date("2025-01-15T15:00:00.000Z"),
  time: "15:00",
  home_team: { id: 123, name: "KCVV Elewijt", score: 2 },
  away_team: { id: 456, name: "Opponent FC", score: 0 },
  status: "finished",
  competition: "3de Nationale",
  hasReport: true,
};

const makeServiceMock = (
  overrides: Partial<PsdServiceInterface> = {},
): PsdServiceInterface => {
  return {
    getTeamMatches: (_teamId) => Effect.succeed([baseMatch]),
    getNextMatches: () => Effect.succeed([baseMatch]),
    getMatchesWindow: () => Effect.succeed([baseMatch]),
    getUpcomingMatches: () => Effect.succeed([baseMatch]),
    getMatchDetail: (_matchId) => Effect.succeed(baseDetail),
    getRanking: () => Effect.die("not needed"),
    getOpponentHistory: () => Effect.die("not needed"),
    getCurrentSeasonId: () => Effect.succeed(123),
    getPlayerStats: (_memberId) =>
      Effect.succeed({
        memberId: 42,
        teams: [
          {
            team: "KCVV Elewijt A",
            gamesPlayed: 10,
            gamesWon: 7,
            gamesEqual: 2,
            gamesLost: 1,
            goals: 5,
            assists: 3,
            yellowCards: 1,
            redCards: 0,
            minutes: 850,
          },
        ],
      }),
    ...overrides,
  };
};

const makeCacheMock = (): KvCacheInterface => {
  return {
    get: () => Effect.succeed(null),
    set: () => Effect.succeed(undefined),
    delete: () => Effect.succeed(undefined),
    durable: noopDurableKv,
  };
};

const provide = <A>(
  effect: Effect.Effect<
    A,
    BffError,
    PsdService | KvCacheService | WorkerEnvTag | PsdGateService
  >,
  overrides: Partial<PsdServiceInterface> = {},
) => {
  return effect.pipe(
    Effect.provide(Layer.succeed(PsdService, makeServiceMock(overrides))),
    Effect.provide(Layer.succeed(KvCacheService, makeCacheMock())),
    Effect.provide(PsdGateService.layerMemory()),
    Effect.provide(testEnvLayer),
  );
};

describe("getMatchesByTeamHandler", () => {
  it("returns matches from PsdService", async () => {
    const result = await Effect.runPromise(provide(getMatchesByTeamHandler(1)));
    expect(result[0]?.id).toBe(1);
    expect(result[0]?.status).toBe("finished");
    expect(result[0]?.home_team.name).toBe("KCVV Elewijt");
    expect(() => S.decodeUnknownSync(MatchesArray)(result)).not.toThrow();
  });

  it("propagates UpstreamUnavailableError from service", async () => {
    const result = await Effect.runPromise(
      Effect.result(
        provide(getMatchesByTeamHandler(1), {
          getTeamMatches: () =>
            Effect.fail(
              new UpstreamUnavailableError({
                message: "PSD returned 503",
                status: 503,
              }),
            ),
        }),
      ),
    );
    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("UpstreamUnavailable");
    }
  });
});

describe("getNextMatchesHandler", () => {
  const HOUR = 60 * 60 * 1000;
  const at = (offsetMs: number, id: number): MatchType => ({
    ...baseMatch,
    id,
    date: wireDate(Date.now() + offsetMs),
  });
  const past = () => at(-HOUR, 10);
  const future = () => at(HOUR, 11);

  /** KV mock backed by a map, so a test can seed `matches:next` fresh or stale. */
  const provideSeeded = (
    seed: { matches: MatchType[]; ageMs: number } | null,
    fetched: MatchType[],
  ) => {
    const store = new Map<string, string>();
    if (seed) {
      store.set(
        `matches:next:${CACHE_VERSION}`,
        JSON.stringify({
          value: seed.matches,
          fetchedAt: Date.now() - seed.ageMs,
        }),
      );
    }
    const cache: KvCacheInterface = {
      ...makeCacheMock(),
      get: (k) => Effect.succeed(store.get(k) ?? null),
      set: (k, v) => Effect.sync(() => void store.set(k, v)),
    };
    return getNextMatchesHandler().pipe(
      Effect.provide(
        Layer.succeed(
          PsdService,
          makeServiceMock({ getNextMatches: () => Effect.succeed(fetched) }),
        ),
      ),
      Effect.provide(Layer.succeed(KvCacheService, cache)),
      Effect.provide(PsdGateService.layerMemory()),
      Effect.provide(testEnvLayer),
    );
  };

  it("returns next matches from PsdService (team 23 filter is internal to service)", async () => {
    const result = await Effect.runPromise(
      provide(getNextMatchesHandler(), {
        getNextMatches: () => Effect.succeed([future()]),
      }),
    );
    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe(11);
    expect(() => S.decodeUnknownSync(MatchesArray)(result)).not.toThrow();
  });

  // #3467: serve-time filter — a "next" list never shows a kicked-off match.
  it.each([
    ["just fetched", null],
    ["fresh", { ageMs: 0 }],
    ["stale", { ageMs: 2 * HOUR }],
  ])("never serves a match whose kickoff has passed: %s", async (_l, seed) => {
    const result = await Effect.runPromise(
      provideSeeded(seed ? { matches: [past(), future()], ...seed } : null, [
        past(),
        future(),
      ]),
    );
    expect(result.map((m) => m.id)).toEqual([11]);
  });

  it("serve-time filter keeps a summer 15:00 match until 15:00 Brussels (13:00Z)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const m = {
        ...baseMatch,
        id: 12,
        date: new Date("2026-07-19T15:00:00Z"),
      };
      const serve = () =>
        Effect.runPromise(provideSeeded(null, [m])).then((r) =>
          r.map((x) => x.id),
        );
      vi.setSystemTime(new Date("2026-07-19T12:59:00Z"));
      expect(await serve()).toEqual([12]);
      vi.setSystemTime(new Date("2026-07-19T13:01:00Z"));
      expect(await serve()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("propagates UpstreamUnavailableError from service", async () => {
    const result = await Effect.runPromise(
      Effect.result(
        provide(getNextMatchesHandler(), {
          getNextMatches: () =>
            Effect.fail(
              new UpstreamUnavailableError({
                message: "All teams failed",
                status: 503,
              }),
            ),
        }),
      ),
    );
    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("UpstreamUnavailable");
    }
  });
});

describe("getMatchesWindowHandler", () => {
  it("returns windowed matches from PsdService", async () => {
    const today = { ...baseMatch, date: wireDate(Date.now() + 60 * 60 * 1000) };
    const result = await Effect.runPromise(
      provide(getMatchesWindowHandler(), {
        getMatchesWindow: () => Effect.succeed([today]),
      }),
    );
    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe(1);
    expect(() => S.decodeUnknownSync(MatchesArray)(result)).not.toThrow();
  });

  // Wiring: the handler hands `matchesWindowTtl` to the cache, so a seeded
  // entry's age decides between a fresh read and a fan-out.
  describe("refresh ladder wiring", () => {
    const HOUR = 60 * 60 * 1000;
    const at = (offsetMs: number, id: number): MatchType => ({
      ...baseMatch,
      id,
      status: "scheduled",
      date: wireDate(Date.now() + offsetMs),
    });

    const run = (matches: MatchType[], ageMs: number) => {
      const store = new Map<string, string>([
        [
          `matches:window:${CACHE_VERSION}`,
          JSON.stringify({
            value: matches,
            fetchedAt: Date.now() - ageMs,
          }),
        ],
      ]);
      const cache: KvCacheInterface = {
        ...makeCacheMock(),
        get: (k) => Effect.succeed(store.get(k) ?? null),
        set: (k, v) => Effect.sync(() => void store.set(k, v)),
      };
      const fanout = vi.fn(() => Effect.succeed([baseMatch]));
      return Effect.runPromise(
        getMatchesWindowHandler().pipe(
          Effect.provide(
            Layer.succeed(
              PsdService,
              makeServiceMock({ getMatchesWindow: fanout }),
            ),
          ),
          Effect.provide(Layer.succeed(KvCacheService, cache)),
          Effect.provide(PsdGateService.layerMemory()),
          Effect.provide(testEnvLayer),
        ),
      ).then((result) => ({ result, fanout }));
    };

    it("kickoff 30 h away, entry 5 h old: fresh, no fan-out", async () => {
      const seeded = [at(30 * HOUR, 21)];
      const { result, fanout } = await run(seeded, 5 * HOUR);
      expect(result.map((m) => m.id)).toEqual([21]);
      expect(fanout).not.toHaveBeenCalled();
    });

    // The window's lower bound is fixed at fetch time and the 12 h tier lets a
    // list outlive its day, so yesterday's matches are dropped on every serve.
    it.each([
      ["fresh", 0],
      ["stale", 13 * HOUR],
    ])(
      "never serves a match from before today (Brussels): %s",
      async (_l, ageMs) => {
        const yesterday = at(-30 * HOUR, 23);
        const upcoming = at(30 * HOUR, 24);
        const { result } = await run([yesterday, upcoming], ageMs);
        expect(result.map((m) => m.id)).toEqual([24]);
      },
    );

    it("kickoff 10 h away, entry 5 h old: stale, triggers the fan-out", async () => {
      const { result, fanout } = await run([at(10 * HOUR, 22)], 5 * HOUR);
      expect(result.map((m) => m.id)).toEqual([22]);
      expect(fanout).toHaveBeenCalledTimes(1);
    });
  });

  it("propagates UpstreamUnavailableError from service", async () => {
    const result = await Effect.runPromise(
      Effect.result(
        provide(getMatchesWindowHandler(), {
          getMatchesWindow: () =>
            Effect.fail(
              new UpstreamUnavailableError({
                message: "All teams failed",
                status: 503,
              }),
            ),
        }),
      ),
    );
    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("UpstreamUnavailable");
    }
  });
});

describe("partial fan-outs are stored flagged (#3489)", () => {
  const storedFor = async (
    handler: () => Effect.Effect<
      unknown,
      BffError,
      PsdService | KvCacheService | WorkerEnvTag | PsdGateService
    >,
    service: Partial<PsdServiceInterface>,
    keyPrefix = "matches:window",
  ) => {
    const store = new Map<string, string>();
    const cache: KvCacheInterface = {
      ...makeCacheMock(),
      set: (k, v) => Effect.sync(() => void store.set(k, v)),
    };
    await Effect.runPromise(
      handler().pipe(
        Effect.provide(Layer.succeed(PsdService, makeServiceMock(service))),
        Effect.provide(Layer.succeed(KvCacheService, cache)),
        Effect.provide(PsdGateService.layerMemory()),
        Effect.provide(testEnvLayer),
      ),
    );
    const raw = store.get(`${keyPrefix}:${CACHE_VERSION}`);
    return raw ? decodeCachedPartial(raw) : undefined;
  };

  it("matches:window with a failed team is flagged partial", async () => {
    const stored = await storedFor(getMatchesWindowHandler, {
      getMatchesWindow: () => Effect.succeed(markPartial([baseMatch], true)),
    });
    expect(stored?.partial).toBe(true);
  });

  // The tag lives on the array's identity (`markPartial`), so a transform that
  // copies the array before `getOrFetch` reads it would silently drop the flag.
  it("matches:next with a failed team is flagged partial", async () => {
    const stored = await storedFor(
      getNextMatchesHandler,
      {
        getNextMatches: () => Effect.succeed(markPartial([baseMatch], true)),
      },
      "matches:next",
    );
    expect(stored?.partial).toBe(true);
  });

  it("a complete matches:window keeps no partial flag", async () => {
    const stored = await storedFor(getMatchesWindowHandler, {
      getMatchesWindow: () => Effect.succeed([baseMatch]),
    });
    expect(stored).toBeDefined();
    expect(stored).not.toHaveProperty("partial");
  });
});

describe("getMatchDetailHandler", () => {
  it("returns MatchDetail with hasReport", async () => {
    const result = await Effect.runPromise(provide(getMatchDetailHandler(99)));
    expect(result.id).toBe(99);
    expect(result.hasReport).toBe(true);
    expect(() => S.decodeUnknownSync(MatchDetail)(result)).not.toThrow();
  });

  it("stores match detail with hardTtl (7 days)", async () => {
    const setCalls: Array<[string, string, number]> = [];
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);

    await Effect.runPromise(
      getMatchDetailHandler(99).pipe(
        Effect.provide(
          Layer.succeed(PsdService, {
            ...makeServiceMock(),
            getMatchDetail: () =>
              Effect.succeed({ ...baseDetail, date: threeDaysAgo }),
          }),
        ),
        Effect.provide(
          Layer.succeed(KvCacheService, {
            get: () => Effect.succeed(null),
            delete: () => Effect.succeed(undefined),
            set: vi.fn((key, value, ttl) => {
              setCalls.push([key, value, ttl]);
              return Effect.succeed(undefined);
            }),
            durable: noopDurableKv,
          }),
        ),
        Effect.provide(PsdGateService.layerMemory()),
        Effect.provide(testEnvLayer),
        Effect.orDie,
      ),
    );

    const detailCall = setCalls.find(([key]) =>
      key.startsWith("match:detail:"),
    );
    expect(detailCall?.[2]).toBe(HARD_TTL_DEFAULT);
  });

  it("propagates UpstreamUnavailableError from service", async () => {
    const result = await Effect.runPromise(
      Effect.result(
        provide(getMatchDetailHandler(99), {
          getMatchDetail: () =>
            Effect.fail(
              new UpstreamUnavailableError({
                message: "PSD returned 503",
                status: 503,
              }),
            ),
        }),
      ),
    );
    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("UpstreamUnavailable");
    }
  });

  it("propagates ResourceNotFoundError for unknown match", async () => {
    const result = await Effect.runPromise(
      Effect.result(
        provide(getMatchDetailHandler(999), {
          getMatchDetail: () =>
            Effect.fail(
              new ResourceNotFoundError({
                message: "Match not found",
                resourceType: "match",
                resourceId: 999,
              }),
            ),
        }),
      ),
    );
    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("ResourceNotFound");
    }
  });
});

describe("matchDetailTtl", () => {
  const now = new Date("2025-06-01T12:00:00.000Z").getTime();
  const at = (offsetMs: number) => wireDate(now + offsetMs);
  const H = 60 * 60 * 1000;

  // A match WITH report data exercises the pure proximity ladder — the
  // report-pending override never fires, so these assert the base tiers.
  const settled = { hasReportData: true, hasReport: true };
  // Preview-shaped: past kickoff, no report data. `hasReport` distinguishes
  // "PSD says a report exists upstream" from "genuinely reportless".
  const previewFlagged = { hasReportData: false, hasReport: true };
  const previewReportless = { hasReportData: false, hasReport: false };

  it("settled ≥48h ago → 7 days (immutable)", () => {
    expect(matchDetailTtl(at(-3 * 24 * H), "finished", settled, now)).toBe(
      TTL.MATCH_DETAIL_PAST,
    );
    expect(matchDetailTtl(at(-3 * 24 * H), "forfeited", settled, now)).toBe(
      TTL.MATCH_DETAIL_PAST,
    );
  });

  it("within 3h of kickoff → live (900s), even when just finished", () => {
    expect(matchDetailTtl(at(0), "in_progress", settled, now)).toBe(
      TTL.MATCH_DETAIL_LIVE,
    );
    expect(matchDetailTtl(at(-2 * H), "finished", settled, now)).toBe(
      TTL.MATCH_DETAIL_LIVE,
    );
  });

  it("in play (kickoff to kickoff + 2h) → 2h15, never the 15 min live tier (#3669)", () => {
    const ttl = IN_PLAY_MS / 1000 + TTL.MATCH_DETAIL_LIVE;
    expect(ttl).toBeGreaterThanOrEqual(TTL.MATCH_DETAIL_LIVE);
    expect(matchDetailTtl(at(-1), "scheduled", settled, now)).toBe(ttl);
    expect(
      matchDetailTtl(at(-1 * H), "scheduled", previewReportless, now),
    ).toBe(ttl);
    expect(
      matchDetailTtl(at(-2 * H + 1), "scheduled", previewFlagged, now),
    ).toBe(ttl);
    // From kickoff + 2 h the report-pending override takes over, as before.
    expect(
      matchDetailTtl(at(-2 * H), "scheduled", previewReportless, now),
    ).toBe(TTL.MATCH_DETAIL_MATCHDAY);
  });

  it("keeps an entry fetched up to 15 min before kickoff fresh until kickoff + 2h (#3669)", () => {
    // Fetched at kickoff − 15 min (the latest a 15 min pre-kickoff entry can
    // still be fresh at kickoff), read at kickoff + 1h59: the in-play TTL must
    // still cover it.
    const fetchedAt = now - 15 * 60_000;
    const readAt = now + 1 * H + 59 * 60_000;
    const ttl = matchDetailTtl(at(0), "scheduled", previewReportless, readAt);
    expect(fetchedAt + ttl * 1000).toBeGreaterThanOrEqual(readAt);
  });

  it("3h–24h from kickoff → matchday (900s)", () => {
    expect(matchDetailTtl(at(10 * H), "scheduled", settled, now)).toBe(
      TTL.MATCH_DETAIL_MATCHDAY,
    );
  });

  it("1d–7d from kickoff → this week (3600s)", () => {
    expect(matchDetailTtl(at(3 * 24 * H), "scheduled", settled, now)).toBe(
      TTL.MATCH_DETAIL_WEEK,
    );
  });

  it("beyond 7d (past or future) → distant (24h)", () => {
    expect(matchDetailTtl(at(10 * 24 * H), "scheduled", settled, now)).toBe(
      TTL.MATCH_DETAIL_DEFAULT,
    );
    expect(matchDetailTtl(at(-10 * 24 * H), "scheduled", settled, now)).toBe(
      TTL.MATCH_DETAIL_DEFAULT,
    );
  });

  // Exact tier cutoffs — guard the < vs >= comparisons against off-by-one.
  it("48h-finished cutoff (>= is PAST)", () => {
    expect(matchDetailTtl(at(-48 * H), "finished", settled, now)).toBe(
      TTL.MATCH_DETAIL_PAST, // exactly 48h ago → immutable
    );
    expect(matchDetailTtl(at(-48 * H - 1), "finished", settled, now)).toBe(
      TTL.MATCH_DETAIL_PAST, // just over 48h → immutable
    );
    expect(matchDetailTtl(at(-48 * H + 1), "finished", settled, now)).toBe(
      TTL.MATCH_DETAIL_WEEK, // just under 48h → not yet immutable, ~48h distance
    );
  });

  it("3h cutoff (< is LIVE)", () => {
    expect(matchDetailTtl(at(3 * H - 1), "scheduled", settled, now)).toBe(
      TTL.MATCH_DETAIL_LIVE,
    );
    expect(matchDetailTtl(at(3 * H), "scheduled", settled, now)).toBe(
      TTL.MATCH_DETAIL_MATCHDAY,
    );
  });

  it("24h cutoff (< is MATCHDAY)", () => {
    expect(matchDetailTtl(at(24 * H - 1), "scheduled", settled, now)).toBe(
      TTL.MATCH_DETAIL_MATCHDAY,
    );
    expect(matchDetailTtl(at(24 * H), "scheduled", settled, now)).toBe(
      TTL.MATCH_DETAIL_WEEK,
    );
  });

  it("7d cutoff (< is WEEK)", () => {
    expect(matchDetailTtl(at(7 * 24 * H - 1), "scheduled", settled, now)).toBe(
      TTL.MATCH_DETAIL_WEEK,
    );
    expect(matchDetailTtl(at(7 * 24 * H), "scheduled", settled, now)).toBe(
      TTL.MATCH_DETAIL_DEFAULT,
    );
  });

  it("defaults to the proximity ladder when report state is omitted", () => {
    expect(matchDetailTtl(at(-3 * 24 * H), "finished", undefined, now)).toBe(
      TTL.MATCH_DETAIL_PAST,
    );
  });

  // Report-pending override — a past match still missing its report must not be
  // pinned behind a long TTL (the "finished match shows preview" bug, #2303).
  describe("report-pending override", () => {
    it("caps a just-finished match with no report at matchday cadence", () => {
      // 30h ago, backfilled to finished but /info still preview-shaped: without
      // the override this would be WEEK (3600s); the grace window shortens it.
      expect(
        matchDetailTtl(at(-30 * H), "finished", previewReportless, now),
      ).toBe(TTL.MATCH_DETAIL_MATCHDAY);
    });

    it("keeps re-checking a settled-looking match while PSD flags a report exists", () => {
      // ≥48h ago (would be PAST=7d) but hasReport=true and no report data yet →
      // our snapshot missed it; keep polling on a matchday cadence.
      expect(
        matchDetailTtl(at(-5 * 24 * H), "finished", previewFlagged, now),
      ).toBe(TTL.MATCH_DETAIL_MATCHDAY);
    });

    it("does not over-shorten a live match already under matchday (keeps 900s)", () => {
      // 2h after kickoff, no report yet → still LIVE (min(900s, 900s) = 900s).
      expect(
        matchDetailTtl(at(-2 * H), "finished", previewReportless, now),
      ).toBe(TTL.MATCH_DETAIL_LIVE);
    });

    it("backs off for a reportless match beyond 48h with no report flag", () => {
      // 5 days ago, no report, hasReport=false → genuinely reportless, cache
      // long (PAST=7d) rather than polling forever.
      expect(
        matchDetailTtl(at(-5 * 24 * H), "finished", previewReportless, now),
      ).toBe(TTL.MATCH_DETAIL_PAST);
    });

    it("does not fire for a future match without report data", () => {
      expect(
        matchDetailTtl(at(10 * H), "scheduled", previewReportless, now),
      ).toBe(TTL.MATCH_DETAIL_MATCHDAY);
    });
  });
});

describe("teamMatchesTtl", () => {
  const now = new Date("2025-06-01T12:00:00.000Z").getTime();
  const at = (offsetMs: number) => wireDate(now + offsetMs);
  const H = 60 * 60 * 1000;

  const match = (date: Date, status: MatchType["status"]): MatchType => ({
    ...baseMatch,
    date,
    status,
  });

  it("caps at matchday cadence while a played match is still 'scheduled' (result pending)", () => {
    // The "yesterday's match has no score" bug: list snapshot taken pre-match,
    // read the morning after — must refresh instead of serving the 24h entry.
    const list = [
      match(at(-16 * H), "scheduled"),
      match(at(4 * 24 * H), "scheduled"),
    ];
    expect(teamMatchesTtl(list, now)).toBe(TTL.MATCH_DETAIL_MATCHDAY);
  });

  it("keeps the daily TTL when every past match is settled", () => {
    const list = [
      match(at(-16 * H), "finished"),
      match(at(-5 * 24 * H), "forfeited"),
      match(at(4 * 24 * H), "scheduled"), // future fixture — not pending
    ];
    expect(teamMatchesTtl(list, now)).toBe(TTL.MATCHES_TEAM);
  });

  it("stops fast-polling after the 48h grace window", () => {
    // A fixture that never settles (silently dropped) must not churn forever.
    expect(teamMatchesTtl([match(at(-48 * H), "scheduled")], now)).toBe(
      TTL.MATCHES_TEAM,
    );
    expect(teamMatchesTtl([match(at(-48 * H + 1), "scheduled")], now)).toBe(
      TTL.MATCH_DETAIL_MATCHDAY,
    );
  });

  it("starts fast-polling at kickoff + 2h, not while the match is in play (#3669)", () => {
    expect(teamMatchesTtl([match(at(0), "scheduled")], now)).toBe(
      TTL.MATCHES_TEAM,
    );
    expect(teamMatchesTtl([match(at(-1), "scheduled")], now)).toBe(
      TTL.MATCHES_TEAM,
    );
    expect(teamMatchesTtl([match(at(-2 * H + 1), "scheduled")], now)).toBe(
      TTL.MATCHES_TEAM,
    );
    expect(teamMatchesTtl([match(at(-2 * H), "scheduled")], now)).toBe(
      TTL.MATCH_DETAIL_MATCHDAY,
    );
  });

  it("does not fast-poll for past matches whose status already changed", () => {
    const list = [
      match(at(-16 * H), "postponed"),
      match(at(-20 * H), "cancelled"),
      match(at(-30 * H), "stopped"),
    ];
    expect(teamMatchesTtl(list, now)).toBe(TTL.MATCHES_TEAM);
  });

  it("returns the daily TTL for an empty list", () => {
    expect(teamMatchesTtl([], now)).toBe(TTL.MATCHES_TEAM);
  });
});

describe("nextMatchesTtl", () => {
  const now = new Date("2025-06-01T12:00:00.000Z").getTime();
  const at = (offsetMs: number) => wireDate(now + offsetMs);
  const H = 60 * 60 * 1000;

  const match = (date: Date): MatchType => ({ ...baseMatch, date });

  it("caps at matchday cadence once a listed fixture has kicked off", () => {
    // "Next" is computed at fetch time — a 19:00 snapshot still lists the
    // 20:00 match at 22:00. Must recompute instead of serving 4h stale.
    const list = [match(at(-2 * H)), match(at(3 * 24 * H))];
    expect(nextMatchesTtl(list, now)).toBe(TTL.MATCH_DETAIL_MATCHDAY);
  });

  it("keeps the 4h TTL while every listed kickoff is in the future", () => {
    const list = [match(at(4 * H)), match(at(3 * 24 * H))];
    expect(nextMatchesTtl(list, now)).toBe(TTL.NEXT_MATCHES);
  });

  it("returns the 4h TTL for an empty list", () => {
    expect(nextMatchesTtl([], now)).toBe(TTL.NEXT_MATCHES);
  });

  it("ignores an unparseable kickoff when finding the nearest", () => {
    const list = [match(new Date(Number.NaN)), match(at(2 * H))];
    expect(nextMatchesTtl(list, now)).toBe(TTL.NEXT_MATCHES);
  });

  it("treats a list of only unparseable kickoffs like an empty list", () => {
    expect(nextMatchesTtl([match(new Date(Number.NaN))], now)).toBe(
      TTL.NEXT_MATCHES,
    );
  });

  it("flips from 4h to 12h at 24h before the nearest kickoff", () => {
    const at2359 = [match(at(23 * H + 59 * 60_000)), match(at(5 * 24 * H))];
    const at2401 = [match(at(24 * H + 60_000)), match(at(5 * 24 * H))];
    expect(nextMatchesTtl(at2359, now)).toBe(TTL.NEXT_MATCHES);
    expect(nextMatchesTtl(at2401, now)).toBe(TTL.NEXT_MATCHES_QUIET);
  });

  it("measures the nearest kickoff, whatever the list order", () => {
    const list = [match(at(5 * 24 * H)), match(at(2 * H))];
    expect(nextMatchesTtl(list, now)).toBe(TTL.NEXT_MATCHES);
  });

  it("pins active tier <= quiet tier <= per-team list TTL", () => {
    expect(TTL.MATCH_DETAIL_MATCHDAY).toBeLessThanOrEqual(TTL.NEXT_MATCHES);
    expect(TTL.NEXT_MATCHES).toBeLessThanOrEqual(TTL.NEXT_MATCHES_QUIET);
    expect(TTL.NEXT_MATCHES_QUIET).toBeLessThanOrEqual(TTL.MATCHES_TEAM);
  });

  // Wire dates are Brussels wall-clock-as-UTC. On a DST night the wall-clock
  // gap to a 15:00 kickoff differs from the real gap by an hour, so a naive
  // subtraction would flip the tier at the wrong instant.
  it.each([
    [
      "spring-forward 29 March 2026",
      "2026-03-29T15:00:00.000Z",
      "2026-03-29T13:00:00.000Z",
    ],
    [
      "fall-back 25 October 2026",
      "2026-10-25T15:00:00.000Z",
      "2026-10-25T14:00:00.000Z",
    ],
  ])("flips at the real 24h mark on %s", (_l, wire, kickoffZ) => {
    const m = match(new Date(wire));
    const k = Date.parse(kickoffZ);
    expect(nextMatchesTtl([m], k - 24 * H + 60_000)).toBe(TTL.NEXT_MATCHES);
    expect(nextMatchesTtl([m], k - 24 * H - 60_000)).toBe(
      TTL.NEXT_MATCHES_QUIET,
    );
  });
});

describe("matchesWindowTtl", () => {
  const now = new Date("2025-06-01T12:00:00.000Z").getTime();
  const at = (offsetMs: number) => wireDate(now + offsetMs);
  const H = 60 * 60 * 1000;

  const match = (
    date: Date,
    status: MatchType["status"] = "scheduled",
  ): MatchType => ({ ...baseMatch, date, status });

  it("caps at matchday cadence while a played match is still 'scheduled' (result pending)", () => {
    const list = [
      match(at(-3 * H)),
      match(at(-20 * H), "finished"),
      match(at(5 * 24 * H)),
    ];
    expect(matchesWindowTtl(list, now)).toBe(TTL.MATCH_DETAIL_MATCHDAY);
  });

  it("starts the pending cap at kickoff + 2h (not in play, #3669) and ends it at the 48h edge", () => {
    expect(matchesWindowTtl([match(at(0))], now)).toBe(TTL.NEXT_MATCHES);
    expect(matchesWindowTtl([match(at(-1))], now)).toBe(TTL.NEXT_MATCHES);
    expect(matchesWindowTtl([match(at(-2 * H + 1))], now)).toBe(
      TTL.NEXT_MATCHES,
    );
    expect(matchesWindowTtl([match(at(-2 * H))], now)).toBe(
      TTL.MATCH_DETAIL_MATCHDAY,
    );
    expect(matchesWindowTtl([match(at(-48 * H + 1))], now)).toBe(
      TTL.MATCH_DETAIL_MATCHDAY,
    );
    expect(matchesWindowTtl([match(at(-48 * H))], now)).toBe(TTL.NEXT_MATCHES);
  });

  it("does not treat a finished past match as pending: the proximity tiers apply", () => {
    const soon = [match(at(-3 * H), "finished"), match(at(2 * H))];
    const far = [match(at(-3 * H), "finished"), match(at(30 * H))];
    expect(matchesWindowTtl(soon, now)).toBe(TTL.NEXT_MATCHES);
    expect(matchesWindowTtl(far, now)).toBe(TTL.NEXT_MATCHES_QUIET);
  });

  it("falls to the 4h tier for a list of only finished matches", () => {
    const list = [
      match(at(-3 * H), "finished"),
      match(at(-30 * H), "forfeited"),
      match(at(-3 * 24 * H), "postponed"),
    ];
    expect(matchesWindowTtl(list, now)).toBe(TTL.NEXT_MATCHES);
  });

  it("returns the 4h tier for an empty list", () => {
    expect(matchesWindowTtl([], now)).toBe(TTL.NEXT_MATCHES);
  });

  it("ignores an unparseable kickoff", () => {
    const list = [match(new Date(Number.NaN)), match(at(2 * H))];
    expect(matchesWindowTtl(list, now)).toBe(TTL.NEXT_MATCHES);
  });

  it("ignores past kickoffs when finding the nearest future one", () => {
    // The nearest kickoff overall is the finished one 1 h ago; the nearest
    // FUTURE one is 30 h away, so the quiet tier applies.
    const list = [match(at(-H), "finished"), match(at(30 * H))];
    expect(matchesWindowTtl(list, now)).toBe(TTL.NEXT_MATCHES_QUIET);
  });

  it("flips from 4h to 12h at 24h before the nearest future kickoff", () => {
    const at2359 = [match(at(23 * H + 59 * 60_000))];
    const at2401 = [match(at(24 * H + 60_000))];
    expect(matchesWindowTtl(at2359, now)).toBe(TTL.NEXT_MATCHES);
    expect(matchesWindowTtl(at2401, now)).toBe(TTL.NEXT_MATCHES_QUIET);
  });

  // Wire dates are Brussels wall-clock-as-UTC: on a DST night the wall-clock
  // gap differs from the real gap by an hour, for the 24h tier flip AND the
  // 48h pending edge.
  it.each([
    [
      "spring-forward 29 March 2026",
      "2026-03-29T15:00:00.000Z",
      "2026-03-29T13:00:00.000Z",
    ],
    [
      "fall-back 25 October 2026",
      "2026-10-25T15:00:00.000Z",
      "2026-10-25T14:00:00.000Z",
    ],
  ])("flips at the real instants on %s", (_l, wire, kickoffZ) => {
    const m = match(new Date(wire));
    const k = Date.parse(kickoffZ);
    expect(matchesWindowTtl([m], k - 24 * H + 60_000)).toBe(TTL.NEXT_MATCHES);
    expect(matchesWindowTtl([m], k - 24 * H - 60_000)).toBe(
      TTL.NEXT_MATCHES_QUIET,
    );
    expect(matchesWindowTtl([m], k + 48 * H - 1)).toBe(
      TTL.MATCH_DETAIL_MATCHDAY,
    );
    expect(matchesWindowTtl([m], k + 48 * H)).toBe(TTL.NEXT_MATCHES);
  });
});

describe("kickoff boundary — wire date is Brussels wall-clock-as-UTC (#3491)", () => {
  // Summer 15:00 Brussels = 13:00Z; winter 15:00 Brussels = 14:00Z.
  const summer = new Date("2026-07-19T15:00:00.000Z");
  const winter = new Date("2026-01-17T15:00:00.000Z");
  const instants = (kickoffZ: string) => {
    const k = Date.parse(kickoffZ);
    return { before: k - 60_000, after: k + 60_000 };
  };

  it.each([
    ["summer", summer, "2026-07-19T13:00:00.000Z"],
    ["winter", winter, "2026-01-17T14:00:00.000Z"],
  ])("%s kickoff flips every TTL at the real instant", (_l, date, kickoffZ) => {
    const { before, after } = instants(kickoffZ);
    const m = { ...baseMatch, date, status: "scheduled" as const };
    expect(nextMatchesTtl([m], before)).toBe(TTL.NEXT_MATCHES);
    expect(nextMatchesTtl([m], after)).toBe(TTL.MATCH_DETAIL_MATCHDAY);
    // teamMatchesTtl: the result-pending tier starts at kickoff + 2 h (#3669).
    expect(teamMatchesTtl([m], after)).toBe(TTL.MATCHES_TEAM);
    expect(teamMatchesTtl([m], Date.parse(kickoffZ) + IN_PLAY_MS - 1)).toBe(
      TTL.MATCHES_TEAM,
    );
    expect(teamMatchesTtl([m], Date.parse(kickoffZ) + IN_PLAY_MS)).toBe(
      TTL.MATCH_DETAIL_MATCHDAY,
    );
    expect(teamMatchesTtl([m], before)).toBe(TTL.MATCHES_TEAM);
    // 48 h grace window is also measured from the real kickoff.
    const k = Date.parse(kickoffZ);
    expect(teamMatchesTtl([m], k + 48 * 3_600_000 - 1)).toBe(
      TTL.MATCH_DETAIL_MATCHDAY,
    );
    expect(teamMatchesTtl([m], k + 48 * 3_600_000)).toBe(TTL.MATCHES_TEAM);
    // matchDetailTtl: the 48 h "finished" cutoff is measured from the real kickoff.
    const done = { hasReportData: true, hasReport: true };
    expect(
      matchDetailTtl(date, "finished", done, k + 48 * 3_600_000 - 60_000),
    ).toBe(TTL.MATCH_DETAIL_WEEK);
    expect(
      matchDetailTtl(date, "finished", done, k + 48 * 3_600_000 + 60_000),
    ).toBe(TTL.MATCH_DETAIL_PAST);
  });
});

describe("in-play window on a DST night (#3669)", () => {
  // Fall-back day, 25 October 2026 (03:00 CEST -> 02:00 CET at 01:00Z): a
  // 15:00 Brussels kickoff is CET (14:00Z), but the wire date reads 15:00Z.
  // The edge sits at 16:00Z, not at the wire date + 2 h (17:00Z).
  const wire = new Date("2026-10-25T15:00:00.000Z");
  const k = Date.parse("2026-10-25T14:00:00.000Z");
  const m = { ...baseMatch, date: wire, status: "scheduled" as const };
  const detail = { date: wire, status: "scheduled" as const };

  it("flips every site at kickoff + 2 h in real time", () => {
    expect(IN_PLAY_MS).toBe(2 * 3_600_000);
    expect(teamMatchesTtl([m], k + IN_PLAY_MS - 1)).toBe(TTL.MATCHES_TEAM);
    expect(teamMatchesTtl([m], k + IN_PLAY_MS)).toBe(TTL.MATCH_DETAIL_MATCHDAY);
    expect(matchesWindowTtl([m], k + IN_PLAY_MS - 1)).toBe(TTL.NEXT_MATCHES);
    expect(matchesWindowTtl([m], k + IN_PLAY_MS)).toBe(
      TTL.MATCH_DETAIL_MATCHDAY,
    );
    expect(needsInlineRefresh(detail, k + IN_PLAY_MS - 1)).toBe(false);
    expect(needsInlineRefresh(detail, k + IN_PLAY_MS)).toBe(true);
    const preview = { hasReportData: false, hasReport: false };
    expect(matchDetailTtl(wire, "scheduled", preview, k + IN_PLAY_MS - 1)).toBe(
      IN_PLAY_MS / 1000 + TTL.MATCH_DETAIL_LIVE,
    );
    expect(matchDetailTtl(wire, "scheduled", preview, k + IN_PLAY_MS)).toBe(
      TTL.MATCH_DETAIL_MATCHDAY,
    );
  });
});

describe("an Invalid Date match must not break a TTL callback (#3669)", () => {
  const now = new Date("2025-06-01T12:00:00.000Z").getTime();
  const H = 60 * 60 * 1000;
  const bad = new Date(Number.NaN);
  const pending = {
    ...baseMatch,
    date: wireDate(now - 5 * H),
    status: "scheduled" as const,
  };

  it("teamMatchesTtl skips it and still sees a valid pending match", () => {
    const list = [{ ...baseMatch, date: bad, status: "scheduled" as const }];
    expect(teamMatchesTtl(list, now)).toBe(TTL.MATCHES_TEAM);
    expect(teamMatchesTtl([...list, pending], now)).toBe(
      TTL.MATCH_DETAIL_MATCHDAY,
    );
  });

  it("needsInlineRefresh is false for it", () => {
    expect(needsInlineRefresh({ date: bad, status: "scheduled" }, now)).toBe(
      false,
    );
  });
});

describe("needsInlineRefresh", () => {
  const now = new Date("2025-06-01T12:00:00.000Z").getTime();
  const at = (offsetMs: number) => wireDate(now + offsetMs);
  const H = 60 * 60 * 1000;
  const d = (offsetMs: number, status: MatchType["status"] = "scheduled") => ({
    date: at(offsetMs),
    status,
  });

  it("is false before kickoff and while the match is in play (#3669)", () => {
    expect(needsInlineRefresh(d(H), now)).toBe(false);
    expect(needsInlineRefresh(d(0), now)).toBe(false);
    expect(needsInlineRefresh(d(-1), now)).toBe(false);
    expect(needsInlineRefresh(d(-2 * H + 1), now)).toBe(false);
  });

  it("is true from kickoff + 2 h for a scheduled match only", () => {
    expect(needsInlineRefresh(d(-2 * H), now)).toBe(true);
    expect(needsInlineRefresh(d(-30 * H), now)).toBe(true);
    expect(needsInlineRefresh(d(-3 * H, "finished"), now)).toBe(false);
    expect(needsInlineRefresh(d(-3 * H, "postponed"), now)).toBe(false);
  });
});

describe("getPlayerStatsHandler", () => {
  it("returns PlayerSeasonStats from PsdService", async () => {
    const result = await Effect.runPromise(provide(getPlayerStatsHandler(42)));
    expect(result.memberId).toBe(42);
    expect(result.teams).toHaveLength(1);
    expect(result.teams[0]?.gamesPlayed).toBe(10);
    expect(result.teams[0]?.goals).toBe(5);
    expect(() => S.decodeUnknownSync(PlayerSeasonStats)(result)).not.toThrow();
  });

  it("returns empty teams array when player has no stats", async () => {
    const result = await Effect.runPromise(
      provide(getPlayerStatsHandler(999), {
        getPlayerStats: (_memberId) =>
          Effect.succeed({ memberId: 999, teams: [] }),
      }),
    );
    expect(result.memberId).toBe(999);
    expect(result.teams).toHaveLength(0);
    expect(() => S.decodeUnknownSync(PlayerSeasonStats)(result)).not.toThrow();
  });

  it("propagates UpstreamUnavailableError from service", async () => {
    const result = await Effect.runPromise(
      Effect.result(
        provide(getPlayerStatsHandler(42), {
          getPlayerStats: () =>
            Effect.fail(
              new UpstreamUnavailableError({
                message: "PSD returned 503",
                status: 503,
              }),
            ),
        }),
      ),
    );
    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("UpstreamUnavailable");
    }
  });

  it("propagates ResourceNotFoundError for unknown player", async () => {
    const result = await Effect.runPromise(
      Effect.result(
        provide(getPlayerStatsHandler(999), {
          getPlayerStats: () =>
            Effect.fail(
              new ResourceNotFoundError({
                message: "Player not found",
                resourceType: "player",
                resourceId: 999,
              }),
            ),
        }),
      ),
    );
    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("ResourceNotFound");
    }
  });
});

describe("needsInlineRefresh", () => {
  const now = new Date("2026-10-19T05:42:00.000Z").getTime();
  const past = wireDate(now - 36 * 60 * 60 * 1000);
  const future = wireDate(now + 60 * 60 * 1000);

  it("fetches in the foreground for a played match with no result yet", () => {
    // U17 forfeit, 2026-10-19: the preview stayed 36 h on an idle page.
    expect(needsInlineRefresh({ date: past, status: "scheduled" }, now)).toBe(
      true,
    );
  });

  it("never waits for a match before kickoff or one that will not settle", () => {
    expect(needsInlineRefresh({ date: future, status: "scheduled" }, now)).toBe(
      false,
    );
    for (const status of [
      "finished",
      "forfeited",
      "postponed",
      "stopped",
      "cancelled",
    ] as const) {
      expect(needsInlineRefresh({ date: past, status }, now)).toBe(false);
    }
  });
});

describe("getUpcomingMatchesHandler (#3920)", () => {
  const HOUR = 60 * 60 * 1000;
  const at = (offsetMs: number, id: number): MatchType => ({
    ...baseMatch,
    id,
    status: "scheduled",
    date: wireDate(Date.now() + offsetMs),
  });

  const run = (matches: MatchType[], ageMs: number) => {
    const store = new Map<string, string>([
      [
        `matches:upcoming:${CACHE_VERSION}`,
        JSON.stringify({
          value: matches,
          fetchedAt: Date.now() - ageMs,
        }),
      ],
    ]);
    const cache: KvCacheInterface = {
      ...makeCacheMock(),
      get: (k) => Effect.succeed(store.get(k) ?? null),
      set: (k, v) => Effect.sync(() => void store.set(k, v)),
    };
    const fanout = vi.fn(() => Effect.succeed([baseMatch]));
    return Effect.runPromise(
      getUpcomingMatchesHandler().pipe(
        Effect.provide(
          Layer.succeed(
            PsdService,
            makeServiceMock({ getUpcomingMatches: fanout }),
          ),
        ),
        Effect.provide(Layer.succeed(KvCacheService, cache)),
        Effect.provide(PsdGateService.layerMemory()),
        Effect.provide(testEnvLayer),
      ),
    ).then((result) => ({ result, fanout }));
  };

  // Kevin, 2026-11-28: at least 1 day, even with a kickoff an hour away.
  it("an entry 23 h old is fresh, even with a kickoff 1 h away", async () => {
    const { result, fanout } = await run([at(HOUR, 31)], 23 * HOUR);
    expect(result.map((m) => m.id)).toEqual([31]);
    expect(fanout).not.toHaveBeenCalled();
  });

  it("an entry 25 h old triggers the fan-out", async () => {
    const { fanout } = await run([at(HOUR, 32)], 25 * HOUR);
    expect(fanout).toHaveBeenCalledTimes(1);
  });

  it("never serves a match from before today (Brussels)", async () => {
    const { result } = await run([at(-30 * HOUR, 33), at(HOUR, 34)], HOUR);
    expect(result.map((m) => m.id)).toEqual([34]);
  });
});
