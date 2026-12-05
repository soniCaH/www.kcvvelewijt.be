/**
 * Every endpoint answers on a COLD cache (Effect 4 bump, #3976).
 *
 * Effect 4 puts the answer on the wire by encoding it with the contract's own
 * schema, and an `S.Class` schema accepts only an instance. The PSD transforms
 * and the handlers build plain objects, so the first read after a cold start
 * (or a deploy) failed with a 500 on every endpoint, while a warm cache hid it:
 * a value decoded from KV is an instance. These tests run every endpoint of the
 * contract through the real router, the real handlers and the real KV cache
 * over an empty KV, with fakes only for the services behind them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Schema as S } from "effect";
import { HttpApi } from "effect/http-api";
import {
  DartsSignupResponse,
  DartsSpotsResponse,
  MatchDetail,
  MatchesArray,
  MembershipResponse,
  OpponentHistory,
  PlayerSeasonStats,
  PsdApi,
  RankingTableArray,
  RelatedItem,
  SearchResponse,
  TeamGuessResponse,
} from "@kcvv/api-contract";
import { buildHandler, makeKv } from "../../test-helpers/fake-app";
import { validMembershipRaw } from "../../test-helpers/membership-request";

// ─── One row per endpoint of the contract ────────────────────────────────────

const json = (body: unknown) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

const dartsBody = {
  teamName: "De Pijlenjagers",
  captainName: "Jan Peeters",
  captainEmail: "jan@example.com",
  captainPhone: "0470 00 00 00",
  rulesAccepted: true,
  paymentAccepted: true,
  turnstileToken: "tok",
};

const endpoints: ReadonlyArray<{
  readonly name: string;
  readonly path: string;
  readonly init?: RequestInit;
  readonly success: S.Top;
}> = [
  { name: "getMatchesByTeam", path: "/matches/1", success: MatchesArray },
  { name: "getNextMatches", path: "/matches/next", success: MatchesArray },
  { name: "getMatchesWindow", path: "/matches/window", success: MatchesArray },
  {
    name: "getUpcomingMatches",
    path: "/matches/upcoming",
    success: MatchesArray,
  },
  { name: "getMatchDetail", path: "/match/5/detail", success: MatchDetail },
  {
    name: "getPlayerStats",
    path: "/statistics/player/7",
    success: PlayerSeasonStats,
  },
  {
    name: "getOpponentHistory",
    path: "/matches/opponent/1/2",
    success: OpponentHistory,
  },
  { name: "getRanking", path: "/ranking/1", success: RankingTableArray },
  {
    name: "getRelated",
    path: "/related?id=doc-1&limit=2",
    success: S.Array(RelatedItem),
  },
  {
    name: "search",
    path: "/search",
    init: json({ query: "kantine" }),
    success: SearchResponse,
  },
  {
    name: "teamGuess",
    path: "/search/team-guess",
    init: json({ query: "de kleintjes", ages: ["U9", "U11"] }),
    success: TeamGuessResponse,
  },
  {
    name: "membershipForm",
    path: "/forms/membership",
    init: json(validMembershipRaw),
    success: MembershipResponse,
  },
  {
    name: "dartsSignup",
    path: "/forms/darts",
    init: json(dartsBody),
    success: DartsSignupResponse,
  },
  {
    name: "dartsSpots",
    path: "/forms/darts/spots",
    success: DartsSpotsResponse,
  },
];

describe("every endpoint of the contract answers on a cold cache", () => {
  beforeEach(() => {
    // The darts signup closes after the event day; this clock is before it.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-02T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("covers all 14 endpoints the contract declares", () => {
    const declared: string[] = [];
    HttpApi.reflect(PsdApi, {
      onGroup() {},
      onEndpoint: ({ endpoint }) => declared.push(endpoint.identifier),
    });
    expect(endpoints.map(({ name }) => name).sort()).toEqual(declared.sort());
    expect(declared).toHaveLength(14);
  });

  it.each(endpoints)("$name", async ({ path, init, success }) => {
    const { kv, store } = makeKv();
    expect(store.size).toBe(0);
    const { handler, dispose } = buildHandler(kv);
    try {
      const response = await handler(
        new Request(`https://kcvv-api.workers.dev${path}`, init),
      );
      expect(response.status).toBe(200);
      // The client decodes the body with the same contract.
      const body: unknown = await response.json();
      expect(() =>
        S.decodeUnknownSync(S.toCodecJson(success) as never)(body),
      ).not.toThrow();
    } finally {
      await dispose();
    }
  });
});
