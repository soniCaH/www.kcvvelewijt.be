/**
 * The matches group's tests, run on Node (`matches.test.ts`) and in real
 * workerd (`matches.workerd.test.ts`). They go through `HttpApiTest` over fake
 * services: the real group, the real `TypedKvCacheService`, the KV of a
 * `KvWorld` (memory on Node, the real `PSD_CACHE` in workerd, #4081), an
 * in-memory gate, the inline runner, and a `TestClock` set to `NOW` (#3982). The TTL
 * ladders are pure functions with their own test (`match-ttl.test.ts`); here
 * they are tested as the group wires them: an entry's age decides between a
 * fresh read and a fan-out.
 */
import { describe, expect, it, vi } from "vitest";
import { Effect, Layer } from "effect";
import { HttpServer } from "effect/http";
import { HttpApiTest } from "effect/http-api";
import { TestClock } from "effect/testing";
import { PsdApi, type Match, type MatchDetail } from "@kcvv/api-contract";
import { MatchesHandlers, CACHE_VERSION } from "../matches";
import {
  HARD_TTL_DEFAULT,
  KvCacheService,
  TypedKvCacheService,
} from "../../cache/kv-cache";
import { PsdGateService } from "../../psd/gate";
import {
  BackgroundRunnerService,
  type PsdRefreshEnv,
} from "../../psd/background";
import {
  PsdService,
  markPartial,
  type PsdServiceInterface,
} from "../../psd/service";
import {
  ResourceNotFoundError,
  UpstreamUnavailableError,
} from "../../psd/errors";
import { fakePsd } from "../../test-helpers/fake-psd";
import { fakeHttpClient } from "../../test-helpers/fake-http-client";
import { makeSanityProjectionStub } from "../../test-helpers/sanity-projection-stub";
import { SanityProjectionService } from "../../sanity/projection";
import { makeTestEnvLayer } from "../../test-helpers/env-layer";
import type { KvWorld } from "../../test-helpers/kv-world";
import { decodeCachedPartial } from "../../test-helpers/cached-partial";
import { wireDate } from "../../test-helpers/wire-date";

/** The instant every test runs at: a winter Tuesday noon, UTC. */
const NOW = Date.parse("2026-03-10T12:00:00Z");
const HOUR = 60 * 60 * 1000;

const baseMatch: Match = {
  id: 1,
  date: wireDate(NOW + 30 * HOUR),
  time: "15:00",
  home_team: { id: 123, name: "KCVV Elewijt", score: 3 },
  away_team: { id: 456, name: "Opponent FC", score: 1 },
  status: "finished",
  competition: "LEAGUE",
};

const baseDetail: MatchDetail = {
  id: 99,
  date: wireDate(NOW - 3 * 24 * HOUR),
  time: "15:00",
  home_team: { id: 123, name: "KCVV Elewijt", score: 2 },
  away_team: { id: 456, name: "Opponent FC", score: 0 },
  status: "finished",
  competition: "3de Nationale",
  hasReport: true,
};

/** A match at `offsetMs` from NOW, `scheduled` unless said otherwise. */
const at = (
  offsetMs: number,
  id: number,
  status: Match["status"] = "scheduled",
): Match => ({ ...baseMatch, id, status, date: wireDate(NOW + offsetMs) });

/** A fan-out that counts the runs of its Effect, not the building of it. */
const counting = (matches: readonly Match[]) => {
  const runs = vi.fn();
  return {
    runs,
    fetch: () =>
      Effect.sync(() => {
        runs();
        return matches;
      }),
  };
};

/** PSD as the matches group sees it; `overrides` change what a test cares about. */
const makePsd = (
  overrides: Partial<PsdServiceInterface> = {},
): PsdServiceInterface =>
  fakePsd({
    getTeamMatches: () => Effect.succeed([baseMatch]),
    getNextMatches: () => Effect.succeed([baseMatch]),
    getMatchesWindow: () => Effect.succeed([baseMatch]),
    getUpcomingMatches: () => Effect.succeed([baseMatch]),
    getMatchDetail: () => Effect.succeed(baseDetail),
    getCurrentSeasonId: () => Effect.succeed(123),
    getPlayerStats: () =>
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
  });

const matchesClient = HttpApiTest.groups(PsdApi, ["matches"]);
type Client = Effect.Success<typeof matchesClient>;

interface KvWrite {
  readonly key: string;
  readonly value: string;
  readonly ttl: number;
}

interface RunOptions {
  readonly psd?: Partial<PsdServiceInterface>;
  /**
   * Run the real `PsdService` over a fake `HttpClient` instead of `psd`: what
   * PSD answers, per URL (#4085). `undefined` means the test did not expect
   * the call: `run` then rejects, even when the service swallowed the failure
   * (a best-effort read would hide it otherwise).
   */
  readonly psdHttp?: (url: URL) => Response | undefined;
  /** KV entries present before the read: a stored value and its age. */
  readonly seed?: Readonly<Record<string, readonly [unknown, number]>>;
  readonly runner?: Layer.Layer<BackgroundRunnerService>;
}

/** Runs `program` with the matches client and the services behind it. */
const runIn =
  (world: KvWorld) =>
  async <A, E>(
    options: RunOptions,
    program: (client: Client) => Effect.Effect<A, E, KvCacheService>,
  ) => {
    const env = makeTestEnvLayer({ PSD_CACHE: await world.freshKv() });
    const writes: KvWrite[] = [];
    const recordingKv = Layer.effect(
      KvCacheService,
      Effect.gen(function* () {
        const real = yield* KvCacheService;
        return KvCacheService.of({
          ...real,
          set: (key, value, ttl) => {
            writes.push({ key, value, ttl });
            return real.set(key, value, ttl);
          },
        });
      }),
    ).pipe(Layer.provide(KvCacheService.layer), Layer.provide(env));
    const unexpectedPsdCalls: string[] = [];
    const psdLayer = options.psdHttp
      ? PsdService.layerWithoutDependencies.pipe(
          Layer.provide(
            Layer.mergeAll(
              fakeHttpClient((url) => {
                const reply = options.psdHttp?.(url);
                if (reply !== undefined) return reply;
                unexpectedPsdCalls.push(url.pathname);
                throw new Error(`unexpected PSD call: ${url.pathname}`);
              }).layer,
              Layer.succeed(
                SanityProjectionService,
                makeSanityProjectionStub({
                  getVisibleTeamPsdIds: () => Effect.succeed(["1"]),
                }),
              ),
            ),
          ),
        )
      : Layer.succeed(PsdService, makePsd(options.psd));
    const services = Layer.mergeAll(psdLayer, TypedKvCacheService.layer).pipe(
      Layer.provideMerge(
        Layer.mergeAll(
          recordingKv,
          PsdGateService.layerMemory(),
          options.runner ?? BackgroundRunnerService.layerTest,
        ),
      ),
    );
    const layer = MatchesHandlers.pipe(
      Layer.provideMerge(services),
      Layer.provideMerge(env),
      Layer.provideMerge(HttpServer.layerServices),
      Layer.provideMerge(TestClock.layer()),
    );
    const ran = Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          yield* TestClock.setTime(NOW);
          const kv = yield* KvCacheService;
          for (const [key, [value, ageMs]] of Object.entries(
            options.seed ?? {},
          )) {
            yield* kv.set(
              key,
              JSON.stringify({ value, fetchedAt: NOW - ageMs }),
              HARD_TTL_DEFAULT,
            );
          }
          writes.length = 0; // only what the read itself writes
          return {
            answer: yield* program(yield* matchesClient),
            writes,
          };
        }),
      ).pipe(Effect.provide(layer)),
    );
    return ran.then((done) => {
      if (unexpectedPsdCalls.length > 0) {
        throw new Error(
          `unexpected PSD calls: ${unexpectedPsdCalls.join(", ")}`,
        );
      }
      return done;
    });
  };

const ids = (answer: { readonly _tag: string; readonly success?: unknown }) =>
  answer._tag === "Success"
    ? (answer.success as readonly { readonly id: number }[]).map((m) => m.id)
    : [];

const failureTag = (result: {
  readonly _tag: string;
  readonly failure?: unknown;
}) =>
  result._tag === "Failure"
    ? (result.failure as { readonly _tag: string })._tag
    : "Success";

const psdDown = () =>
  Effect.fail(
    new UpstreamUnavailableError({ message: "PSD returned 503", status: 503 }),
  );

const readTeam = (client: Client) =>
  Effect.result(client.matches.getMatchesByTeam({ params: { teamId: 1 } }));
const readNext = (client: Client) =>
  Effect.result(client.matches.getNextMatches());
const readWindow = (client: Client) =>
  Effect.result(client.matches.getMatchesWindow());
const readUpcoming = (client: Client) =>
  Effect.result(client.matches.getUpcomingMatches());
const readDetail = (client: Client, matchId = 99) =>
  Effect.result(client.matches.getMatchDetail({ params: { matchId } }));
const readStats = (client: Client, memberId = 42) =>
  Effect.result(client.matches.getPlayerStats({ params: { memberId } }));

export const matchesScenarios = (world: KvWorld) => {
  const run = runIn(world);
  describe("matches group", () => {
    describe("a team's matches", () => {
      it("answers the matches PSD gives", async () => {
        const { answer } = await run({}, readTeam);
        expect(ids(answer)).toEqual([1]);
        expect(
          answer._tag === "Success" && answer.success[0]?.home_team.name,
        ).toBe("KCVV Elewijt");
      });

      it("answers 503 when PSD is down and nothing is cached", async () => {
        const { answer } = await run(
          { psd: { getTeamMatches: psdDown } },
          readTeam,
        );
        expect(failureTag(answer)).toBe("HttpServiceUnavailable");
      });
    });

    describe("the next matches", () => {
      it("answers the matches PSD gives", async () => {
        const { answer } = await run(
          { psd: { getNextMatches: () => Effect.succeed([at(HOUR, 11)]) } },
          readNext,
        );
        expect(ids(answer)).toEqual([11]);
      });

      // #3467: serve-time filter, a "next" list never shows a kicked-off match.
      it.each([
        ["just fetched", undefined],
        ["fresh", 0],
        ["stale", 2 * HOUR],
      ] as const)(
        "never serves a match whose kickoff has passed: %s",
        async (_label, ageMs) => {
          const list = [at(-HOUR, 10), at(HOUR, 11)];
          const { answer } = await run(
            {
              psd: { getNextMatches: () => Effect.succeed(list) },
              seed:
                ageMs === undefined
                  ? undefined
                  : { [`matches:next:${CACHE_VERSION}`]: [list, ageMs] },
            },
            readNext,
          );
          expect(ids(answer)).toEqual([11]);
        },
      );

      it("keeps a summer 15:00 match until 15:00 Brussels (13:00Z)", async () => {
        const summer = {
          ...baseMatch,
          id: 12,
          date: new Date("2026-07-19T15:00:00Z"),
        };
        const { answer } = await run(
          { psd: { getNextMatches: () => Effect.succeed([summer]) } },
          (client) =>
            Effect.gen(function* () {
              yield* TestClock.setTime(Date.parse("2026-07-19T12:59:00Z"));
              const before = yield* readNext(client);
              yield* TestClock.setTime(Date.parse("2026-07-19T13:01:00Z"));
              const after = yield* readNext(client);
              return { before, after };
            }),
        );
        expect(ids(answer.before)).toEqual([12]);
        expect(ids(answer.after)).toEqual([]);
      });

      it("answers 503 when PSD is down and nothing is cached", async () => {
        const { answer } = await run(
          { psd: { getNextMatches: psdDown } },
          readNext,
        );
        expect(failureTag(answer)).toBe("HttpServiceUnavailable");
      });
    });

    describe("the matches window", () => {
      const key = `matches:window:${CACHE_VERSION}`;

      it("answers the matches PSD gives", async () => {
        const { answer } = await run(
          { psd: { getMatchesWindow: () => Effect.succeed([at(HOUR, 1)]) } },
          readWindow,
        );
        expect(ids(answer)).toEqual([1]);
      });

      // Wiring: the group hands `matchesWindowTtl` to the cache, so a seeded
      // entry's age decides between a fresh read and a fan-out.
      it("kickoff 30 h away, entry 5 h old: fresh, no fan-out", async () => {
        const fan = counting([baseMatch]);
        const { answer } = await run(
          {
            psd: { getMatchesWindow: fan.fetch },
            seed: { [key]: [[at(30 * HOUR, 21)], 5 * HOUR] },
          },
          readWindow,
        );
        expect(ids(answer)).toEqual([21]);
        expect(fan.runs).not.toHaveBeenCalled();
      });

      it("kickoff 10 h away, entry 5 h old: stale, triggers the fan-out", async () => {
        const fan = counting([baseMatch]);
        const { answer } = await run(
          {
            psd: { getMatchesWindow: fan.fetch },
            seed: { [key]: [[at(10 * HOUR, 22)], 5 * HOUR] },
          },
          readWindow,
        );
        expect(ids(answer)).toEqual([22]);
        expect(fan.runs).toHaveBeenCalledTimes(1);
      });

      // The window's lower bound is fixed at fetch time and the 12 h tier lets
      // a list outlive its day, so yesterday's matches are dropped on every serve.
      it.each([
        ["fresh", 0],
        ["stale", 13 * HOUR],
      ] as const)(
        "never serves a match from before today (Brussels): %s",
        async (_label, ageMs) => {
          const { answer } = await run(
            {
              seed: { [key]: [[at(-30 * HOUR, 23), at(30 * HOUR, 24)], ageMs] },
            },
            readWindow,
          );
          expect(ids(answer)).toEqual([24]);
        },
      );

      it("answers 503 when PSD is down and nothing is cached", async () => {
        const { answer } = await run(
          { psd: { getMatchesWindow: psdDown } },
          readWindow,
        );
        expect(failureTag(answer)).toBe("HttpServiceUnavailable");
      });
    });

    // #3920: the Studio's Matchbal picker. A flat 24 h tier.
    describe("the upcoming matches", () => {
      const key = `matches:upcoming:${CACHE_VERSION}`;

      // Kevin, 2026-11-28: at least 1 day, even with a kickoff an hour away.
      it("an entry 23 h old is fresh, even with a kickoff 1 h away", async () => {
        const fan = counting([baseMatch]);
        const { answer } = await run(
          {
            psd: { getUpcomingMatches: fan.fetch },
            seed: { [key]: [[at(HOUR, 31)], 23 * HOUR] },
          },
          readUpcoming,
        );
        expect(ids(answer)).toEqual([31]);
        expect(fan.runs).not.toHaveBeenCalled();
      });

      it("an entry 25 h old triggers the fan-out", async () => {
        const fan = counting([baseMatch]);
        await run(
          {
            psd: { getUpcomingMatches: fan.fetch },
            seed: { [key]: [[at(HOUR, 32)], 25 * HOUR] },
          },
          readUpcoming,
        );
        expect(fan.runs).toHaveBeenCalledTimes(1);
      });

      it("never serves a match from before today (Brussels)", async () => {
        const { answer } = await run(
          { seed: { [key]: [[at(-30 * HOUR, 33), at(HOUR, 34)], HOUR] } },
          readUpcoming,
        );
        expect(ids(answer)).toEqual([34]);
      });
    });

    // #4085: PSD reads a game's date as plain text. A garbage date used to pass
    // the per-row decode and then throw inside the list loop: a defect, so one
    // bad game turned the whole list into a 500.
    describe("PSD answers one game with a bad date", () => {
      const game = (id: number, date: string, time = "15:00") => ({
        id,
        status: 0,
        date,
        time,
        homeClub: { id: 123, name: "KCVV Elewijt" },
        awayClub: { id: 456, name: "Opponent FC" },
        goalsHomeTeam: null,
        goalsAwayTeam: null,
        competitionType: { id: 1, name: "3de Nationale", type: "LEAGUE" },
      });
      const detail = (date: string) => ({
        general: {
          id: 99,
          date,
          homeClub: { id: 123, name: "KCVV Elewijt" },
          awayClub: { id: 456, name: "Opponent FC" },
          goalsHomeTeam: 2,
          goalsAwayTeam: 0,
          viewGameReport: true,
          status: 0,
        },
      });
      const psdAnswers =
        (games: readonly unknown[], info?: unknown, teamAge = "A") =>
        (url: URL) => {
          const path = url.pathname;
          if (path.startsWith("/games/team/")) {
            return Response.json({ content: games });
          }
          if (path.endsWith("/info")) return Response.json(info);
          if (path === "/seasons") {
            return Response.json([
              {
                id: 42,
                name: "2026-2027",
                start: new Date(NOW - 30 * 24 * HOUR).toISOString(),
                end: new Date(NOW + 300 * 24 * HOUR).toISOString(),
              },
            ]);
          }
          if (path === "/teams") {
            return Response.json([
              {
                id: 1,
                name: "KCVV Elewijt A",
                age: teamAge,
                gender: "mannen",
                footbelId: 123,
                active: true,
              },
            ]);
          }
          if (path === "/competitions") return Response.json([]);
          return undefined;
        };
      const bad = [
        ["garbage", "garbage", "15:00"],
        ["a month 13", "2026-13-45 00:00", "15:00"],
        ["a bad time", "2026-03-20 00:00", "99:99"],
      ] as const;

      it.each(bad)(
        "the team list drops the game (%s) and serves the rest",
        async (_label, date, time) => {
          const { answer } = await run(
            {
              psdHttp: psdAnswers([
                game(1, "2026-03-20 00:00"),
                game(2, date, time),
                game(3, "2026-03-27 00:00"),
              ]),
            },
            readTeam,
          );
          expect(ids(answer).sort()).toEqual([1, 3]);
        },
      );

      it("the next matches drop the game and serve the rest", async () => {
        const { answer } = await run(
          {
            psdHttp: psdAnswers([
              game(1, "2026-03-20 00:00"),
              game(2, "garbage"),
            ]),
          },
          readNext,
        );
        expect(ids(answer)).toEqual([1]);
      });

      it("the matches window drops the game and serves the rest", async () => {
        const { answer } = await run(
          {
            psdHttp: psdAnswers([
              game(1, "2026-03-10 00:00"),
              game(2, "garbage"),
            ]),
          },
          readWindow,
        );
        expect(ids(answer)).toEqual([1]);
      });

      it("the upcoming matches drop the game and serve the rest", async () => {
        const { answer } = await run(
          {
            psdHttp: psdAnswers([
              game(1, "2026-03-20 00:00"),
              game(2, "garbage"),
            ]),
          },
          readUpcoming,
        );
        expect(ids(answer)).toEqual([1]);
      });

      // The match-team index decides which scores a detail may show (#3428):
      // a game of a U6-U13 team stays in it whatever its date text says.
      it("a youth game whose list row has a bad time still hides its score", async () => {
        const played = {
          ...game(99, "2026-03-01 00:00"),
          status: 1,
          goalsHomeTeam: 2,
          goalsAwayTeam: 0,
        };
        const { answer } = await run(
          {
            psdHttp: psdAnswers(
              [{ ...played, time: "99:99" }],
              {
                general: {
                  ...detail("2026-03-01 15:00").general,
                  status: 1,
                },
              },
              "U9",
            ),
          },
          readDetail,
        );
        expect(answer._tag).toBe("Success");
        if (answer._tag === "Success") {
          expect(answer.success.kcvv_team_id).toBe(1);
          expect(answer.success.home_team.score).toBeUndefined();
          expect(answer.success.away_team.score).toBeUndefined();
        }
      });

      it("a match detail with a bad date answers a typed error", async () => {
        const { answer } = await run(
          { psdHttp: psdAnswers([], detail("garbage")) },
          readDetail,
        );
        expect(failureTag(answer)).toBe("HttpBadGateway");
      });
    });

    // #3489: a fan-out built while a team failed is stored flagged, so it
    // heals in minutes. The flag lives on the array's identity (`markPartial`),
    // so a transform that copies the array before `getOrFetch` reads it would
    // silently drop it.
    describe("a partial fan-out is stored flagged", () => {
      const stored = (writes: readonly KvWrite[], key: string) => {
        const write = writes.find((w) => w.key === `${key}:${CACHE_VERSION}`);
        return write ? decodeCachedPartial(write.value) : undefined;
      };

      it("matches:window with a failed team", async () => {
        const { writes } = await run(
          {
            psd: {
              getMatchesWindow: () =>
                Effect.succeed(markPartial([at(HOUR, 1)], true)),
            },
          },
          readWindow,
        );
        expect(stored(writes, "matches:window")?.partial).toBe(true);
      });

      it("matches:next with a failed team", async () => {
        const { writes } = await run(
          {
            psd: {
              getNextMatches: () =>
                Effect.succeed(markPartial([at(HOUR, 1)], true)),
            },
          },
          readNext,
        );
        expect(stored(writes, "matches:next")?.partial).toBe(true);
      });

      it("a complete matches:window keeps no partial flag", async () => {
        const { writes } = await run({}, readWindow);
        const entry = stored(writes, "matches:window");
        expect(entry).toBeDefined();
        expect(entry).not.toHaveProperty("partial");
      });
    });

    describe("a match detail", () => {
      const key = `match:detail:${CACHE_VERSION}:99`;

      it("answers the detail with its report flag", async () => {
        const { answer } = await run({}, readDetail);
        expect(answer._tag === "Success" && answer.success.id).toBe(99);
        expect(answer._tag === "Success" && answer.success.hasReport).toBe(
          true,
        );
      });

      it("stores the detail with the 7-day hard TTL", async () => {
        const { writes } = await run({}, readDetail);
        expect(writes.find((w) => w.key === key)?.ttl).toBe(HARD_TTL_DEFAULT);
      });

      it("answers 503 when PSD is down and nothing is cached", async () => {
        const { answer } = await run(
          { psd: { getMatchDetail: psdDown } },
          readDetail,
        );
        expect(failureTag(answer)).toBe("HttpServiceUnavailable");
      });

      it("answers 404 for an unknown match", async () => {
        const { answer } = await run(
          {
            psd: {
              getMatchDetail: () =>
                Effect.fail(
                  new ResourceNotFoundError({
                    message: "Match not found",
                    resourceType: "match",
                    resourceId: 999,
                  }),
                ),
            },
          },
          (client) => readDetail(client, 999),
        );
        expect(failureTag(answer)).toBe("HttpNotFound");
      });

      // 2026-10-19: a U17 forfeit kept its preview for 36 h on a page that is
      // only read once in a while, because every read served stale and
      // refreshed behind it. From kickoff + 2 h a stale preview is fetched in
      // the foreground and the fresh answer is served.
      it("fetches a played match with no result in the foreground", async () => {
        const preview = {
          ...baseDetail,
          date: wireDate(NOW - 36 * HOUR),
          status: "scheduled" as const,
        };
        const played = { ...preview, status: "finished" as const };
        const { answer } = await run(
          {
            psd: { getMatchDetail: () => Effect.succeed(played) },
            seed: { [key]: [preview, HOUR] },
          },
          readDetail,
        );
        expect(answer._tag === "Success" && answer.success.status).toBe(
          "finished",
        );
      });

      it("serves a stale preview of a match still to be played", async () => {
        const preview = {
          ...baseDetail,
          date: wireDate(NOW + 5 * HOUR),
          status: "scheduled" as const,
          hasReport: false,
        };
        const { answer } = await run(
          {
            psd: {
              getMatchDetail: () =>
                Effect.succeed({ ...preview, time: "16:00" }),
            },
            seed: { [key]: [preview, 2 * HOUR] },
          },
          readDetail,
        );
        expect(answer._tag === "Success" && answer.success.time).toBe("15:00");
      });
    });

    describe("a player's statistics", () => {
      it("answers the season stats PSD gives", async () => {
        const { answer } = await run({}, readStats);
        expect(answer._tag === "Success" && answer.success.memberId).toBe(42);
        expect(
          answer._tag === "Success" && answer.success.teams[0]?.goals,
        ).toBe(5);
      });

      it("answers no teams for a player without stats", async () => {
        const { answer } = await run(
          {
            psd: {
              getPlayerStats: () =>
                Effect.succeed({ memberId: 999, teams: [] }),
            },
          },
          (client) => readStats(client, 999),
        );
        expect(answer._tag === "Success" && answer.success.teams).toEqual([]);
      });

      it("keys the cache by season", async () => {
        const { writes } = await run({}, readStats);
        expect(writes.some((w) => w.key === "stats:player:42:123")).toBe(true);
      });

      it("answers 503 when PSD is down and nothing is cached", async () => {
        const { answer } = await run(
          { psd: { getPlayerStats: psdDown } },
          readStats,
        );
        expect(failureTag(answer)).toBe("HttpServiceUnavailable");
      });

      it("answers 404 for an unknown player", async () => {
        const { answer } = await run(
          {
            psd: {
              getPlayerStats: () =>
                Effect.fail(
                  new ResourceNotFoundError({
                    message: "Player not found",
                    resourceType: "player",
                    resourceId: 999,
                  }),
                ),
            },
          },
          (client) => readStats(client, 999),
        );
        expect(failureTag(answer)).toBe("HttpNotFound");
      });
    });

    // #3982 — a ported group's refresh holds its services. The runner here only
    // collects each refresh; the test then runs it in a fresh runtime with no
    // services at all, as `ctx.waitUntil` does after the request. A refresh
    // that asks for a service by tag dies with "Service not found".
    it("refreshes a stale list with no services around it", async () => {
      const forked: Effect.Effect<void, unknown, PsdRefreshEnv>[] = [];
      const collect = Layer.succeed(BackgroundRunnerService, {
        fork: (_label, effect) => Effect.sync(() => void forked.push(effect)),
      });
      const fan = counting([at(30 * HOUR, 22)]);
      const { answer } = await run(
        {
          psd: { getMatchesWindow: fan.fetch },
          runner: collect,
          seed: {
            [`matches:window:${CACHE_VERSION}`]: [
              [at(10 * HOUR, 21)],
              5 * HOUR,
            ],
          },
        },
        (client) =>
          Effect.gen(function* () {
            const stale = yield* readWindow(client);
            const detached = forked.splice(0);
            yield* Effect.promise(() =>
              Promise.all(
                detached.map((refresh) =>
                  Effect.runPromise(refresh as Effect.Effect<void, unknown>),
                ),
              ),
            );
            return { stale, after: yield* readWindow(client), detached };
          }),
      );
      expect(answer.detached.length).toBeGreaterThan(0);
      expect(fan.runs).toHaveBeenCalledTimes(1); // the detached refresh reached PSD
      expect(ids(answer.stale)).toEqual([21]);
      expect(ids(answer.after)).toEqual([22]);
    });

    it("answers the team's matches from its cache on the second read", async () => {
      const fan = counting([baseMatch]);
      await run({ psd: { getTeamMatches: fan.fetch } }, (client) =>
        Effect.all([readTeam(client), readTeam(client)]),
      );
      expect(fan.runs).toHaveBeenCalledTimes(1);
    });
  });
};
