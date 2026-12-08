import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { makeSanityProjectionStub } from "../test-helpers/sanity-projection-stub";
import { Effect, Layer, Logger, Schema as S } from "effect";
import { PsdService, PsdServiceLive, isPartialFanout } from "./service";
import { PsdGateService } from "./gate";
import {
  Match,
  MatchDetail,
  RankingEntry,
  RankingTable,
} from "@kcvv/api-contract";
import {
  UpstreamUnavailableError,
  UpstreamDecodeError,
  ResourceNotFoundError,
  shouldServeStale,
  type BffError,
} from "./errors";
import { makeTestEnvLayer, type TestEnv } from "../test-helpers/env-layer";
import {
  KvCacheService,
  TypedKvCache,
  type KvCacheInterface,
} from "../cache/kv-cache";
import { noopDurableKv } from "../test-helpers/kv-cache-mock";
import {
  SanityProjection,
  type SanityProjectionInterface,
} from "../sanity/projection";
import { CLUB_VENUE } from "./venue";

global.fetch = vi.fn();

/** KV `get` over a fixed seed: a key that is not in it is a cache miss (`null`). */
const kvGetFrom =
  (seed: Record<string, string>): KvCacheInterface["get"] =>
  (key) =>
    Effect.succeed(seed[key] ?? null);

const makeEnvLayer = (overrides: Partial<TestEnv> = {}) => {
  return makeTestEnvLayer({
    SANITY_PROJECT_ID: "test-project",
    SANITY_WEBHOOK_SECRET: "",
    ...overrides,
  });
};

const cacheMock: KvCacheInterface = {
  // Seed empty maps so getCompetitionLabels(), getTeamAges() and the
  // getMatchDetail match-team index all cache-hit, keeping the order-based fetch mocks free of extra
  // /competitions, /teams and season-games requests.
  get: (key: string) =>
    Effect.succeed(
      key === "psd:competition-labels" ||
        key === "psd:match-team-index:v5" ||
        key === "psd:teams-by-id"
        ? "{}"
        : null,
    ),
  set: () => Effect.succeed(undefined),
  delete: () => Effect.succeed(undefined),
  durable: noopDurableKv,
};

const makeSanityMock = (
  visiblePsdIds: string[] = ["1"],
): SanityProjectionInterface => {
  return makeSanityProjectionStub({
    getVisibleTeamPsdIds: () => Effect.succeed(visiblePsdIds),
  });
};

const seasons = [
  {
    id: 42,
    name: "2024-2025",
    start: new Date(Date.now() - 1000 * 60 * 60 * 24 * 30).toISOString(),
    end: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString(),
  },
];

beforeEach(() => {
  vi.resetAllMocks();
  global.fetch = vi.fn();
});

const rawTeams = [
  {
    id: 1,
    name: "KCVV Elewijt A",
    age: "A",
    gender: "mannen",
    footbelId: 123,
    active: true,
  },
  {
    id: 23,
    name: "Weitse Gans",
    age: "A",
    gender: "mannen",
    footbelId: null,
    active: true,
  },
];

const rawFutureGame = {
  id: 102,
  status: 0,
  date: "2099-12-31 00:00",
  time: "15:00",
  homeClub: { id: 123, name: "KCVV Elewijt" },
  awayClub: { id: 456, name: "Opponent FC" },
  goalsHomeTeam: null,
  goalsAwayTeam: null,
  competitionType: { id: 1, name: "3de Nationale", type: "LEAGUE" },
};

const rawMatchList = {
  content: [
    {
      id: 101,
      status: 0,
      date: "2025-01-15 00:00",
      time: "15:00",
      homeClub: { id: 123, name: "KCVV Elewijt" },
      awayClub: { id: 456, name: "Opponent FC" },
      goalsHomeTeam: 3,
      goalsAwayTeam: 1,
      competitionType: { id: 1, name: "3de Nationale", type: "LEAGUE" },
    },
  ],
};

const rawFutureMatchList = { content: [rawFutureGame] };

const rawDetailResponse = {
  general: {
    id: 99,
    date: "2025-01-15 15:00",
    homeClub: { id: 123, name: "KCVV Elewijt" },
    awayClub: { id: 456, name: "Opponent FC" },
    goalsHomeTeam: 2,
    goalsAwayTeam: 0,
    competitionType: { id: 1, name: "3de Nationale", type: "LEAGUE" },
    viewGameReport: true,
    status: 0,
  },
};

const runService = <A>(
  fn: (svc: (typeof PsdService)["Service"]) => Effect.Effect<A, BffError>,
  options: {
    sanityMock?: SanityProjectionInterface;
    kvMock?: KvCacheInterface;
    envOverrides?: Partial<TestEnv>;
  } = {},
) => {
  const sanity = options.sanityMock ?? makeSanityMock();
  const kv = options.kvMock ?? cacheMock;
  const program = Effect.gen(function* () {
    const service = yield* PsdService;
    return yield* fn(service);
  });
  return Effect.runPromise(
    Effect.result(
      program.pipe(
        Effect.provide(PsdServiceLive),
        Effect.provide(PsdGateService.layerMemory()),
        Effect.provide(makeEnvLayer(options.envOverrides)),
        Effect.provide(Layer.succeed(KvCacheService, kv)),
        Effect.provide(Layer.succeed(SanityProjection, sanity)),
      ),
    ),
  );
};

// The fan-outs read team name and age from the cached team map (#3631).
// Their tests mock `/teams` over fetch, so they start from a cold map.
const coldTeamMapKv: KvCacheInterface = {
  ...cacheMock,
  get: (key: string) =>
    key === "psd:teams-by-id" ? Effect.succeed(null) : cacheMock.get(key),
};

const runFanout = <A>(
  fn: Parameters<typeof runService<A>>[0],
  options: Parameters<typeof runService<A>>[1] = {},
) => runService(fn, { kvMock: coldTeamMapKv, ...options });

describe("PsdService.getTeamMatches", () => {
  it("answers [] when PSD holds no season spanning today, instead of failing", async () => {
    // The gap between two seasons, or the next one not yet published. There
    // are genuinely no fixtures — letting `getCurrentSeason`'s
    // `ResourceNotFoundError` escape would map to `HttpNotFound` and take
    // every `/ploegen/*/wedstrijden` page to an error boundary (#3041).
    const expiredSeasons = [
      {
        id: 41,
        name: "2023-2024",
        start: new Date(Date.now() - 1000 * 60 * 60 * 24 * 400).toISOString(),
        end: new Date(Date.now() - 1000 * 60 * 60 * 24 * 40).toISOString(),
      },
    ];
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => expiredSeasons,
    });

    const result = await runService((svc) => svc.getTeamMatches(1));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") expect(result.success).toEqual([]);
    // The games endpoint is never reached — there is no season id to ask for.
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("returns normalized Match array from mocked HTTP responses", async () => {
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: true, json: async () => seasons })
      .mockResolvedValueOnce({ ok: true, json: async () => rawMatchList });

    const result = await runService((svc) => svc.getTeamMatches(1));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success).toHaveLength(1);
      expect(result.success[0]?.id).toBe(101);
      expect(result.success[0]?.status).toBe("finished");
      expect(result.success[0]?.home_team.name).toBe("KCVV Elewijt");
      expect(result.success[0]?.competition).toBe("3de Nationale");
      // Contract boundary: validate transform output against api-contract schema
      expect(() => S.decodeUnknownSync(Match)(result.success[0])).not.toThrow();
    }
  });

  it("labels every row with the KCVV team that plays (#3705)", async () => {
    const kvMock: KvCacheInterface = {
      ...cacheMock,
      get: (key: string) =>
        key === "psd:teams-by-id"
          ? Effect.succeed(
              JSON.stringify({ "1": { name: "Eerste Elftallen A", age: "A" } }),
            )
          : cacheMock.get(key),
    };
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: true, json: async () => seasons })
      .mockResolvedValueOnce({ ok: true, json: async () => rawMatchList });

    const result = await runService((svc) => svc.getTeamMatches(1), {
      kvMock,
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success[0]?.kcvv_team_label).toBe("A-Ploeg");
    }
  });

  it("surfaces the opponent team designation via team_label", async () => {
    const matchListWithCodes = {
      content: [
        {
          id: 301,
          status: 0,
          date: "2099-11-01 00:00",
          time: "15:00",
          homeClub: { id: 123, name: "KCVV Elewijt" },
          awayClub: { id: 456, name: "Yellow Red KV Mechelen" },
          goalsHomeTeam: null,
          goalsAwayTeam: null,
          competitionType: { id: 1, name: "3de Nationale", type: "LEAGUE" },
          // KCVV side carries its numeric team id; the opponent an alpha code.
          homeTeam: "1",
          awayTeam: "U23",
        },
      ],
    };
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: true, json: async () => seasons })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => matchListWithCodes,
      });

    const result = await runService((svc) => svc.getTeamMatches(1));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success[0]?.home_team.team_label).toBeUndefined();
      expect(result.success[0]?.away_team.team_label).toBe("U23");
    }
  });

  it("maps CUP match competition to PSD name", async () => {
    const cupMatchList = {
      content: [
        {
          id: 201,
          status: 0,
          date: "2025-02-10 00:00",
          time: "15:00",
          homeClub: { id: 123, name: "KCVV Elewijt" },
          awayClub: { id: 456, name: "Opponent FC" },
          goalsHomeTeam: null,
          goalsAwayTeam: null,
          competitionType: { id: 5, name: "Beker van Brabant", type: "CUP" },
        },
      ],
    };
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: true, json: async () => seasons })
      .mockResolvedValueOnce({ ok: true, json: async () => cupMatchList });

    const result = await runService((svc) => svc.getTeamMatches(1));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success[0]?.competition).toBe("Beker van Brabant");
    }
  });

  it("maps cancelled flag to status 'cancelled' (overrides PSD code 0)", async () => {
    const cancelledMatchList = {
      content: [
        {
          id: 401,
          status: 0,
          cancelled: true,
          date: "2025-04-01 00:00",
          time: "15:00",
          homeClub: { id: 123, name: "KCVV Elewijt" },
          awayClub: { id: 456, name: "Opponent FC" },
          goalsHomeTeam: null,
          goalsAwayTeam: null,
          competitionType: { id: 1, name: "3de Nationale", type: "LEAGUE" },
        },
      ],
    };
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: true, json: async () => seasons })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => cancelledMatchList,
      });

    const result = await runService((svc) => svc.getTeamMatches(1));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success[0]?.status).toBe("cancelled");
      // Contract boundary: cancelled is a valid MatchStatus literal
      expect(() => S.decodeUnknownSync(Match)(result.success[0])).not.toThrow();
    }
  });

  it("maps FRIENDLY match competition to 'Vriendschappelijk'", async () => {
    const friendlyMatchList = {
      content: [
        {
          id: 301,
          status: 0,
          date: "2025-03-01 00:00",
          time: "14:00",
          homeClub: { id: 123, name: "KCVV Elewijt" },
          awayClub: { id: 456, name: "Opponent FC" },
          goalsHomeTeam: null,
          goalsAwayTeam: null,
          competitionType: { id: 9, name: null, type: "FRIENDLY" },
        },
      ],
    };
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: true, json: async () => seasons })
      .mockResolvedValueOnce({ ok: true, json: async () => friendlyMatchList });

    const result = await runService((svc) => svc.getTeamMatches(1));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success[0]?.competition).toBe("Vriendschappelijk");
    }
  });

  it("filters invalid games and returns only valid ones", async () => {
    const ghostGame = {
      id: 999,
      status: 0,
      date: "2025-01-20 00:00",
      time: "15:00",
      homeClub: null, // ghost match — null club data
      awayClub: null,
      goalsHomeTeam: null,
      goalsAwayTeam: null,
      competitionType: null,
    };
    const mixedMatchList = {
      content: [rawMatchList.content[0], ghostGame],
    };

    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: true, json: async () => seasons })
      .mockResolvedValueOnce({ ok: true, json: async () => mixedMatchList });

    const result = await runService((svc) => svc.getTeamMatches(1));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      // Should return only the valid game, ghost game filtered out
      expect(result.success).toHaveLength(1);
      expect(result.success[0]?.id).toBe(101);
    }
  });

  it("sets is_home: true when homeTeamId matches the queried teamId", async () => {
    const homeGame = {
      ...rawMatchList.content[0],
      id: 201,
      teamId: 7,
      homeTeamId: 7,
      awayTeamId: 8,
    };
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: true, json: async () => seasons })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ content: [homeGame] }),
      });

    const result = await runService((svc) => svc.getTeamMatches(7));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success[0]?.is_home).toBe(true);
    }
  });

  it("sets is_home: false when awayTeamId matches the queried teamId", async () => {
    const awayGame = {
      ...rawMatchList.content[0],
      id: 202,
      teamId: 8,
      homeTeamId: 7,
      awayTeamId: 8,
    };
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: true, json: async () => seasons })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ content: [awayGame] }),
      });

    const result = await runService((svc) => svc.getTeamMatches(8));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success[0]?.is_home).toBe(false);
    }
  });

  it("leaves is_home undefined when homeTeamId is not present", async () => {
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: true, json: async () => seasons })
      .mockResolvedValueOnce({ ok: true, json: async () => rawMatchList });

    const result = await runService((svc) => svc.getTeamMatches(1));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success[0]?.is_home).toBeUndefined();
    }
  });

  it("sets is_home: true using queried teamId when payload teamId is absent", async () => {
    const gameWithoutTeamId = {
      ...rawMatchList.content[0],
      id: 203,
      homeTeamId: 7,
      awayTeamId: 8,
    };
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: true, json: async () => seasons })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ content: [gameWithoutTeamId] }),
      });

    const result = await runService((svc) => svc.getTeamMatches(7));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success[0]?.is_home).toBe(true);
    }
  });

  it("fails when season fetch fails", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 503,
      statusText: "Service Unavailable",
    });

    const result = await runService((svc) => svc.getTeamMatches(1));

    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("UpstreamUnavailable");
    }
  });

  it("fails when PSD 404s the /seasons endpoint itself, instead of answering []", async () => {
    // `classifyHttpError` maps any 404 to the same `ResourceNotFound` tag as
    // "no active season" — the shape the code must NOT absorb here. Unlike
    // the no-active-season case (a real 200 with no matching season), this
    // is a 404 on the seasons fetch itself: a retired endpoint, wrong base
    // URL, or an auth redirect landing on a 404 page. Degrading it to `[]`
    // would tell every `/ploegen/*/wedstrijden` page "no matches" while PSD
    // is unreachable, which is worse than the 404 this fix was meant to
    // absorb.
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 404,
      statusText: "Not Found",
    });

    const result = await runService((svc) => svc.getTeamMatches(1));

    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("ResourceNotFound");
      // Distinguishes it from the no-active-season case, which always
      // carries resourceType "season" / resourceId "current".
      if (result.failure._tag === "ResourceNotFound") {
        expect(result.failure.resourceType).toBe("psd-resource");
      }
    }
    // Never reaches the games endpoint — the season lookup itself failed.
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});

describe("PsdService.getNextMatches", () => {
  it("fetches next match per visible team, returns transformed Matches", async () => {
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementation((url: string) => {
      // Match team-specific game endpoints before the season endpoint (URL contains /seasons too)
      if (url.includes("/games/team/")) {
        return Promise.resolve({
          ok: true,
          json: async () => rawFutureMatchList,
        });
      }
      if (url.includes("/seasons")) {
        return Promise.resolve({ ok: true, json: async () => seasons });
      }
      // /teams list endpoint — rawTeams includes team 1 (visible) and team 23 (not visible)
      return Promise.resolve({ ok: true, json: async () => rawTeams });
    });

    // Default sanityMock returns ["1"] — only team 1 is visible, team 23 is excluded
    const result = await runFanout((svc) => svc.getNextMatches());

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      // Team 23 not in Sanity visible list — only team 1 returns a match
      expect(result.success).toHaveLength(1);
      expect(result.success[0]?.id).toBe(102);
      expect(result.success[0]?.status).toBe("scheduled");
      // kcvv_team_id should be the PSD team ID (1), not the club ID
      expect(result.success[0]?.kcvv_team_id).toBe(1);
      // kcvv_team_label derived from team name/age
      expect(result.success[0]?.kcvv_team_label).toBe("A-Ploeg");
      // Contract boundary: validate transform output against api-contract schema
      for (const match of result.success) {
        expect(() => S.decodeUnknownSync(Match)(match)).not.toThrow();
      }
    }
  });

  // #2405 — the homepage agenda renders this list without a cap, and the only
  // thing standing between it and an unbounded page is the `[0]` in
  // `getNextMatches`: one fixture per visible team, never a team's whole
  // season. That makes the agenda's length a function of the club's team
  // count, not of how busy the calendar is. If this ever returns more than one
  // row per team, `<UpcomingMatchesClient>` needs a real cap — the derivation
  // lives in the note there.
  it("returns exactly one fixture per team however many that team has", async () => {
    // Feed order is deliberately not chronological — the service must sort and
    // take the earliest, not trust the order PSD happens to return.
    const fourUpcoming = {
      content: ["03", "01", "04", "02"].map((day) => ({
        ...rawFutureGame,
        date: `2099-12-${day} 00:00`,
      })),
    };

    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementation((url: string) => {
      if (url.includes("/games/team/")) {
        return Promise.resolve({ ok: true, json: async () => fourUpcoming });
      }
      if (url.includes("/seasons")) {
        return Promise.resolve({ ok: true, json: async () => seasons });
      }
      return Promise.resolve({ ok: true, json: async () => rawTeams });
    });

    const result = await runFanout((svc) => svc.getNextMatches(), {
      sanityMock: makeSanityMock(["1", "23"]),
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      // Two visible teams × four upcoming fixtures each = two rows, not eight —
      // and each row is that team's earliest, not the feed's first.
      expect(
        result.success.map((m) => [
          m.kcvv_team_id,
          m.date.toISOString().slice(0, 10),
        ]),
      ).toStrictEqual([
        [1, "2099-12-01"],
        [23, "2099-12-01"],
      ]);
    }
  });

  it("filters invalid games from team match lists", async () => {
    const ghostGame = {
      id: 888,
      status: 0,
      date: "2099-12-31 00:00",
      time: "15:00",
      homeClub: null,
      awayClub: null,
      goalsHomeTeam: null,
      goalsAwayTeam: null,
      competitionType: null,
    };
    const mixedFutureMatchList = {
      content: [rawFutureGame, ghostGame],
    };

    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementation((url: string) => {
      if (url.includes("/games/team/")) {
        return Promise.resolve({
          ok: true,
          json: async () => mixedFutureMatchList,
        });
      }
      if (url.includes("/seasons")) {
        return Promise.resolve({ ok: true, json: async () => seasons });
      }
      return Promise.resolve({ ok: true, json: async () => [rawTeams[0]] });
    });

    const result = await runFanout((svc) => svc.getNextMatches());

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      // Ghost game should be filtered, valid future game returned
      expect(result.success).toHaveLength(1);
      expect(result.success[0]?.id).toBe(102);
    }
  });

  it("fails with UpstreamUnavailableError when all team fetches fail", async () => {
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementation((url: string) => {
      if (url.includes("/games/team/")) {
        return Promise.resolve({
          ok: false,
          status: 503,
          statusText: "Service Unavailable",
        });
      }
      if (url.includes("/seasons")) {
        return Promise.resolve({ ok: true, json: async () => seasons });
      }
      // /teams — only team 1 (visible per default sanityMock)
      return Promise.resolve({ ok: true, json: async () => [rawTeams[0]] });
    });

    const result = await runFanout((svc) => svc.getNextMatches());

    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("UpstreamUnavailable");
    }
  });

  it("flags the list as a partial fan-out when one team fails, and not when all succeed (#3489)", async () => {
    const teamB = { ...rawTeams[0], id: 2, name: "KCVV Elewijt B" };
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    const mockPsd = (team2Ok: boolean) =>
      fetchMock.mockImplementation((url: string) => {
        if (url.includes("/games/team/2/") && !team2Ok) {
          return Promise.resolve({
            ok: false,
            status: 503,
            statusText: "Service Unavailable",
          });
        }
        if (url.includes("/games/team/")) {
          return Promise.resolve({
            ok: true,
            json: async () => rawFutureMatchList,
          });
        }
        if (url.includes("/seasons")) {
          return Promise.resolve({ ok: true, json: async () => seasons });
        }
        return Promise.resolve({
          ok: true,
          json: async () => [rawTeams[0], teamB],
        });
      });
    const opts = { sanityMock: makeSanityMock(["1", "2"]) };

    mockPsd(false);
    const partial = await runFanout((svc) => svc.getNextMatches(), opts);
    expect(partial._tag).toBe("Success");
    if (partial._tag === "Success") {
      expect(partial.success).toHaveLength(1);
      expect(isPartialFanout(partial.success)).toBe(true);
    }

    mockPsd(true);
    const complete = await runFanout((svc) => svc.getNextMatches(), opts);
    expect(complete._tag).toBe("Success");
    if (complete._tag === "Success") {
      expect(isPartialFanout(complete.success)).toBe(false);
    }
  });

  it("excludes teams with no future matches", async () => {
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementation((url: string) => {
      if (url.includes("/games/team/")) {
        return Promise.resolve({ ok: true, json: async () => rawMatchList });
      }
      if (url.includes("/seasons")) {
        return Promise.resolve({ ok: true, json: async () => seasons });
      }
      // /teams list — only one team
      return Promise.resolve({ ok: true, json: async () => [rawTeams[0]] });
    });

    const result = await runFanout((svc) => svc.getNextMatches());

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success).toHaveLength(0);
    }
  });

  it("uses Sanity showInNavigation to filter teams, not hardcoded IDs", async () => {
    const threeTeams = [
      rawTeams[0], // id: 1 — visible in Sanity
      {
        id: 2,
        name: "KCVV B-Ploeg",
        age: "A",
        gender: "mannen",
        footbelId: null,
        active: true,
      },
      rawTeams[1], // id: 23 — NOT visible in Sanity
    ];
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementation((url: string) => {
      if (url.includes("/games/team/")) {
        return Promise.resolve({
          ok: true,
          json: async () => rawFutureMatchList,
        });
      }
      if (url.includes("/seasons")) {
        return Promise.resolve({ ok: true, json: async () => seasons });
      }
      return Promise.resolve({ ok: true, json: async () => threeTeams });
    });

    // Only team 1 is visible in Sanity (team 2 and 23 excluded)
    const sanityMock = makeSanityMock(["1"]);
    const result = await runFanout((svc) => svc.getNextMatches(), {
      sanityMock,
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      // Team 2 and team 23 must both be excluded — only team 1 is in the Sanity visible list
      expect(result.success).toHaveLength(1);
      expect(result.success[0]?.kcvv_team_id).toBe(1);
    }
  });

  it("caches visible team PSD IDs in KV with 1h TTL on cache miss", async () => {
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementation((url: string) => {
      if (url.includes("/games/team/")) {
        return Promise.resolve({
          ok: true,
          json: async () => rawFutureMatchList,
        });
      }
      if (url.includes("/seasons")) {
        return Promise.resolve({ ok: true, json: async () => seasons });
      }
      return Promise.resolve({ ok: true, json: async () => [rawTeams[0]] });
    });

    const captured: { key?: string; value?: string; ttl?: number } = {};
    const trackingKv: KvCacheInterface = {
      get: () => Effect.succeed(null), // cache miss
      set: (key, value, ttl) => {
        if (key.includes("visible-team")) {
          captured.key = key;
          captured.value = value;
          captured.ttl = ttl;
        }
        return Effect.succeed(undefined);
      },
      delete: () => Effect.succeed(undefined),
      durable: noopDurableKv,
    };

    const sanityMock = makeSanityMock(["1"]);
    await runFanout((svc) => svc.getNextMatches(), {
      sanityMock,
      kvMock: trackingKv,
    });

    expect(captured.key).toBeDefined();
    expect(JSON.parse(captured.value!)).toEqual(["1"]);
    expect(captured.ttl).toBe(3600);
  });

  it("uses KV-cached visible team IDs and skips Sanity on cache hit", async () => {
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementation((url: string) => {
      if (url.includes("/games/team/")) {
        return Promise.resolve({
          ok: true,
          json: async () => rawFutureMatchList,
        });
      }
      if (url.includes("/seasons")) {
        return Promise.resolve({ ok: true, json: async () => seasons });
      }
      return Promise.resolve({ ok: true, json: async () => [rawTeams[0]] });
    });

    // KV already has cached visible IDs
    const cachedIds = JSON.stringify(["1"]);
    const hitKv: KvCacheInterface = {
      get: (key) =>
        key.includes("visible-team")
          ? Effect.succeed(cachedIds)
          : Effect.succeed(null),
      set: () => Effect.succeed(undefined),
      delete: () => Effect.succeed(undefined),
      durable: noopDurableKv,
    };

    const sanityCalled = vi.fn();
    const spySanityMock: SanityProjectionInterface = {
      ...makeSanityMock(["1"]),
      getVisibleTeamPsdIds: () => {
        sanityCalled();
        return Effect.succeed(["1"]);
      },
    };

    await runFanout((svc) => svc.getNextMatches(), {
      sanityMock: spySanityMock,
      kvMock: hitKv,
    });

    // Sanity should NOT be called when KV has cached data
    expect(sanityCalled).not.toHaveBeenCalled();
  });
});

describe("PsdService fan-outs with a warm team map (#3631)", () => {
  const warmKv: KvCacheInterface = {
    ...cacheMock,
    get: (key: string) =>
      key === "psd:teams-by-id"
        ? Effect.succeed(
            JSON.stringify({
              "1": { name: "Eerste Elftallen A", age: "A" },
              "23": { name: "Weitse Gans", age: "A" },
            }),
          )
        : cacheMock.get(key),
  };
  const mockNoTeamsCall = () =>
    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
      (url: string) => {
        if (url.endsWith("/teams")) {
          return Promise.reject(new Error("no /teams call expected"));
        }
        return Promise.resolve({
          ok: true,
          json: async () =>
            url.includes("/games/team/") ? rawFutureMatchList : seasons,
        });
      },
    );
  const teamsCalls = () =>
    (global.fetch as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) =>
      String(url).endsWith("/teams"),
    );

  it("getNextMatches makes no team-list call", async () => {
    mockNoTeamsCall();

    const result = await runService((svc) => svc.getNextMatches(), {
      kvMock: warmKv,
    });

    expect(teamsCalls()).toHaveLength(0);
    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.map((m) => m.kcvv_team_id)).toEqual([1]);
      expect(result.success[0]?.kcvv_team_label).toBe("A-Ploeg");
    }
  });

  it("getMatchesWindow makes no team-list call", async () => {
    mockNoTeamsCall();

    const result = await runService((svc) => svc.getMatchesWindow(), {
      kvMock: warmKv,
    });

    expect(teamsCalls()).toHaveLength(0);
    expect(result._tag).toBe("Success");
  });
});

describe("PsdService.getMatchesWindow", () => {
  // Pin "now" to a fixed instant so the [start of today, now + 7d] window is
  // deterministic. Fake only `Date` (timers stay real) so Effect's fiber
  // scheduler is unaffected. Brussels in June is UTC+2, so 14:00Z is the same
  // calendar day in both UTC and Brussels.
  const NOW = "2026-06-17T14:00:00.000Z";
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(NOW));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  // Self-contained season covering the pinned NOW — independent of the real
  // clock, unlike the module-level `seasons` fixture.
  const windowSeasons = [
    {
      id: 42,
      name: "2026-2027",
      start: "2026-06-01T00:00:00.000Z",
      end: "2026-12-31T00:00:00.000Z",
    },
  ];

  const game = (overrides: {
    id: number;
    date: string;
    time: string;
    goalsHomeTeam?: number | null;
    goalsAwayTeam?: number | null;
  }) => ({
    status: 0,
    homeClub: { id: 123, name: "KCVV Elewijt" },
    awayClub: { id: 456, name: "Opponent FC" },
    goalsHomeTeam: null,
    goalsAwayTeam: null,
    competitionType: { id: 1, name: "3de Nationale", type: "LEAGUE" },
    ...overrides,
  });

  // Relative to NOW (2026-06-17 14:00Z):
  const yesterdayGame = game({
    id: 200,
    date: "2026-06-16 15:00",
    time: "15:00",
  }); // before today — excluded
  const startedTodayGame = game({
    id: 201,
    date: "2026-06-17 11:00", // kicked off 3h before now — getNextMatches drops it
    time: "11:00",
    goalsHomeTeam: 1,
    goalsAwayTeam: 0,
  });
  const upcomingThisWeekGame = game({
    id: 202,
    date: "2026-06-20 15:00",
    time: "15:00",
  }); // +3d — in window
  const farFutureGame = game({
    id: 203,
    date: "2026-06-30 15:00",
    time: "15:00",
  }); // +13d — excluded

  const windowFixtureList = {
    content: [
      yesterdayGame,
      startedTodayGame,
      upcomingThisWeekGame,
      farFutureGame,
    ],
  };

  it("includes an already-started match from today and excludes out-of-window matches", async () => {
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementation((url: string) => {
      if (url.includes("/games/team/")) {
        return Promise.resolve({
          ok: true,
          json: async () => windowFixtureList,
        });
      }
      if (url.includes("/seasons")) {
        return Promise.resolve({ ok: true, json: async () => windowSeasons });
      }
      return Promise.resolve({ ok: true, json: async () => [rawTeams[0]] });
    });

    const result = await runFanout((svc) => svc.getMatchesWindow());

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      // started-today (201) is the key regression vs getNextMatches; upcoming
      // (202) is in window; yesterday (200) and far-future (203) are excluded.
      // Sorted by kickoff ascending → [201, 202].
      expect(result.success.map((m) => m.id)).toEqual([201, 202]);
      expect(result.success[0]?.kcvv_team_id).toBe(1);
      expect(result.success[0]?.kcvv_team_label).toBe("A-Ploeg");
      for (const match of result.success) {
        expect(() => S.decodeUnknownSync(Match)(match)).not.toThrow();
      }
    }
  });

  it("getUpcomingMatches keeps every match from the start of today to the season's end (#3920)", async () => {
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementation((url: string) => {
      if (url.includes("/games/team/")) {
        return Promise.resolve({
          ok: true,
          json: async () => windowFixtureList,
        });
      }
      if (url.includes("/seasons")) {
        return Promise.resolve({ ok: true, json: async () => windowSeasons });
      }
      return Promise.resolve({ ok: true, json: async () => [rawTeams[0]] });
    });

    const result = await runFanout((svc) => svc.getUpcomingMatches());

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      // Yesterday (200) is gone; today, this week and +13d all stay.
      expect(result.success.map((m) => m.id)).toEqual([201, 202, 203]);
      expect(result.success[0]?.kcvv_team_label).toBe("A-Ploeg");
    }
  });

  it("getNextMatches drops the already-started match that getMatchesWindow keeps", async () => {
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementation((url: string) => {
      if (url.includes("/games/team/")) {
        return Promise.resolve({
          ok: true,
          json: async () => windowFixtureList,
        });
      }
      if (url.includes("/seasons")) {
        return Promise.resolve({ ok: true, json: async () => windowSeasons });
      }
      return Promise.resolve({ ok: true, json: async () => [rawTeams[0]] });
    });

    const next = await runFanout((svc) => svc.getNextMatches());

    expect(next._tag).toBe("Success");
    if (next._tag === "Success") {
      // Only the next upcoming fixture (>= now) survives — the started-today
      // match (201) is gone, leaving the +3d fixture (202).
      expect(next.success.map((m) => m.id)).toEqual([202]);
    }
  });

  it("treats a 15:00 Brussels kickoff as started at 13:00Z, not 15:00Z (#3491)", async () => {
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    const afternoon = game({
      id: 210,
      date: "2026-06-17 15:00",
      time: "15:00",
    });
    fetchMock.mockImplementation((url: string) => {
      if (url.includes("/games/team/")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ content: [afternoon] }),
        });
      }
      if (url.includes("/seasons")) {
        return Promise.resolve({ ok: true, json: async () => windowSeasons });
      }
      return Promise.resolve({ ok: true, json: async () => [rawTeams[0]] });
    });
    const ids = async (op: "getNextMatches" | "getMatchesWindow") => {
      const r = await runFanout((svc) => svc[op]());
      return r._tag === "Success" ? r.success.map((m) => m.id) : "failed";
    };

    vi.setSystemTime(new Date("2026-06-17T12:59:00.000Z"));
    expect(await ids("getNextMatches")).toEqual([210]);
    vi.setSystemTime(new Date("2026-06-17T13:01:00.000Z"));
    expect(await ids("getNextMatches")).toEqual([]);
    // The window's lower bound is the real start of the Brussels day, so the
    // started match is still in it.
    expect(await ids("getMatchesWindow")).toEqual([210]);
  });

  it("flattens in-window games across teams and sorts by kickoff (incl. same-day time)", async () => {
    const teamB = {
      id: 2,
      name: "KCVV Elewijt B",
      age: "A",
      gender: "mannen",
      footbelId: null,
      active: true,
    };
    const teamAList = { content: [upcomingThisWeekGame] }; // 2026-06-20 15:00
    // Two same-day games (2026-06-18), deliberately stored later-then-earlier so
    // the sort must reorder by *time*, not just date — a date-only comparator
    // would leave them as [302, 301] and fail this assertion.
    const teamBList = {
      content: [
        game({ id: 302, date: "2026-06-18 14:30", time: "14:30" }),
        game({ id: 301, date: "2026-06-18 11:00", time: "11:00" }),
      ],
    };

    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementation((url: string) => {
      if (url.includes("/games/team/1/")) {
        return Promise.resolve({ ok: true, json: async () => teamAList });
      }
      if (url.includes("/games/team/2/")) {
        return Promise.resolve({ ok: true, json: async () => teamBList });
      }
      if (url.includes("/seasons")) {
        return Promise.resolve({ ok: true, json: async () => windowSeasons });
      }
      return Promise.resolve({
        ok: true,
        json: async () => [rawTeams[0], teamB],
      });
    });

    const result = await runFanout((svc) => svc.getMatchesWindow(), {
      sanityMock: makeSanityMock(["1", "2"]),
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      // 06-18 11:00 (301) < 06-18 14:30 (302) < 06-20 15:00 (202).
      expect(result.success.map((m) => m.id)).toEqual([301, 302, 202]);
      expect(result.success[0]?.kcvv_team_label).toBe("B-Ploeg");
      expect(result.success[1]?.kcvv_team_label).toBe("B-Ploeg");
      expect(result.success[2]?.kcvv_team_label).toBe("A-Ploeg");
    }
  });

  it("does not fail the whole list when a single team fetch fails", async () => {
    const teamB = {
      id: 2,
      name: "KCVV Elewijt B",
      age: "A",
      gender: "mannen",
      footbelId: null,
      active: true,
    };
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementation((url: string) => {
      if (url.includes("/games/team/1/")) {
        return Promise.resolve({
          ok: true,
          json: async () => windowFixtureList,
        });
      }
      if (url.includes("/games/team/2/")) {
        return Promise.resolve({
          ok: false,
          status: 503,
          statusText: "Service Unavailable",
        });
      }
      if (url.includes("/seasons")) {
        return Promise.resolve({ ok: true, json: async () => windowSeasons });
      }
      return Promise.resolve({
        ok: true,
        json: async () => [rawTeams[0], teamB],
      });
    });

    const result = await runFanout((svc) => svc.getMatchesWindow(), {
      sanityMock: makeSanityMock(["1", "2"]),
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      // Team 2 failed, team 1's in-window matches still returned.
      expect(result.success.map((m) => m.id)).toEqual([201, 202]);
      // …and the result says it is incomplete, so it is cached briefly (#3489).
      expect(isPartialFanout(result.success)).toBe(true);
    }
  });

  it("fails with UpstreamUnavailableError when all team fetches fail", async () => {
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementation((url: string) => {
      if (url.includes("/games/team/")) {
        return Promise.resolve({
          ok: false,
          status: 503,
          statusText: "Service Unavailable",
        });
      }
      if (url.includes("/seasons")) {
        return Promise.resolve({ ok: true, json: async () => windowSeasons });
      }
      return Promise.resolve({ ok: true, json: async () => [rawTeams[0]] });
    });

    const result = await runFanout((svc) => svc.getMatchesWindow());

    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("UpstreamUnavailable");
    }
  });

  it("returns an empty list when no matches fall in the window", async () => {
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementation((url: string) => {
      if (url.includes("/games/team/")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ content: [yesterdayGame, farFutureGame] }),
        });
      }
      if (url.includes("/seasons")) {
        return Promise.resolve({ ok: true, json: async () => windowSeasons });
      }
      return Promise.resolve({ ok: true, json: async () => [rawTeams[0]] });
    });

    const result = await runFanout((svc) => svc.getMatchesWindow());

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success).toHaveLength(0);
    }
  });
});

const rawRankingEntry = (
  id: number,
  rank: number,
  teamId: number,
  clubId: number,
  clubName: string,
  points: number,
) => {
  return {
    id,
    rank,
    matchesPlayed: 20,
    wins: 15,
    draws: 3,
    losses: 2,
    goalsScored: 45,
    goalsConceded: 12,
    points,
    team: {
      id: teamId,
      club: { id: clubId, localName: clubName, name: clubName },
    },
  };
};

// Shaped after the live `/teams/{id}/ranking` payload (re-measured 2026-08-16):
// entries are grouped CUP -> FRIENDLY -> OFFICIAL and every name carries the
// `Voetbal : <bond> - ` prefix.
const rawRankingCompetitions = [
  {
    id: 216140,
    name: "Voetbal : Nationale - Croky Cup - Hommes",
    type: "CUP",
    teams: [rawRankingEntry(1, 1, 10, 100, "Cup Team", 7)],
  },
  {
    id: 155356,
    name: "Voetbal : Voetbal Vlaanderen - 1e Ploegen 3-4 Prov - Hommes",
    type: "FRIENDLY",
    teams: [rawRankingEntry(4, 1, 40, 400, "Friendly Team", 3)],
  },
  {
    id: 222464,
    name: "Voetbal : Voetbal Vlaanderen - 3de Afdeling Voetb Vl A",
    type: "OFFICIAL",
    teams: [
      rawRankingEntry(2, 1, 20, 200, "KCVV Elewijt", 48),
      rawRankingEntry(3, 2, 30, 300, "Rival FC", 40),
    ],
  },
  {
    id: 217486,
    name: "Voetbal : Voetbal Vlaanderen - Gewestelijk U13 BJ",
    type: "OFFICIAL",
    teams: [rawRankingEntry(5, 1, 50, 500, "Spring Poule FC", 12)],
  },
];

describe("PsdService — a PSD var that cannot be read (#3880)", () => {
  it.each(["PSD_API_KEY", "PSD_API_CLUB", "PSD_API_AUTH", "PSD_API_BASE_URL"])(
    "a missing %s is an upstream-unavailable error naming it, with no PSD call",
    async (name) => {
      const result = await runService((svc) => svc.getRanking(1), {
        envOverrides: { [name]: undefined },
      });

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure._tag).toBe("UpstreamUnavailable");
        expect(result.failure.message).toContain(name);
        expect(shouldServeStale(result.failure)).toBe(true);
      }
      expect(global.fetch).not.toHaveBeenCalled();
    },
  );

  it("reads FOOTBALISTO_LOGO_CDN_URL before the PSD call, so a missing one spends no call", async () => {
    const result = await runService((svc) => svc.getRanking(1), {
      envOverrides: { FOOTBALISTO_LOGO_CDN_URL: undefined },
    });

    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure.message).toContain("FOOTBALISTO_LOGO_CDN_URL");
    }
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("lets the cache serve its stale entry when a credential is missing", async () => {
    const staleKv: KvCacheInterface = {
      ...cacheMock,
      get: (key) =>
        key === "ranking:1"
          ? Effect.succeed(
              JSON.stringify({
                value: [],
                fetchedAt: Date.now() - 3 * 24 * 60 * 60 * 1000,
              }),
            )
          : cacheMock.get(key),
    };

    const served = await Effect.runPromise(
      Effect.gen(function* () {
        const svc = yield* PsdService;
        return yield* TypedKvCache(S.Array(RankingTable)).getOrFetch(
          "ranking:1",
          svc.getRanking(1),
          60,
          undefined,
          { shouldServeStale },
        );
      }).pipe(
        Effect.provide(PsdServiceLive),
        Effect.provide(PsdGateService.layerMemory()),
        Effect.provide(makeEnvLayer({ PSD_API_KEY: undefined })),
        Effect.provide(Layer.succeed(KvCacheService, staleKv)),
        Effect.provide(Layer.succeed(SanityProjection, makeSanityMock())),
      ),
    );

    expect(served).toEqual([]);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("PsdService.getRanking", () => {
  it("returns every OFFICIAL table in feed order and drops CUP and FRIENDLY", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => rawRankingCompetitions,
    });

    const result = await runService((svc) => svc.getRanking(1));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success).toHaveLength(2);
      expect(result.success.map((t) => t.competition_id)).toEqual([
        222464, 217486,
      ]);
      // The provider's bookkeeping prefix is stripped on the way out.
      expect(result.success.map((t) => t.competition_name)).toEqual([
        "3de Afdeling Voetb Vl A",
        "Gewestelijk U13 BJ",
      ]);

      const first = result.success[0]!;
      expect(first.entries).toHaveLength(2);
      expect(first.entries[0]?.team_name).toBe("KCVV Elewijt");
      expect(first.entries[0]?.position).toBe(1);
      expect(first.entries[0]?.points).toBe(48);
      expect(first.entries[0]?.team_logo).toBe(
        "https://cdn.example.com/extra_groot/200.png",
      );
      // Contract boundary: validate transform output against api-contract schema
      for (const table of result.success) {
        expect(() => S.decodeUnknownSync(RankingTable)(table)).not.toThrow();
        for (const entry of table.entries) {
          expect(() => S.decodeUnknownSync(RankingEntry)(entry)).not.toThrow();
        }
      }
    }
  });

  it("accepts LEAGUE as a synonym for OFFICIAL", async () => {
    // `resolveCompetitionType` treats both as league play. A feed that filed a
    // poule as LEAGUE must not empty the klassement club-wide.
    const asLeague = [
      {
        id: 222464,
        name: "Voetbal : Voetbal Vlaanderen - 3de Afdeling Voetb Vl A",
        type: "LEAGUE",
        teams: [rawRankingEntry(2, 1, 20, 200, "KCVV Elewijt", 48)],
      },
    ];
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => asLeague,
    });

    const result = await runService((svc) => svc.getRanking(1));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success).toHaveLength(1);
      expect(result.success[0]?.competition_id).toBe(222464);
    }
  });

  it("returns no table when only CUP and FRIENDLY competitions have rows", async () => {
    const cupAndFriendlyOnly = rawRankingCompetitions.filter(
      (c) => c.type !== "OFFICIAL",
    );
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => cupAndFriendlyOnly,
    });

    const result = await runService((svc) => svc.getRanking(1));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success).toHaveLength(0);
    }
  });

  it("returns empty array when no competitions have teams", async () => {
    const noTeams = [
      { id: 222464, name: "Empty League", type: "OFFICIAL", teams: [] },
    ];
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => noTeams,
    });

    const result = await runService((svc) => svc.getRanking(1));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success).toHaveLength(0);
    }
  });

  it("filters invalid ranking entries and returns only valid ones", async () => {
    const invalidEntry = {
      id: 999,
      rank: 3,
      matchesPlayed: 10,
      wins: 5,
      draws: 2,
      losses: 3,
      goalsScored: 12,
      goalsConceded: 8,
      points: 17,
      team: null, // invalid — null team/club data
    };
    const mixedRanking = [
      {
        id: 222464,
        name: "Voetbal : Voetbal Vlaanderen - 3de Afdeling Voetb Vl A",
        type: "OFFICIAL",
        teams: [
          rawRankingEntry(2, 1, 20, 200, "KCVV Elewijt", 48),
          invalidEntry,
        ],
      },
    ];

    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => mixedRanking,
    });

    const result = await runService((svc) => svc.getRanking(1));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      // Should return only the valid entry, invalid one filtered out
      expect(result.success).toHaveLength(1);
      expect(result.success[0]?.entries).toHaveLength(1);
      expect(result.success[0]?.entries[0]?.team_name).toBe("KCVV Elewijt");
    }
  });

  it("logs invalid ranking entries against the competition they came from", async () => {
    const invalidEntry = {
      id: 999,
      rank: 3,
      team: null, // invalid
    };
    const mixedRanking = [
      {
        id: 222464,
        name: "Voetbal : Voetbal Vlaanderen - 3de Afdeling Voetb Vl A",
        type: "OFFICIAL",
        teams: [
          rawRankingEntry(2, 1, 20, 200, "KCVV Elewijt", 48),
          invalidEntry,
        ],
      },
    ];

    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => mixedRanking,
    });

    const messages: string[] = [];
    const TestLogger = Logger.make(({ message }) => {
      messages.push(String(message));
    });

    await Effect.runPromise(
      Effect.gen(function* () {
        const svc = yield* PsdService;
        return yield* svc.getRanking(1);
      }).pipe(
        Effect.provide(PsdServiceLive),
        Effect.provide(PsdGateService.layerMemory()),
        Effect.provide(makeEnvLayer()),
        Effect.provide(Layer.succeed(KvCacheService, cacheMock)),
        Effect.provide(Layer.succeed(SanityProjection, makeSanityMock())),
        Effect.provide(Logger.layer([TestLogger])),
      ),
    );

    expect(
      messages.some(
        (m) =>
          m.includes("competition 222464") &&
          m.includes("filtered") &&
          m.includes("IDs: [999]"),
      ),
    ).toBe(true);
  });

  it("skips a table whose entries are all invalid and keeps the rest", async () => {
    const oneRotten = [
      {
        id: 222464,
        name: "Voetbal : Voetbal Vlaanderen - 3de Afdeling Voetb Vl A",
        type: "OFFICIAL",
        teams: [
          { id: 1, rank: 1, team: null }, // invalid
          { id: 2, rank: 2, team: null }, // invalid
        ],
      },
      {
        id: 217486,
        name: "Voetbal : Voetbal Vlaanderen - Gewestelijk U13 BJ",
        type: "OFFICIAL",
        teams: [rawRankingEntry(5, 1, 50, 500, "Spring Poule FC", 12)],
      },
    ];

    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => oneRotten,
    });

    const result = await runService((svc) => svc.getRanking(1));

    // A table nobody can decode drops out; the sibling still renders. The
    // handler is what turns "no table at all" into a 404.
    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success).toHaveLength(1);
      expect(result.success[0]?.competition_id).toBe(217486);
    }
  });
});

describe("PsdService.getMatchDetail", () => {
  it("maps LEAGUE competitionType string to 'Competitie'", async () => {
    const leagueDetailResponse = {
      general: {
        ...rawDetailResponse.general,
        competitionType: { id: 1, name: null, type: "LEAGUE" },
      },
    };
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => leagueDetailResponse,
      text: async () => JSON.stringify(leagueDetailResponse),
    });

    const result = await runService((svc) => svc.getMatchDetail(99));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.competition).toBe("Competitie");
    }
  });

  it("returns normalized MatchDetail from mocked HTTP response", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => rawDetailResponse,
      text: async () => JSON.stringify(rawDetailResponse),
    });

    const result = await runService((svc) => svc.getMatchDetail(99));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.id).toBe(99);
      expect(result.success.hasReport).toBe(true);
      expect(result.success.status).toBe("finished");
      expect(result.success.home_team.score).toBe(2);
      // Contract boundary: validate transform output against api-contract schema
      expect(() =>
        S.decodeUnknownSync(MatchDetail)(result.success),
      ).not.toThrow();
    }
  });

  it("fails with UpstreamUnavailableError when match detail fetch returns HTTP 500", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
    });

    const result = await runService((svc) => svc.getMatchDetail(99));

    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("UpstreamUnavailable");
      expect((result.failure as UpstreamUnavailableError).status).toBe(500);
    }
  });

  // PSD's not-found signal for an unknown match id is an HTTP 200 with a
  // zero-length body, not a 404 — observed directly against the live
  // upstream for three fresh ids (see PR description). This must become
  // ResourceNotFound so `/wedstrijd/<unknown-id>` reaches the site's 404
  // page instead of the 500/BadGateway page.
  it("classifies an empty response body as ResourceNotFoundError (unknown match)", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: async () => "",
      json: async () => {
        throw new Error(
          "the empty-body path must read text(), not json() — an empty body makes json() throw and gives no way to tell it apart from a malformed one",
        );
      },
    });

    const result = await runService((svc) => svc.getMatchDetail(919191919));

    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("ResourceNotFound");
      expect((result.failure as ResourceNotFoundError).resourceType).toBe(
        "match",
      );
      expect((result.failure as ResourceNotFoundError).resourceId).toBe(
        919191919,
      );
    }
  });

  // Distinguishing test (required by the AC): a genuinely broken upstream
  // payload must NOT be swept into the same not-found bucket as an empty
  // body. A later change that widens the empty check into a catch-all would
  // fail this test.
  it("still classifies a non-empty unparseable body as UpstreamDecodeError", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: async () => "{not valid json",
      json: async () => {
        throw new SyntaxError("Unexpected token o in JSON at position 1");
      },
    });

    const result = await runService((svc) => svc.getMatchDetail(99));

    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("UpstreamDecode");
      expect((result.failure as UpstreamDecodeError).message).toBe(
        "Failed to parse JSON",
      );
    }
  });

  it("still classifies a non-empty body that fails the schema as UpstreamDecodeError", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ not: "a match detail shape" }),
      json: async () => ({ not: "a match detail shape" }),
    });

    const result = await runService((svc) => svc.getMatchDetail(99));

    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("UpstreamDecode");
      expect((result.failure as UpstreamDecodeError).message).toBe(
        "Schema validation failed",
      );
    }
  });
});

describe("PsdService.getMatchDetail — status/score backfill from season list", () => {
  // A preview-shaped `/info` payload: match played, but the report hasn't
  // populated yet — null goals ⇒ status derived as "scheduled".
  const previewDetailResponse = {
    general: {
      id: 99,
      date: "2025-01-15 15:00",
      homeClub: { id: 123, name: "KCVV Elewijt" },
      awayClub: { id: 456, name: "Opponent FC" },
      goalsHomeTeam: null,
      goalsAwayTeam: null,
      competitionType: { id: 1, name: "3de Nationale", type: "LEAGUE" },
      viewGameReport: false,
      status: 0,
    },
  };

  // KV mock seeding a populated match-team index (12h cache-hit → no fan-out).
  const indexKvMock = (entry: Record<string, unknown>): KvCacheInterface => ({
    get: kvGetFrom({
      "psd:teams-by-id": "{}",
      "psd:match-team-index:v5": JSON.stringify({
        "99": { hideScores: false, ...entry },
      }),
      "psd:competition-labels": "{}",
    }),
    set: () => Effect.succeed(undefined),
    delete: () => Effect.succeed(undefined),
    durable: noopDurableKv,
  });

  it("backfills finished status + score when /info is still preview-shaped", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => previewDetailResponse,
      text: async () => JSON.stringify(previewDetailResponse),
    });

    const result = await runService((svc) => svc.getMatchDetail(99), {
      kvMock: indexKvMock({
        teamId: 1,
        competitionType: "league",
        status: "finished",
        homeScore: 3,
        awayScore: 1,
      }),
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.status).toBe("finished");
      expect(result.success.home_team.score).toBe(3);
      expect(result.success.away_team.score).toBe(1);
    }
  });

  it.each(["stopped", "postponed", "cancelled"] as const)(
    "backfills a %s status when /info still says scheduled",
    async (status) => {
      // A match abandoned in the 89' (#3464, 26 Sep 2026) carries STOP in the
      // season list while `/info` can still be preview-shaped — the page kept
      // saying VOORBESCHOUWING for a match that had been played.
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        ok: true,
        json: async () => previewDetailResponse,
        text: async () => JSON.stringify(previewDetailResponse),
      });

      const result = await runService((svc) => svc.getMatchDetail(99), {
        kvMock: indexKvMock({ teamId: 1, competitionType: "league", status }),
      });

      expect(result._tag).toBe("Success");
      if (result._tag === "Success") {
        expect(result.success.status).toBe(status);
        expect(result.success.home_team.score).toBeUndefined();
      }
    },
  );

  it("backfills a settled result over a non-settled /info (stopped, then ruled a forfeit)", async () => {
    const stoppedDetail = {
      general: { ...previewDetailResponse.general, status: 3 },
    };
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => stoppedDetail,
      text: async () => JSON.stringify(stoppedDetail),
    });

    const result = await runService((svc) => svc.getMatchDetail(99), {
      kvMock: indexKvMock({
        teamId: 1,
        competitionType: "league",
        status: "forfeited",
        homeScore: 0,
        awayScore: 5,
      }),
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.status).toBe("forfeited");
      expect(result.success.away_team.score).toBe(5);
    }
  });

  it("keeps a future /info preview when a stale index still says postponed", async () => {
    // The match was put back on the calendar under the same id; the index
    // (cached up to 12h) has not caught up yet.
    const futureDetail = {
      general: { ...previewDetailResponse.general, date: "2099-01-15 15:00" },
    };
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => futureDetail,
      text: async () => JSON.stringify(futureDetail),
    });

    const result = await runService((svc) => svc.getMatchDetail(99), {
      kvMock: indexKvMock({
        teamId: 1,
        competitionType: "league",
        status: "postponed",
      }),
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success")
      expect(result.success.status).toBe("scheduled");
  });

  it("does not downgrade a result /info already reports (forward-only)", async () => {
    // /info reports finished 2-0; a stale index still says "scheduled" — keep
    // the richer /info result rather than reverting to a preview.
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => rawDetailResponse, // finished 2-0
      text: async () => JSON.stringify(rawDetailResponse),
    });

    const result = await runService((svc) => svc.getMatchDetail(99), {
      kvMock: indexKvMock({
        teamId: 1,
        competitionType: "league",
        status: "scheduled",
      }),
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.status).toBe("finished");
      expect(result.success.home_team.score).toBe(2);
      expect(result.success.away_team.score).toBe(0);
    }
  });

  it("keeps /info scores when both are settled but the index score is stale", async () => {
    // /info reports finished 2-0; the index is settled too but with stale
    // scores (5-5). The forward-only guard (`!detailSettled`) must keep the
    // richer /info result and not overwrite it with the index's stale scores.
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => rawDetailResponse, // finished 2-0
      text: async () => JSON.stringify(rawDetailResponse),
    });

    const result = await runService((svc) => svc.getMatchDetail(99), {
      kvMock: indexKvMock({
        teamId: 1,
        competitionType: "league",
        status: "finished",
        homeScore: 5,
        awayScore: 5,
      }),
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.status).toBe("finished");
      expect(result.success.home_team.score).toBe(2);
      expect(result.success.away_team.score).toBe(0);
    }
  });

  it("leaves the preview untouched when the list is not yet settled", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => previewDetailResponse,
      text: async () => JSON.stringify(previewDetailResponse),
    });

    const result = await runService((svc) => svc.getMatchDetail(99), {
      kvMock: indexKvMock({
        teamId: 1,
        competitionType: "league",
        status: "scheduled",
      }),
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.status).toBe("scheduled");
      expect(result.success.home_team.score).toBeUndefined();
      // Enrichment still applies (team id + competition type).
      expect(result.success.kcvv_team_id).toBe(1);
      expect(result.success.competitionType).toBe("league");
    }
  });
});

const rawDetailWithGoal = {
  general: {
    id: 123,
    date: "2025-03-15 15:00",
    homeClub: { id: 100, name: "KCVV Elewijt" },
    awayClub: { id: 200, name: "Opponent FC" },
    goalsHomeTeam: 1,
    goalsAwayTeam: 0,
    competitionType: "3de Nationale",
    viewGameReport: false,
    status: 0,
  },
  events: [
    {
      action: { type: "GOAL", subtype: null, id: 10 },
      minute: 23,
      playerId: 55,
      playerName: "De Smet",
      clubId: 100,
    },
  ],
};

describe("PsdService.getMatchDetail - events", () => {
  it("includes normalized goal event from PSD events array", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => rawDetailWithGoal,
      text: async () => JSON.stringify(rawDetailWithGoal),
    });

    const result = await runService((svc) => svc.getMatchDetail(123));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.events).toHaveLength(1);
      expect(result.success.events![0]?.type).toBe("goal");
      expect(result.success.events![0]?.minute).toBe(23);
      expect(result.success.events![0]?.team).toBe("home");
      expect(result.success.events![0]?.player).toBe("De Smet");
      expect(result.success.events![0]?.id).toBe(10);
    }
  });

  it("assigns team='away' when clubId matches awayClub", async () => {
    const awayGoal = {
      ...rawDetailWithGoal,
      events: [
        {
          action: { type: "GOAL", subtype: null, id: 11 },
          minute: 60,
          playerId: 77,
          playerName: "Jansen",
          clubId: 200,
        },
      ],
    };
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => awayGoal,
      text: async () => JSON.stringify(awayGoal),
    });

    const result = await runService((svc) => svc.getMatchDetail(123));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.events![0]?.team).toBe("away");
    }
  });

  it("marks isPenalty=true for penalty goal", async () => {
    const penaltyGoal = {
      ...rawDetailWithGoal,
      events: [
        {
          action: { type: "GOAL", subtype: "penalty", id: 12 },
          minute: 45,
          playerName: "Martens",
          clubId: 100,
        },
      ],
    };
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => penaltyGoal,
      text: async () => JSON.stringify(penaltyGoal),
    });

    const result = await runService((svc) => svc.getMatchDetail(123));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.events![0]?.isPenalty).toBe(true);
      expect(result.success.events![0]?.isOwnGoal).toBe(false);
    }
  });

  it("marks isOwnGoal=true for own goal", async () => {
    const ownGoal = {
      ...rawDetailWithGoal,
      events: [
        {
          action: { type: "GOAL", subtype: "own_goal", id: 13 },
          minute: 72,
          playerName: "Pieters",
          clubId: 200,
        },
      ],
    };
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => ownGoal,
      text: async () => JSON.stringify(ownGoal),
    });

    const result = await runService((svc) => svc.getMatchDetail(123));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.events![0]?.isOwnGoal).toBe(true);
      expect(result.success.events![0]?.isPenalty).toBe(false);
    }
  });

  it("transforms yellow card event", async () => {
    const yellowCard = {
      ...rawDetailWithGoal,
      events: [
        {
          action: { type: "CARD", subtype: "yellow", id: 20 },
          minute: 35,
          playerName: "Claes",
          clubId: 100,
        },
      ],
    };
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => yellowCard,
      text: async () => JSON.stringify(yellowCard),
    });

    const result = await runService((svc) => svc.getMatchDetail(123));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.events![0]?.type).toBe("yellow_card");
      expect(result.success.events![0]?.minute).toBe(35);
      expect(result.success.events![0]?.player).toBe("Claes");
    }
  });

  it("transforms red card event (direct red)", async () => {
    const redCard = {
      ...rawDetailWithGoal,
      events: [
        {
          action: { type: "CARD", subtype: "red", id: 21 },
          minute: 80,
          playerName: "Dubois",
          clubId: 200,
        },
      ],
    };
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => redCard,
      text: async () => JSON.stringify(redCard),
    });

    const result = await runService((svc) => svc.getMatchDetail(123));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.events![0]?.type).toBe("red_card");
      expect(result.success.events![0]?.team).toBe("away");
    }
  });

  it("transforms double-yellow (tweede geel) as second_yellow", async () => {
    // #1908: previously collapsed into `red_card`. Phase 6.B distinguishes
    // the 2nd-yellow path so UI surfaces can ship a stacked yellow+red glyph
    // and read it as a different in-match moment than a direct red.
    const doubleYellow = {
      ...rawDetailWithGoal,
      events: [
        {
          action: { type: "CARD", subtype: "tweedegeel", id: 22 },
          minute: 88,
          playerName: "Vermeersch",
          clubId: 100,
        },
      ],
    };
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => doubleYellow,
      text: async () => JSON.stringify(doubleYellow),
    });

    const result = await runService((svc) => svc.getMatchDetail(123));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.events![0]?.type).toBe("second_yellow");
    }
  });

  it("transforms substitution event with playerOut", async () => {
    const substitution = {
      ...rawDetailWithGoal,
      events: [
        {
          action: { type: "SUBSTITUTION", subtype: null, id: 30 },
          minute: 65,
          playerName: "Goossens",
          clubId: 100,
        },
      ],
    };
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => substitution,
      text: async () => JSON.stringify(substitution),
    });

    const result = await runService((svc) => svc.getMatchDetail(123));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.events![0]?.type).toBe("substitution");
      expect(result.success.events![0]?.playerOut).toBe("Goossens");
      expect(result.success.events![0]?.minute).toBe(65);
    }
  });

  it("skips events with unknown action type", async () => {
    const unknownEvent = {
      ...rawDetailWithGoal,
      events: [
        {
          action: { type: "UNKNOWN_ACTION", subtype: null, id: 99 },
          minute: 50,
          playerName: "Mystery",
          clubId: 100,
        },
      ],
    };
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => unknownEvent,
      text: async () => JSON.stringify(unknownEvent),
    });

    const result = await runService((svc) => svc.getMatchDetail(123));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.events).toBeUndefined();
    }
  });

  it("returns undefined events when PSD provides no events", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => rawDetailResponse,
      text: async () => JSON.stringify(rawDetailResponse),
    });

    const result = await runService((svc) => svc.getMatchDetail(99));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.events).toBeUndefined();
    }
  });

  it("validates MatchDetail with events against api-contract schema", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => rawDetailWithGoal,
      text: async () => JSON.stringify(rawDetailWithGoal),
    });

    const result = await runService((svc) => svc.getMatchDetail(123));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(() =>
        S.decodeUnknownSync(MatchDetail)(result.success),
      ).not.toThrow();
    }
  });
});

describe("PsdService.getMatchDetail - resilient decoding", () => {
  it("filters out invalid lineup players and passes valid ones through", async () => {
    const responseWithBadLineup = {
      general: rawDetailResponse.general,
      lineup: {
        home: [
          { playerName: "De Smet", number: 9, status: "basis" }, // valid
          { number: 10, status: "basis" }, // invalid — missing required playerName
        ],
        away: [],
      },
    };
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => responseWithBadLineup,
      text: async () => JSON.stringify(responseWithBadLineup),
    });

    const result = await runService((svc) => svc.getMatchDetail(99));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.lineup?.home).toHaveLength(1);
      expect(result.success.lineup?.home[0]?.name).toBe("De Smet");
    }
  });

  it("filters out invalid events and passes valid ones through", async () => {
    const responseWithBadEvent = {
      ...rawDetailWithGoal,
      events: [
        {
          action: { type: "GOAL", subtype: null, id: 10 },
          minute: 23,
          playerId: 55,
          playerName: "De Smet",
          clubId: 100,
        }, // valid
        { minute: 40, playerName: "Unknown" }, // invalid — missing required action field
      ],
    };
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => responseWithBadEvent,
      text: async () => JSON.stringify(responseWithBadEvent),
    });

    const result = await runService((svc) => svc.getMatchDetail(123));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.events).toHaveLength(1);
      expect(result.success.events![0]?.type).toBe("goal");
    }
  });

  it("handles null viewGameReport, lineup, and events for unplayed matches", async () => {
    const futureMatchResponse = {
      general: {
        ...rawDetailResponse.general,
        viewGameReport: null,
        goalsHomeTeam: null,
        goalsAwayTeam: null,
        status: 0,
      },
      lineup: null,
      substitutes: null,
      events: null,
    };
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => futureMatchResponse,
      text: async () => JSON.stringify(futureMatchResponse),
    });

    const result = await runService((svc) => svc.getMatchDetail(42));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.hasReport).toBe(false);
      expect(result.success.lineup).toBeUndefined();
      expect(result.success.events).toBeUndefined();
    }
  });
});

describe("PsdService.getPlayerStats", () => {
  const psdPlayerStatsResponse = {
    playerStatistics: [
      {
        gamesPlayed: 15,
        gamesWon: 10,
        gamesEqual: 3,
        gamesLost: 2,
        goals: 8,
        assists: 4,
        yellowCards: 2,
        redCards: 0,
        minutes: 1200,
        team: "KCVV Elewijt A",
      },
    ],
    gameReports: [],
    goals: [],
  };

  it("returns normalized PlayerSeasonStats from PSD response", async () => {
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: true, json: async () => seasons })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => psdPlayerStatsResponse,
        text: async () => JSON.stringify(psdPlayerStatsResponse),
      });

    const result = await runService((svc) => svc.getPlayerStats(42));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.memberId).toBe(42);
      expect(result.success.teams).toHaveLength(1);
      expect(result.success.teams[0]?.team).toBe("KCVV Elewijt A");
      expect(result.success.teams[0]?.gamesPlayed).toBe(15);
      expect(result.success.teams[0]?.goals).toBe(8);
      expect(result.success.teams[0]?.assists).toBe(4);
      expect(result.success.teams[0]?.minutes).toBe(1200);
    }
  });

  it("formats season dates as ddMMyyyy in PSD API URL", async () => {
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: true, json: async () => seasons })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => psdPlayerStatsResponse,
        text: async () => JSON.stringify(psdPlayerStatsResponse),
      });

    await runService((svc) => svc.getPlayerStats(42));

    const secondCall = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[1];
    const url = secondCall?.[0] as string;
    expect(url).toContain("/statistics/player/42/from/");
    // Verify ddMMyyyy format (8 digits)
    const dateMatch = url.match(/\/from\/(\d{8})\/to\/(\d{8})/);
    expect(dateMatch).not.toBeNull();
  });

  it("returns empty teams when playerStatistics is empty", async () => {
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: true, json: async () => seasons })
      .mockResolvedValueOnce({
        ok: true,
        text: async () => JSON.stringify({ playerStatistics: [] }),
      });

    const result = await runService((svc) => svc.getPlayerStats(42));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.memberId).toBe(42);
      expect(result.success.teams).toHaveLength(0);
    }
  });

  it("handles null team name gracefully", async () => {
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: true, json: async () => seasons })
      .mockResolvedValueOnce({
        ok: true,
        text: async () =>
          JSON.stringify({
            playerStatistics: [
              {
                ...psdPlayerStatsResponse.playerStatistics[0],
                team: null,
              },
            ],
          }),
      });

    const result = await runService((svc) => svc.getPlayerStats(42));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.teams[0]?.team).toBe("Unknown");
    }
  });

  it("propagates 404 as ResourceNotFoundError", async () => {
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: true, json: async () => seasons })
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: "Not Found",
      });

    const result = await runService((svc) => svc.getPlayerStats(99999));

    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("ResourceNotFound");
    }
  });
});

describe("PsdService.getMatchDetail - competition/team enrichment", () => {
  it("enriches kcvv_team_id + kcvv_team_label + competitionType from a cached index", async () => {
    const idx = {
      "123": {
        teamId: 1,
        competitionType: "league",
        status: "scheduled",
        hideScores: false,
      },
    };
    const kvMock: KvCacheInterface = {
      get: kvGetFrom({
        "psd:teams-by-id": JSON.stringify({
          "1": { name: "Eerste Elftallen A", age: "A" },
        }),
        "psd:match-team-index:v5": JSON.stringify(idx),
      }),
      set: () => Effect.succeed(undefined),
      delete: () => Effect.succeed(undefined),
      durable: noopDurableKv,
    };
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => rawDetailWithGoal,
      text: async () => JSON.stringify(rawDetailWithGoal),
    });

    const result = await runService((svc) => svc.getMatchDetail(123), {
      kvMock,
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.kcvv_team_id).toBe(1);
      expect(result.success.competitionType).toBe("league");
      // The match page names the KCVV team that plays (#3705).
      expect(result.success.kcvv_team_label).toBe("A-Ploeg");
      expect(isPartialFanout(result.success)).toBe(false);
    }
  });

  it("tags the detail partial when /teams fails, so the label heals soon (#3705)", async () => {
    const kvMock: KvCacheInterface = {
      get: (key: string) =>
        Effect.succeed(
          key === "psd:match-team-index:v5"
            ? JSON.stringify({
                "123": {
                  teamId: 1,
                  competitionType: "league",
                  status: "scheduled",
                  hideScores: false,
                },
              })
            : null, // psd:teams-by-id → miss → /teams fetch
        ),
      set: () => Effect.succeed(undefined),
      delete: () => Effect.succeed(undefined),
      durable: noopDurableKv,
    };
    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
      async (url: string) =>
        url.endsWith("/teams")
          ? { ok: false, status: 503, statusText: "Unavailable" }
          : {
              ok: true,
              json: async () => rawDetailWithGoal,
              text: async () => JSON.stringify(rawDetailWithGoal),
            },
    );

    const result = await runService((svc) => svc.getMatchDetail(123), {
      kvMock,
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.kcvv_team_id).toBe(1);
      expect(result.success.kcvv_team_label).toBeUndefined();
      expect(isPartialFanout(result.success)).toBe(true);
    }
  });

  it("leaves the detail unchanged when the match is absent from the index", async () => {
    // Default cacheMock seeds the index as "{}" → no entry for 123.
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => rawDetailWithGoal,
      text: async () => JSON.stringify(rawDetailWithGoal),
    });

    const result = await runService((svc) => svc.getMatchDetail(123));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.kcvv_team_id).toBeUndefined();
      expect(result.success.kcvv_team_label).toBeUndefined();
      expect(result.success.competitionType).toBeUndefined();
    }
  });

  it("builds the index from season games (OFFICIAL → league) when uncached", async () => {
    const officialGame123 = {
      id: 123,
      status: 0,
      date: "2025-03-15 15:00",
      time: "15:00",
      homeClub: { id: 1235, name: "KCVV Elewijt" },
      awayClub: { id: 200, name: "Opponent FC" },
      goalsHomeTeam: 1,
      goalsAwayTeam: 0,
      competitionType: { id: 1, name: null, type: "OFFICIAL" },
    };
    const kvMock: KvCacheInterface = {
      // psd:match-team-index is absent → null → force a build
      get: kvGetFrom({
        "psd:teams-by-id": "{}",
        "psd:current-season-id": JSON.stringify(seasons[0]),
        "psd:competition-labels": "{}",
      }),
      set: () => Effect.succeed(undefined),
      delete: () => Effect.succeed(undefined),
      durable: noopDurableKv,
    };
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => rawDetailWithGoal,
        text: async () => JSON.stringify(rawDetailWithGoal),
      }) // /info
      .mockResolvedValueOnce({
        ok: true,
        json: async () => rawTeams,
        text: async () => JSON.stringify(rawTeams),
      }) // /teams
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ content: [officialGame123] }),
        text: async () => JSON.stringify({ content: [officialGame123] }),
      }) // team 1 season games
      .mockResolvedValueOnce({ ok: true, json: async () => ({ content: [] }) }); // team 23 season games

    const result = await runService((svc) => svc.getMatchDetail(123), {
      kvMock,
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.kcvv_team_id).toBe(1);
      expect(result.success.competitionType).toBe("league");
      expect(result.success.kcvv_team_label).toBeUndefined();
    }
  });
});

describe("PsdService.getMatchDetail — venue (#2491)", () => {
  // `is_home` has no club context of its own on the `/info` response — it is
  // resolved from the match-team index the same way `kcvv_team_id` is, so
  // these tests drive it through the same cached-index shape the
  // "competition/team enrichment" tests above use.
  const indexEntry = (isHome: boolean | undefined) => ({
    "123": {
      teamId: 1,
      competitionType: "league",
      status: "scheduled",
      hideScores: false,
      isHome,
    },
  });
  const kvMockFor = (isHome: boolean | undefined): KvCacheInterface => ({
    get: kvGetFrom({
      "psd:teams-by-id": "{}",
      "psd:match-team-index:v5": JSON.stringify(indexEntry(isHome)),
    }),
    set: () => Effect.succeed(undefined),
    delete: () => Effect.succeed(undefined),
    durable: noopDurableKv,
  });

  it("stamps the club's own ground for a home fixture (is_home: true)", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => rawDetailWithGoal,
      text: async () => JSON.stringify(rawDetailWithGoal),
    });

    const result = await runService((svc) => svc.getMatchDetail(123), {
      kvMock: kvMockFor(true),
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.venue).toBe(CLUB_VENUE);
    }
  });

  it("carries no venue for an away fixture (is_home: false)", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => rawDetailWithGoal,
      text: async () => JSON.stringify(rawDetailWithGoal),
    });

    const result = await runService((svc) => svc.getMatchDetail(123), {
      kvMock: kvMockFor(false),
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.venue).toBeUndefined();
    }
  });

  it("carries no venue when is_home is unresolved — never treated as home", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => rawDetailWithGoal,
      text: async () => JSON.stringify(rawDetailWithGoal),
    });

    const result = await runService((svc) => svc.getMatchDetail(123), {
      kvMock: kvMockFor(undefined),
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.venue).toBeUndefined();
    }
  });

  // Pins the keeper-marker fix from the #2491 review round: `is_home` feeds
  // `resolveVenue` internally but must NEVER reach the returned
  // `MatchDetail`, home or away — `page.tsx`'s `kcvvSide` (and so
  // `enrichLineupWithKeeperFlag`'s Sanity-vs-jersey-#1 choice) and
  // `toHeroMatchData`'s crest side both key off `match.is_home`, and on
  // `main` it is always absent for a `MatchDetail`. A venue ticket must not
  // change who gets a keeper badge.
  it("never exposes is_home on the returned MatchDetail, whichever way it resolved", async () => {
    for (const isHome of [true, false, undefined]) {
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        ok: true,
        json: async () => rawDetailWithGoal,
        text: async () => JSON.stringify(rawDetailWithGoal),
      });

      const result = await runService((svc) => svc.getMatchDetail(123), {
        kvMock: kvMockFor(isHome),
      });

      expect(result._tag).toBe("Success");
      if (result._tag === "Success") {
        expect(result.success).not.toHaveProperty("is_home");
      }
    }
  });

  it("carries no venue when the match is absent from the index", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => rawDetailWithGoal,
      text: async () => JSON.stringify(rawDetailWithGoal),
    });

    const result = await runService((svc) => svc.getMatchDetail(123));

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.venue).toBeUndefined();
    }
  });

  // The guard #2491 must not bypass: a pitch-reservation placeholder never
  // claims the venue, even when `is_home` resolves true (#2696/#2802 review).
  it("never claims the ground for a pitch-reservation placeholder, even when is_home resolves true", async () => {
    const selfMatchDetail = {
      general: {
        ...rawDetailWithGoal.general,
        homeClub: { id: 1235, name: "KCVV Elewijt" },
        awayClub: { id: 1235, name: "KCVV Elewijt" },
      },
    };
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => selfMatchDetail,
      text: async () => JSON.stringify(selfMatchDetail),
    });

    const result = await runService((svc) => svc.getMatchDetail(123), {
      kvMock: kvMockFor(true),
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.is_placeholder).toBe(true);
      expect(result.success.venue).toBeUndefined();
    }
  });

  it("derives is_home and venue end-to-end when the index is built from season games (homeTeamId === teamId)", async () => {
    const officialGame123 = {
      id: 123,
      status: 0,
      date: "2025-03-15 15:00",
      teamId: 1,
      homeTeamId: 1,
      homeClub: { id: 1235, name: "KCVV Elewijt" },
      awayClub: { id: 200, name: "Opponent FC" },
      goalsHomeTeam: 1,
      goalsAwayTeam: 0,
      competitionType: { id: 1, name: null, type: "OFFICIAL" },
    };
    const kvMock: KvCacheInterface = {
      // psd:match-team-index is absent → null → force a build
      get: kvGetFrom({
        "psd:teams-by-id": "{}",
        "psd:current-season-id": JSON.stringify(seasons[0]),
        "psd:competition-labels": "{}",
      }),
      set: () => Effect.succeed(undefined),
      delete: () => Effect.succeed(undefined),
      durable: noopDurableKv,
    };
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => rawDetailWithGoal,
        text: async () => JSON.stringify(rawDetailWithGoal),
      }) // /info
      .mockResolvedValueOnce({
        ok: true,
        json: async () => rawTeams,
        text: async () => JSON.stringify(rawTeams),
      }) // /teams
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ content: [officialGame123] }),
        text: async () => JSON.stringify({ content: [officialGame123] }),
      }) // team 1 season games
      .mockResolvedValueOnce({ ok: true, json: async () => ({ content: [] }) }); // team 23 season games

    const result = await runService((svc) => svc.getMatchDetail(123), {
      kvMock,
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.venue).toBe(CLUB_VENUE);
      expect(result.success).not.toHaveProperty("is_home");
    }
  });

  // #2491 review: the season-games row PSD sent carries `homeTeamId` but
  // omits `teamId` outright (PsdGame declares it optional) — exactly the
  // shape `getTeamMatches`/`getNextMatches` normalise to the queried team
  // before ever calling `transformPsdGame` (`game.teamId ?? teamId`/
  // `team.id`). The index build used to read the raw, still-`undefined`
  // `game.teamId`, fall through to the `ownClubId` branch, and — with only
  // one game in team 1's season here — find `ownClubId` unresolved too:
  // the same fixture would show a venue on `/kalender` (via the
  // normalising list path) and none on `/wedstrijd/{id}` (via the
  // un-normalised index). Both paths must agree.
  it("normalises a season-games row's missing teamId to the queried team, same as every list path", async () => {
    const gameMissingTeamId = {
      id: 123,
      status: 0,
      date: "2025-03-15 15:00",
      // No `teamId` — only `homeTeamId`, matching team 1's own id.
      homeTeamId: 1,
      homeClub: { id: 1235, name: "KCVV Elewijt" },
      awayClub: { id: 200, name: "Opponent FC" },
      goalsHomeTeam: 1,
      goalsAwayTeam: 0,
      competitionType: { id: 1, name: null, type: "OFFICIAL" },
    };
    const kvMock: KvCacheInterface = {
      // psd:match-team-index is absent → null → force a build
      get: kvGetFrom({
        "psd:teams-by-id": "{}",
        "psd:current-season-id": JSON.stringify(seasons[0]),
        "psd:competition-labels": "{}",
      }),
      set: () => Effect.succeed(undefined),
      delete: () => Effect.succeed(undefined),
      durable: noopDurableKv,
    };
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => rawDetailWithGoal,
        text: async () => JSON.stringify(rawDetailWithGoal),
      }) // /info
      .mockResolvedValueOnce({
        ok: true,
        json: async () => rawTeams,
        text: async () => JSON.stringify(rawTeams),
      }) // /teams
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ content: [gameMissingTeamId] }),
        text: async () => JSON.stringify({ content: [gameMissingTeamId] }),
      }) // team 1 season games — a single game, so deriveOwnClubId can't resolve either
      .mockResolvedValueOnce({ ok: true, json: async () => ({ content: [] }) }); // team 23 season games

    const result = await runService((svc) => svc.getMatchDetail(123), {
      kvMock,
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.venue).toBe(CLUB_VENUE);
    }
  });
});

// ─── Youth score gate (#3428) ────────────────────────────────────────────────
// U6–U13 matches carry no score on any endpoint; U14 and up keep theirs. The
// band comes from `/teams` (`getTeamAges`, cached) or the team in hand.
describe("PsdService — youth score gate (#3428)", () => {
  const kvWithAges = (
    ages: Record<string, string>,
    extra: Record<string, string> = {},
  ): KvCacheInterface => ({
    get: kvGetFrom({
      "psd:teams-by-id": JSON.stringify(
        Object.fromEntries(
          Object.entries(ages).map(([id, age]) => [
            id,
            { name: `KCVV ${age}`, age },
          ]),
        ),
      ),
      "psd:competition-labels": extra["psd:competition-labels"] ?? "{}",
      "psd:match-team-index:v5": extra["psd:match-team-index:v5"] ?? "{}",
    }),
    set: () => Effect.succeed(undefined),
    delete: () => Effect.succeed(undefined),
    durable: noopDurableKv,
  });

  const teamMatches = async (age: string) => {
    (global.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: true, json: async () => seasons })
      .mockResolvedValueOnce({ ok: true, json: async () => rawMatchList });
    const result = await runService((svc) => svc.getTeamMatches(1), {
      kvMock: kvWithAges({ "1": age }),
    });
    if (result._tag !== "Success") throw new Error("expected Right");
    return result.success;
  };

  it("team matches: a U13 team's finished match has no score and stays finished", async () => {
    const [match] = await teamMatches("U13");
    expect(match?.status).toBe("finished");
    expect(match && "score" in match.home_team).toBe(false);
    expect(match && "score" in match.away_team).toBe(false);
    expect(() => S.decodeUnknownSync(Match)(match)).not.toThrow();
  });

  it("team matches: a U14 team keeps its score", async () => {
    const [match] = await teamMatches("U14");
    expect(match?.home_team.score).toBe(3);
    expect(match?.away_team.score).toBe(1);
  });

  it("matches window: gates on the team's own band", async () => {
    const today = new Date().toLocaleDateString("en-CA", {
      timeZone: "Europe/Brussels",
    });
    const playedToday = {
      content: [
        { ...rawMatchList.content[0], date: `${today} 00:00`, time: "00:01" },
      ],
    };
    const teams = [{ ...rawTeams[0], age: "U10" }];
    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
      (url: string) =>
        Promise.resolve({
          ok: true,
          json: async () => {
            if (url.includes("/games/team/")) return playedToday;
            return url.includes("/seasons") ? seasons : teams;
          },
        }),
    );

    const result = await runFanout((svc) => svc.getMatchesWindow());

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success).toHaveLength(1);
      expect(result.success[0]?.status).toBe("finished");
      expect(result.success[0]?.home_team.score).toBeUndefined();
    }
  });

  it("match detail: strips a U10 match's score and goal events, keeps the rest", async () => {
    // Sanity check: the fixture really carries a goal before the gate.
    expect(rawDetailWithGoal.events[0]?.action.type).toBe("GOAL");
    const detail = rawDetailWithGoal;
    const index = JSON.stringify({
      "123": {
        teamId: 1,
        competitionType: "league",
        status: "finished",
        hideScores: true,
      },
    });
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => detail,
      text: async () => JSON.stringify(detail),
    });

    const result = await runService((svc) => svc.getMatchDetail(123), {
      kvMock: kvWithAges({ "1": "U10" }, { "psd:match-team-index:v5": index }),
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success") {
      expect(result.success.status).toBe("finished");
      expect(result.success.kcvv_team_id).toBe(1);
      expect("score" in result.success.home_team).toBe(false);
      expect("score" in result.success.away_team).toBe(false);
      expect(result.success.events?.some((e) => e.type === "goal")).toBeFalsy();
      expect(() =>
        S.decodeUnknownSync(MatchDetail)(result.success),
      ).not.toThrow();
    }
  });

  it("match detail: shows the score when the match is missing from the index", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => rawDetailResponse,
      text: async () => JSON.stringify(rawDetailResponse),
    });

    const result = await runService((svc) => svc.getMatchDetail(99), {
      kvMock: kvWithAges({ "1": "U10" }),
    });

    expect(result._tag).toBe("Success");
    if (result._tag === "Success")
      expect(result.success.home_team.score).toBe(2);
  });

  it("match detail: fails closed while the match-team index is unknown", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => rawDetailWithGoal,
      text: async () => JSON.stringify(rawDetailWithGoal),
    });

    const result = await runService((svc) => svc.getMatchDetail(123), {
      kvMock: kvWithAges({}, { "psd:match-team-index:v5": "null" }),
    });

    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("UpstreamUnavailable");
    }
  });

  it("match detail: one failed team fetch leaves the index unknown, never partial", async () => {
    const sets: Array<[string, string]> = [];
    const kv = kvWithAges({});
    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
      (url: string) =>
        Promise.resolve(
          url.includes("/games/team/")
            ? { ok: false, status: 503, json: async () => ({}) }
            : {
                ok: true,
                json: async () => {
                  if (url.includes("/seasons")) return seasons;
                  return url.includes("/teams") ? rawTeams : rawDetailWithGoal;
                },
                text: async () => JSON.stringify(rawDetailWithGoal),
              },
        ),
    );

    const result = await runService((svc) => svc.getMatchDetail(123), {
      kvMock: {
        ...kv,
        get: (key: string) =>
          key === "psd:match-team-index:v5"
            ? Effect.succeed(null)
            : kv.get(key),
        set: (key: string, value: string) =>
          Effect.sync(() => {
            sets.push([key, value]);
          }),
      },
    });

    expect(result._tag).toBe("Failure");
    expect(sets).toContainEqual(["psd:match-team-index:v5", "null"]);
  });
});

describe("PsdService — a KV value of the wrong shape is a miss (#3877)", () => {
  // Valid JSON that is not what the read expects: `JSON.parse` takes it, a
  // cast trusts it, and only a decode tells it from a good value.
  const validSeed: Record<string, string> = {
    "psd:competition-labels": "{}",
    "psd:teams-by-id": "{}",
    "psd:match-team-index:v5": "{}",
    "psd:current-season-id": JSON.stringify(seasons[0]),
  };

  const bodyFor = (url: string) => {
    if (url.includes("/competitions")) return [];
    if (url.endsWith("/teams")) return rawTeams;
    if (url.includes("/games/team/")) return { content: [] };
    return rawDetailWithGoal;
  };

  // Serves each PSD path from an empty-but-valid body and records the paths asked.
  const stubPsd = () => {
    const paths: string[] = [];
    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
      async (url: string) => {
        paths.push(url);
        const body = bodyFor(url);
        return {
          ok: true,
          json: async () => body,
          text: async () => JSON.stringify(body),
        };
      },
    );
    return paths;
  };

  const kvWith = (override: Record<string, string>): KvCacheInterface => ({
    get: kvGetFrom({ ...validSeed, ...override }),
    set: () => Effect.succeed(undefined),
    delete: () => Effect.succeed(undefined),
    durable: noopDurableKv,
  });

  it("refetches /competitions when a cached label is a number", async () => {
    const paths = stubPsd();

    const result = await runService((svc) => svc.getTeamMatches(1), {
      kvMock: kvWith({ "psd:competition-labels": '{"9":5}' }),
    });

    expect(result._tag).toBe("Success");
    expect(paths.some((p) => p.includes("/competitions"))).toBe(true);
  });

  it("refetches /teams when a cached team has no age", async () => {
    const paths = stubPsd();

    const result = await runService((svc) => svc.getMatchDetail(123), {
      kvMock: kvWith({
        "psd:teams-by-id": JSON.stringify({
          "1": { name: "Eerste Elftallen A" },
        }),
      }),
    });

    expect(result._tag).toBe("Success");
    expect(paths.some((p) => p.endsWith("/teams"))).toBe(true);
  });

  it("rebuilds the match-team index when a cached entry has no hideScores", async () => {
    const paths = stubPsd();

    const result = await runService((svc) => svc.getMatchDetail(123), {
      kvMock: kvWith({
        "psd:match-team-index:v5": JSON.stringify({
          "123": { teamId: 1, competitionType: "league", status: "finished" },
        }),
      }),
    });

    expect(result._tag).toBe("Success");
    expect(paths.some((p) => p.includes("/games/team/"))).toBe(true);
  });
});
