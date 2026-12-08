/**
 * The opponent group's tests, run on Node (`opponent.test.ts`) and in real
 * workerd (`opponent.workerd.test.ts`). They go through `HttpApiTest` over a
 * fake `PsdService`: the real group, the real `TypedKvCacheService`, an
 * in-memory KV and gate, the inline runner, and a `TestClock` (#3983).
 */
import { describe, expect, it, vi } from "vitest";
import { Effect, Layer } from "effect";
import { HttpServer } from "effect/http";
import { HttpApiTest } from "effect/http-api";
import { TestClock } from "effect/testing";
import { PsdApi, type OpponentHistory } from "@kcvv/api-contract";
import { OpponentHandlers, opponentHistoryTtl } from "../opponent";
import { CACHE_VERSION } from "../matches";
import { KvCacheService, TTL, TypedKvCacheService } from "../../cache/kv-cache";
import { PsdGateService } from "../../psd/gate";
import { BackgroundRunnerService } from "../../psd/background";
import {
  PsdService,
  markPartial,
  type PsdServiceInterface,
} from "../../psd/service";
import {
  ResourceNotFoundError,
  UpstreamUnavailableError,
  type BffError,
} from "../../psd/errors";
import { testEnvLayer } from "../../test-helpers/env-layer";
import { decodeCachedPartial } from "../../test-helpers/cached-partial";
import { wireDate } from "../../test-helpers/wire-date";

const H = 60 * 60 * 1000;
/** The Monday after Erpe-Mere's 18 Oct match (2026-10-19). */
const NOW = new Date("2026-10-19T05:48:00.000Z").getTime();
const CACHE_KEY = `opponent:team:${CACHE_VERSION}:1:club:456`;

type Status = OpponentHistory["matches"][number]["status"];

const history: OpponentHistory = {
  opponent: { id: 456, name: "Opponent FC" },
  summary: { wins: 1, draws: 0, losses: 0, goalsFor: 2, goalsAgainst: 1 },
  matches: [],
} as unknown as OpponentHistory;

/** A history whose matches kick off at `NOW + offset`, each with its status. */
const withMatches = (
  ...ms: readonly (readonly [number, Status])[]
): OpponentHistory =>
  ({
    ...history,
    matches: ms.map(([offset, status], i) => ({
      id: i + 1,
      date: wireDate(NOW + offset),
      time: "15:00",
      home_team: { id: 456, name: "Opponent FC" },
      away_team: { id: 123, name: "KCVV Elewijt" },
      status,
      competition: "LEAGUE",
    })),
  }) as OpponentHistory;

type GetOpponentHistory = () => Effect.Effect<OpponentHistory, BffError>;

const notNeeded = () => Effect.die("not needed in an opponent test");

const psdAnswering = (getOpponentHistory: GetOpponentHistory) => {
  const psd: PsdServiceInterface = {
    getTeamMatches: notNeeded,
    getNextMatches: notNeeded,
    getMatchesWindow: notNeeded,
    getUpcomingMatches: notNeeded,
    getMatchDetail: notNeeded,
    getRanking: notNeeded,
    getPlayerStats: notNeeded,
    getCurrentSeasonId: notNeeded,
    getOpponentHistory,
  };
  return psd;
};

const opponentClient = HttpApiTest.groups(PsdApi, ["opponent"]);
type Client = Effect.Success<typeof opponentClient>;

/** Runs `program` with the opponent client, the clock at `NOW`, and the services behind it. */
const run = <A, E>(
  getOpponentHistory: GetOpponentHistory,
  program: (client: Client) => Effect.Effect<A, E, KvCacheService>,
  runner: Layer.Layer<BackgroundRunnerService> = BackgroundRunnerService.layerTest,
) => {
  const services = Layer.mergeAll(
    Layer.succeed(PsdService, psdAnswering(getOpponentHistory)),
    TypedKvCacheService.layerWithoutDependencies,
  ).pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        KvCacheService.layerMemory,
        PsdGateService.layerMemory(),
        runner,
      ),
    ),
  );
  const layer = OpponentHandlers.pipe(
    Layer.provideMerge(services),
    Layer.provideMerge(testEnvLayer),
    Layer.provideMerge(HttpServer.layerServices),
    Layer.provideMerge(TestClock.layer()),
  );
  return Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW);
        return yield* program(yield* opponentClient);
      }),
    ).pipe(Effect.provide(layer)),
  );
};

const read = (client: Client) =>
  Effect.result(
    client.opponent.getOpponentHistory({ params: { teamId: 1, clubId: 456 } }),
  );

const failureTag = (result: {
  readonly _tag: string;
  readonly failure?: unknown;
}) =>
  result._tag === "Failure"
    ? (result.failure as { readonly _tag: string })._tag
    : "Success";

/** What the group stored under its key, read back from the KV it shares with the cache. */
const stored = Effect.gen(function* () {
  const raw = yield* (yield* KvCacheService).get(CACHE_KEY);
  return raw === null ? undefined : decodeCachedPartial(raw);
});

export const opponentScenarios = () => {
  describe("opponent group", () => {
    it("answers the history of one squad against one opponent", async () => {
      const answer = await run(() => Effect.succeed(history), read);
      expect(answer._tag).toBe("Success");
      if (answer._tag === "Success") {
        expect(answer.success.opponent.name).toBe("Opponent FC");
        expect(answer.success.summary.wins).toBe(1);
      }
    });

    it("answers 404 for an opponent PSD does not know", async () => {
      const answer = await run(
        () =>
          Effect.fail(
            new ResourceNotFoundError({
              message: "No matches found",
              resourceType: "opponent",
              resourceId: 456,
            }),
          ),
        read,
      );
      expect(failureTag(answer)).toBe("HttpNotFound");
    });

    it("answers 503 when PSD is down and nothing is cached", async () => {
      const answer = await run(
        () =>
          Effect.fail(
            new UpstreamUnavailableError({ message: "HTTP 429", status: 429 }),
          ),
        read,
      );
      expect(failureTag(answer)).toBe("HttpServiceUnavailable");
    });

    // #3489 — a fan-out where one season failed still answers, and is cached
    // for minutes, not for the full soft TTL.
    describe("partial history (#3489)", () => {
      it("a non-empty history with a failed season is stored flagged partial", async () => {
        const entry = await run(
          () => Effect.succeed(markPartial({ ...history }, true)),
          (client) => Effect.andThen(read(client), stored),
        );
        expect(entry?.partial).toBe(true);
      });

      it("a complete history keeps no partial flag", async () => {
        const entry = await run(
          () => Effect.succeed({ ...history }),
          (client) => Effect.andThen(read(client), stored),
        );
        expect(entry).toBeDefined();
        expect(entry).not.toHaveProperty("partial");
      });
    });

    // Erpe-Mere, 2026-10-19: ISR froze the stale copy of a played match that
    // still read "Gepland" into the page.
    describe("a played match still scheduled", () => {
      const seed = (value: OpponentHistory, fetchedAt: number) =>
        Effect.gen(function* () {
          yield* (yield* KvCacheService).set(
            CACHE_KEY,
            JSON.stringify({ value, fetchedAt }),
            TTL.OPPONENT_HISTORY * 2,
          );
        });

      it("a stale copy is refreshed inline, so the page never renders 'Gepland' for a played match", async () => {
        const answer = await run(
          () => Effect.succeed(withMatches([-19 * H, "finished"])),
          (client) =>
            Effect.andThen(
              seed(withMatches([-19 * H, "scheduled"]), NOW - 2 * H),
              read(client),
            ),
        );
        expect(answer._tag).toBe("Success");
        if (answer._tag === "Success") {
          expect(answer.success.matches[0]?.status).toBe("finished");
        }
      });

      // The other side of the flag: a stale copy with nothing to correct is
      // served as it is and refreshed behind the read, never in front of it.
      describe.each([
        ["a match is in play", withMatches([-H, "scheduled"])],
        ["no match is pending", withMatches([-20 * 24 * H, "finished"])],
      ] as const)("a stale copy while %s", (_label, cached) => {
        it("is served as it is, the refresh left to the background", async () => {
          const calls = vi.fn();
          const forked: unknown[] = [];
          const collect = Layer.succeed(BackgroundRunnerService, {
            fork: (_name, effect) =>
              Effect.sync(() => void forked.push(effect)),
          });
          const answer = await run(
            () =>
              Effect.andThen(
                Effect.sync(calls),
                Effect.succeed(withMatches([-H, "finished"])),
              ),
            (client) =>
              Effect.andThen(seed(cached, NOW - 8 * 24 * H), read(client)),
            collect,
          );
          expect(calls).not.toHaveBeenCalled();
          expect(forked.length).toBeGreaterThan(0);
          expect(answer._tag).toBe("Success");
          if (answer._tag === "Success") {
            expect(answer.success.matches[0]?.status).toBe(
              cached.matches[0]?.status,
            );
          }
        });
      });

      it("a copy that has aged past its tier by the clock alone is refreshed", async () => {
        // Fetched a minute ago with the match an hour ahead: fresh. Past
        // kickoff + 2 h, with the clock the only thing that moved, it is not.
        const answer = await run(
          () => Effect.succeed(withMatches([-H, "finished"])),
          (client) =>
            Effect.gen(function* () {
              yield* seed(withMatches([H, "scheduled"]), NOW - 60_000);
              const before = yield* read(client);
              yield* TestClock.adjust(3 * H + 60_000);
              const after = yield* read(client);
              return { before, after };
            }),
        );
        expect(
          answer.before._tag === "Success" &&
            answer.before.success.matches[0]?.status,
        ).toBe("scheduled");
        expect(
          answer.after._tag === "Success" &&
            answer.after.success.matches[0]?.status,
        ).toBe("finished");
      });
    });
  });

  describe("opponentHistoryTtl", () => {
    it("refreshes at matchday cadence while a played match has no result yet", () => {
      // Erpe-Mere, 2026-10-19: the 18 Oct match still "Gepland" the morning after.
      expect(
        opponentHistoryTtl(
          withMatches([-15 * H, "scheduled"], [118 * 24 * H, "scheduled"]),
          NOW,
        ),
      ).toBe(TTL.MATCH_DETAIL_MATCHDAY);
    });

    it("does not refresh while a match is in play, only from kickoff + 2 h (#3669)", () => {
      const upcoming = [118 * 24 * H, "scheduled"] as const;
      for (const offset of [-1, -1 * H, -2 * H + 1]) {
        expect(
          opponentHistoryTtl(withMatches([offset, "scheduled"], upcoming), NOW),
        ).toBe(TTL.OPPONENT_HISTORY);
      }
      expect(
        opponentHistoryTtl(withMatches([-2 * H, "scheduled"], upcoming), NOW),
      ).toBe(TTL.MATCH_DETAIL_MATCHDAY);
      // The daily tier starts at kickoff + 48 h as before; in play it never does.
      expect(opponentHistoryTtl(withMatches([-48 * H, "scheduled"]), NOW)).toBe(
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
        opponentHistoryTtl(withBad(withMatches([0, "scheduled"])), NOW),
      ).toBe(TTL.OPPONENT_HISTORY);
      expect(
        opponentHistoryTtl(withBad(withMatches([-5 * H, "scheduled"])), NOW),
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
        opponentHistoryTtl(withMatches([-5 * 24 * H, "scheduled"]), NOW),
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
          NOW,
        ),
      ).toBe(TTL.OPPONENT_HISTORY);
    });
  });
};
