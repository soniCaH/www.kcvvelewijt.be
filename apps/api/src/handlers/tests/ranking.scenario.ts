/**
 * The ranking group's tests, run on Node (`ranking.test.ts`) and in real
 * workerd (`ranking.workerd.test.ts`). They go through `HttpApiTest` over fake
 * services: the real group, the real `TypedKvCacheService`, the KV of a
 * `KvWorld` (memory on Node, the real `PSD_CACHE` in workerd, #4081), an
 * in-memory gate, the inline runner, and a `TestClock` (#3979).
 */
import { describe, expect, it, vi } from "vitest";
import { Effect, Layer } from "effect";
import { HttpServer } from "effect/http";
import { HttpApiTest } from "effect/http-api";
import { TestClock } from "effect/testing";
import { PsdApi, type RankingTable } from "@kcvv/api-contract";
import { RankingHandlers } from "../ranking";
import { KvCacheService, TypedKvCacheService } from "../../cache/kv-cache";
import { PsdGateService } from "../../psd/gate";
import {
  BackgroundRunnerService,
  type PsdRefreshEnv,
} from "../../psd/background";
import { PsdService } from "../../psd/service";
import {
  ResourceNotFoundError,
  UpstreamUnavailableError,
  type BffError,
} from "../../psd/errors";
import { makeTestEnvLayer } from "../../test-helpers/env-layer";
import type { KvWorld } from "../../test-helpers/kv-world";
import { fakePsd } from "../../test-helpers/fake-psd";

const rankingTables: readonly RankingTable[] = [
  {
    competition_id: 222464,
    competition_name: "3de Afdeling Voetb Vl A",
    entries: [
      {
        position: 1,
        team_id: 101,
        team_name: "KCVV Elewijt",
        team_logo: "https://cdn.example.com/extra_groot/123.png",
        played: 20,
        won: 15,
        drawn: 3,
        lost: 2,
        goals_for: 45,
        goals_against: 20,
        goal_difference: 25,
        points: 48,
        form: undefined,
      },
    ],
  },
];

type GetRanking = () => Effect.Effect<readonly RankingTable[], BffError>;

/** PSD as the ranking group sees it. `answer` may change between reads. */
const makePsd = (answer: { getRanking: GetRanking }) => {
  const calls = vi.fn();
  const psd = fakePsd({
    getRanking: () => {
      calls();
      return answer.getRanking();
    },
  });
  return { psd, calls };
};

const DAY_MS = 24 * 60 * 60 * 1000;
const NOTE_KEY = "ranking:none:team:1";

const rankingClient = HttpApiTest.groups(PsdApi, ["ranking"]);
type Client = Effect.Success<typeof rankingClient>;

/** Runs `program` with the ranking client and the services behind it. */
const runIn =
  (world: KvWorld) =>
  <A, E>(
    answer: { getRanking: GetRanking },
    program: (client: Client) => Effect.Effect<A, E, KvCacheService>,
    runner: Layer.Layer<BackgroundRunnerService> = BackgroundRunnerService.layerTest,
  ) => {
    const { psd, calls } = makePsd(answer);
    const result = world.freshKv().then((namespace) => {
      const env = makeTestEnvLayer({ PSD_CACHE: namespace });
      const services = Layer.mergeAll(
        Layer.succeed(PsdService, psd),
        TypedKvCacheService.layer,
      ).pipe(
        Layer.provideMerge(
          Layer.mergeAll(
            KvCacheService.layer.pipe(Layer.provide(env)),
            PsdGateService.layerMemory(),
            runner,
          ),
        ),
      );
      const layer = RankingHandlers.pipe(
        Layer.provideMerge(services),
        Layer.provideMerge(env),
        Layer.provideMerge(HttpServer.layerServices),
        Layer.provideMerge(TestClock.layer()),
      );
      return Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            return yield* program(yield* rankingClient);
          }),
        ).pipe(Effect.provide(layer)),
      );
    });
    return { calls, result };
  };

const read = (client: Client) =>
  Effect.result(client.ranking.getRanking({ params: { teamId: 1 } }));

const failureTag = (result: {
  readonly _tag: string;
  readonly failure?: unknown;
}) =>
  result._tag === "Failure"
    ? (result.failure as { readonly _tag: string })._tag
    : "Success";

const psd404 = () =>
  Effect.fail(
    new ResourceNotFoundError({
      message: "HTTP 404: Not Found",
      resourceType: "psd-resource",
      resourceId: "/teams/1/ranking",
    }),
  );

const psdDown = () =>
  Effect.fail(
    new UpstreamUnavailableError({ message: "HTTP 429", status: 429 }),
  );

export const rankingScenarios = (world: KvWorld) => {
  const run = runIn(world);
  describe("ranking group", () => {
    it("answers every ranking table", async () => {
      const { result } = run(
        { getRanking: () => Effect.succeed(rankingTables) },
        read,
      );
      const answer = await result;
      expect(answer._tag).toBe("Success");
      if (answer._tag === "Success") {
        expect(answer.success[0]?.competition_id).toBe(222464);
        expect(answer.success[0]?.entries[0]?.points).toBe(48);
      }
    });

    it("answers 503 when PSD is down and nothing is cached", async () => {
      const { result } = run({ getRanking: psdDown }, read);
      expect(failureTag(await result)).toBe("HttpServiceUnavailable");
    });

    // #3059 — a team with no table (onderbouw/middenbouw, U19) used to reach
    // PSD on every read, because "no table" was raised inside the cache and
    // never stored. Once PSD's daily quota ran out those reads turned into
    // 503s and took 11 team pages down.
    it.each([
      ["an empty table list", () => Effect.succeed([])],
      ["a PSD 404", psd404],
    ] as const)(
      "remembers %s, so the next read never reaches PSD",
      async (_label, getRanking) => {
        const { result, calls } = run({ getRanking }, (client) =>
          Effect.all([read(client), read(client)]),
        );
        const [first, second] = await result;
        expect(calls).toHaveBeenCalledTimes(1);
        // The wire contract does not move: both reads answer 404.
        expect(failureTag(first)).toBe("HttpNotFound");
        expect(failureTag(second)).toBe("HttpNotFound");
      },
    );

    // #3059 review — the "no table" answer must never cost a team the table
    // it already has. A refresh that briefly answers empty keeps the cached
    // table and never writes the no-table note.
    it("keeps a cached table when a refresh answers empty", async () => {
      const answer: { getRanking: GetRanking } = {
        getRanking: () => Effect.succeed(rankingTables),
      };
      const { result, calls } = run(answer, (client) =>
        Effect.gen(function* () {
          const fresh = yield* read(client);
          answer.getRanking = () => Effect.succeed([]);
          yield* TestClock.adjust(DAY_MS + 60 * 60 * 1000); // past TTL.RANKING
          const stale = yield* read(client);
          const after = yield* read(client);
          const note = yield* (yield* KvCacheService).get(NOTE_KEY);
          return { reads: [fresh, stale, after], note };
        }),
      );
      const { reads, note } = await result;
      expect(calls).toHaveBeenCalledTimes(2); // the refresh really ran
      for (const answered of reads) {
        expect(answered._tag).toBe("Success");
        if (answered._tag === "Success") {
          expect(answered.success[0]?.competition_id).toBe(222464);
        }
      }
      expect(note).toBeNull();
    });

    // #3979 — a ported group's refresh holds its services. The runner here
    // only collects each refresh; the test then runs it in a fresh runtime
    // with no services at all, as `ctx.waitUntil` does after the request.
    // A refresh that asks for a service by tag dies with "Service not found".
    it("refreshes a stale table with no services around it", async () => {
      const forked: Effect.Effect<void, unknown, PsdRefreshEnv>[] = [];
      const collect = Layer.succeed(BackgroundRunnerService, {
        fork: (_label, effect) => Effect.sync(() => void forked.push(effect)),
      });
      const newer = [
        {
          ...rankingTables[0]!,
          entries: [{ ...rankingTables[0]!.entries[0]!, points: 51 }],
        },
      ];
      const answer: { getRanking: GetRanking } = {
        getRanking: () => Effect.succeed(rankingTables),
      };
      const { result, calls } = run(
        answer,
        (client) =>
          Effect.gen(function* () {
            yield* read(client);
            answer.getRanking = () => Effect.succeed(newer);
            yield* TestClock.adjust(DAY_MS + 60 * 60 * 1000); // past TTL.RANKING
            const stale = yield* read(client);
            const detached = forked.splice(0);
            yield* Effect.promise(() =>
              Promise.all(
                detached.map((refresh) =>
                  Effect.runPromise(refresh as Effect.Effect<void, unknown>),
                ),
              ),
            );
            return { stale, after: yield* read(client), detached };
          }),
        collect,
      );
      const { stale, after, detached } = await result;
      expect(detached.length).toBeGreaterThan(0);
      expect(calls).toHaveBeenCalledTimes(2); // the detached refresh reached PSD
      expect(
        stale._tag === "Success" && stale.success[0]?.entries[0]?.points,
      ).toBe(48);
      expect(
        after._tag === "Success" && after.success[0]?.entries[0]?.points,
      ).toBe(51);
    });

    // #3059 follow-up — "stale is the floor" (#2321) for the note too. Once
    // it expires, the next read needs PSD; if PSD is down at that moment the
    // team still has no table, so the expired note answers.
    describe("an expired no-table note", () => {
      const withExpiredNote = (getRanking: GetRanking) =>
        run({ getRanking }, (client) =>
          Effect.gen(function* () {
            yield* TestClock.adjust(2 * DAY_MS);
            yield* (yield* KvCacheService).set(
              NOTE_KEY,
              String(DAY_MS - 60 * 60 * 1000), // 25 h ago
              60,
            );
            return yield* read(client);
          }),
        );

      it("still answers 404 when PSD is down", async () => {
        const { result, calls } = withExpiredNote(psdDown);
        expect(failureTag(await result)).toBe("HttpNotFound");
        expect(calls).toHaveBeenCalledTimes(1); // it did try PSD first
      });

      it("gives way to a table PSD now publishes", async () => {
        const { result } = withExpiredNote(() => Effect.succeed(rankingTables));
        expect((await result)._tag).toBe("Success");
      });
    });
  });
};
