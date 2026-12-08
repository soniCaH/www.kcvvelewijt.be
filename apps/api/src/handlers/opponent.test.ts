import { describe, it, expect } from "vitest";
import { Effect, Layer } from "effect";
import type { OpponentHistory } from "@kcvv/api-contract";
import { getOpponentHistoryHandler, opponentHistoryTtl } from "./opponent";
import { TTL } from "../cache/kv-cache";
import { wireDate } from "../test-helpers/wire-date";
import { CACHE_VERSION } from "./matches";
import { PsdService, markPartial } from "../psd/service";
import type { PsdServiceInterface } from "../psd/service";
import { KvCacheService, type KvCacheInterface } from "../cache/kv-cache";
import { decodeCachedPartial } from "../test-helpers/cached-partial";
import { noopDurableKv } from "../test-helpers/kv-cache-mock";
import { PsdGateService } from "../psd/gate";
import { testEnvLayer } from "../test-helpers/env-layer";

const history: OpponentHistory = {
  opponent: { id: 456, name: "Opponent FC" },
  summary: {
    wins: 1,
    draws: 0,
    losses: 0,
    goalsFor: 2,
    goalsAgainst: 1,
  },
  matches: [],
} as unknown as OpponentHistory;

const storedFor = async (result: OpponentHistory) => {
  const store = new Map<string, string>();
  const cache: KvCacheInterface = {
    get: () => Effect.succeed(null),
    set: (k, v) => Effect.sync(() => void store.set(k, v)),
    delete: () => Effect.succeed(undefined),
    durable: noopDurableKv,
  };
  const service = {
    getOpponentHistory: () => Effect.succeed(result),
  } as unknown as PsdServiceInterface;
  await Effect.runPromise(
    getOpponentHistoryHandler(1, 456).pipe(
      Effect.provide(Layer.succeed(PsdService, service)),
      Effect.provide(Layer.succeed(KvCacheService, cache)),
      Effect.provide(PsdGateService.layerMemory()),
      Effect.provide(testEnvLayer),
    ),
  );
  const raw = store.get(`opponent:team:${CACHE_VERSION}:1:club:456`);
  return raw ? decodeCachedPartial(raw) : undefined;
};

describe("getOpponentHistoryHandler — partial history (#3489)", () => {
  it("a non-empty history with a failed season is stored flagged partial", async () => {
    expect((await storedFor(markPartial({ ...history }, true)))?.partial).toBe(
      true,
    );
  });

  it("a complete history keeps no partial flag", async () => {
    const stored = await storedFor({ ...history });
    expect(stored).toBeDefined();
    expect(stored).not.toHaveProperty("partial");
  });
});

describe("opponentHistoryTtl", () => {
  const now = new Date("2026-10-19T05:48:00.000Z").getTime();
  const H = 60 * 60 * 1000;
  const withMatches = (
    ...ms: [number, OpponentHistory["matches"][number]["status"]][]
  ): OpponentHistory =>
    ({
      ...history,
      matches: ms.map(([offset, status], i) => ({
        id: i + 1,
        date: wireDate(now + offset),
        time: "15:00",
        home_team: { id: 456, name: "Opponent FC" },
        away_team: { id: 123, name: "KCVV Elewijt" },
        status,
        competition: "LEAGUE",
      })),
    }) as OpponentHistory;

  it("refreshes at matchday cadence while a played match has no result yet", () => {
    // Erpe-Mere, 2026-10-19: the 18 Oct match still "Gepland" the morning after.
    expect(
      opponentHistoryTtl(
        withMatches([-15 * H, "scheduled"], [118 * 24 * H, "scheduled"]),
        now,
      ),
    ).toBe(TTL.MATCH_DETAIL_MATCHDAY);
  });

  it("does not refresh while a match is in play, only from kickoff + 2 h (#3669)", () => {
    const upcoming: [number, "scheduled"] = [118 * 24 * H, "scheduled"];
    for (const offset of [-1, -1 * H, -2 * H + 1]) {
      expect(
        opponentHistoryTtl(withMatches([offset, "scheduled"], upcoming), now),
      ).toBe(TTL.OPPONENT_HISTORY);
    }
    expect(
      opponentHistoryTtl(withMatches([-2 * H, "scheduled"], upcoming), now),
    ).toBe(TTL.MATCH_DETAIL_MATCHDAY);
    // The daily tier starts at kickoff + 48 h as before; in play it never does.
    expect(opponentHistoryTtl(withMatches([-48 * H, "scheduled"]), now)).toBe(
      TTL.MATCHES_TEAM,
    );
  });

  it("skips an Invalid Date match and still sees a valid pending one (#3669)", () => {
    const withBad = (h: OpponentHistory): OpponentHistory => ({
      ...h,
      matches: [
        ...h.matches,
        { ...h.matches[0]!, id: 99, date: new Date(Number.NaN) },
      ],
    });
    expect(
      opponentHistoryTtl(withBad(withMatches([0, "scheduled"])), now),
    ).toBe(TTL.OPPONENT_HISTORY);
    expect(
      opponentHistoryTtl(withBad(withMatches([-5 * H, "scheduled"])), now),
    ).toBe(TTL.MATCH_DETAIL_MATCHDAY);
  });

  it("flips at kickoff + 2 h in real time on the fall-back day (2026-10-25)", () => {
    // 15:00 Brussels is CET (14:00Z); the wire date reads 15:00Z.
    const wire = new Date("2026-10-25T15:00:00.000Z");
    const k = Date.parse("2026-10-25T14:00:00.000Z");
    const h = {
      ...history,
      matches: [
        {
          id: 1,
          date: wire,
          time: "15:00",
          home_team: { id: 456, name: "Opponent FC" },
          away_team: { id: 123, name: "KCVV Elewijt" },
          status: "scheduled",
          competition: "LEAGUE",
        },
      ],
    } as unknown as OpponentHistory;
    expect(opponentHistoryTtl(h, k + 2 * H - 1)).toBe(TTL.OPPONENT_HISTORY);
    expect(opponentHistoryTtl(h, k + 2 * H)).toBe(TTL.MATCH_DETAIL_MATCHDAY);
  });

  it("still catches a result on a page nobody opened for days, once a day", () => {
    // A refresh is a whole season fan-out: never every 15 min for a week.
    expect(
      opponentHistoryTtl(withMatches([-5 * 24 * H, "scheduled"]), now),
    ).toBe(TTL.MATCHES_TEAM);
  });

  it("keeps the 7-day TTL once every played match is settled", () => {
    expect(
      opponentHistoryTtl(
        withMatches(
          [-15 * H, "finished"],
          [-20 * 24 * H, "scheduled"],
          [118 * 24 * H, "scheduled"],
        ),
        now,
      ),
    ).toBe(TTL.OPPONENT_HISTORY);
  });
});

describe("getOpponentHistoryHandler — played match still scheduled", () => {
  const H = 60 * 60 * 1000;
  const match = (status: "scheduled" | "finished") =>
    ({
      ...history,
      matches: [
        {
          id: 3437,
          date: wireDate(Date.now() - 19 * H),
          time: "15:00",
          home_team: { id: 456, name: "Opponent FC" },
          away_team: { id: 123, name: "KCVV Elewijt" },
          status,
          competition: "LEAGUE",
        },
      ],
    }) as OpponentHistory;

  it("a stale copy is refreshed inline, so the page never renders 'Gepland' for a played match", async () => {
    // Erpe-Mere, 2026-10-19: ISR froze the stale copy into the page.
    const key = `opponent:team:${CACHE_VERSION}:1:club:456`;
    const store = new Map<string, string>([
      [
        key,
        JSON.stringify({
          value: match("scheduled"),
          fetchedAt: Date.now() - 2 * H,
        }),
      ],
    ]);
    const cache: KvCacheInterface = {
      get: (k) => Effect.succeed(store.get(k) ?? null),
      set: (k, v) => Effect.sync(() => void store.set(k, v)),
      delete: () => Effect.succeed(undefined),
      durable: noopDurableKv,
    };
    const service = {
      getOpponentHistory: () => Effect.succeed(match("finished")),
    } as unknown as PsdServiceInterface;
    const result = await Effect.runPromise(
      getOpponentHistoryHandler(1, 456).pipe(
        Effect.provide(Layer.succeed(PsdService, service)),
        Effect.provide(Layer.succeed(KvCacheService, cache)),
        Effect.provide(PsdGateService.layerMemory()),
        Effect.provide(testEnvLayer),
      ),
    );
    expect(result.matches[0]?.status).toBe("finished");
  });
});
