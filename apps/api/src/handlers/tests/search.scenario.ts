/**
 * The search group's tests (#3468, #3559, #3984), run on Node (`search.test.ts`)
 * and in real workerd (`search.workerd.test.ts`). They go through `HttpApiTest`
 * over fake services: the real group, the real `KvCacheService` over the KV of
 * a `KvWorld` (memory on Node, the real `PSD_CACHE` in workerd, which refuses a
 * key over 512 bytes), the real rate limiter over stub bindings, and a fake
 * Workers AI and Vectorize (neither has a local emulation).
 *
 * The group keys the per-visitor limit on the `x-kcvv-client-ip` header; the
 * generated client sends none, so these tests see `ip:unknown`. The header
 * itself is covered at the entry point (`tests/worker.workerd.test.ts`).
 */
import { describe, expect, it, vi } from "vitest";
import { Effect, Layer } from "effect";
import { HttpServer } from "effect/http";
import { HttpApiTest } from "effect/http-api";
import { TestClock } from "effect/testing";
import { PsdApi } from "@kcvv/api-contract";
import type { SearchRequest, TeamGuessRequest } from "@kcvv/api-contract";
import { SearchHandlers, searchCacheKey, teamGuessCacheKey } from "../search";
import { KvCacheService } from "../../cache/kv-cache";
import { makeTestEnvLayer } from "../../test-helpers/env-layer";
import type { KvWorld } from "../../test-helpers/kv-world";
import { EmbeddingService, EmbeddingError } from "../../search/embedding";
import { VectorizeService } from "../../search/vectorize";
import { AiAnswerService } from "../../search/ai-answer";
import { SearchRateLimiterService } from "../../search/rate-limiter";

/** Stub of the Workers Rate Limiting binding: `limit` calls per key. */
const stubLimiter = (limit: number) => {
  const seen = new Map<string, number>();
  return {
    limit: vi.fn(async ({ key }: { key: string }) => {
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      return { success: n <= limit };
    }),
  };
};

interface Options {
  readonly ipLimit?: number;
  readonly globalLimit?: number;
  readonly embedFails?: boolean;
  /** Top hit score; at or over LLM_SCORE_THRESHOLD an answer is asked for. */
  readonly score?: number;
  /** What generateAnswer yields — undefined is a dropped answer. */
  readonly answer?: string | undefined;
  /** What guessTeam yields — undefined is "not asked" (cap or AI error). */
  readonly guess?: string | null | undefined;
}

const searchClient = HttpApiTest.groups(PsdApi, ["search"]);
type Client = Effect.Success<typeof searchClient>;

/** Runs `program` with the search client and the services behind it. */
const runIn =
  (world: KvWorld) =>
  async <A, E>(
    opts: Options,
    program: (client: Client) => Effect.Effect<A, E>,
    limiters?: { readonly visitor?: RateLimit; readonly global?: RateLimit },
  ) => {
    const ipLimiter = stubLimiter(opts.ipLimit ?? 10);
    const globalLimiter = stubLimiter(opts.globalLimit ?? 120);
    const embed = vi.fn(() =>
      opts.embedFails
        ? Effect.fail(
            new EmbeddingError({
              message: "workers ai exploded: secret detail",
            }),
          )
        : Effect.succeed([0.1]),
    );
    const query = vi.fn(() =>
      Effect.succeed([
        {
          id: "doc-1",
          score: opts.score ?? 0.9,
          metadata: {
            slug: "kantine",
            type: "responsibility",
            title: "Kantine",
            excerpt: "Uitleg",
          },
        },
      ]),
    );
    const answer = "answer" in opts ? opts.answer : "Een antwoord.";
    const generateAnswer = vi.fn(() => Effect.succeed(answer));
    const guessValue = "guess" in opts ? opts.guess : "U9";
    const guessTeam = vi.fn(() => Effect.succeed(guessValue));
    const env = makeTestEnvLayer({
      PSD_CACHE: await world.freshKv(),
      SEARCH_IP_LIMITER:
        limiters?.visitor ?? (ipLimiter as unknown as RateLimit),
      SEARCH_GLOBAL_LIMITER:
        limiters?.global ?? (globalLimiter as unknown as RateLimit),
    });
    const services = Layer.mergeAll(
      KvCacheService.layer.pipe(Layer.provide(env)),
      SearchRateLimiterService.layer.pipe(Layer.provide(env)),
      EmbeddingService.layerTest({ embed }),
      VectorizeService.layerTest({ query }),
      AiAnswerService.layerTest({ generateAnswer, guessTeam }),
    );
    const layer = SearchHandlers.pipe(
      Layer.provideMerge(services),
      Layer.provideMerge(HttpServer.layerServices),
      Layer.provideMerge(TestClock.layer()),
    );
    const result = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          return yield* program(yield* searchClient);
        }),
      ).pipe(Effect.provide(layer)),
    );
    return {
      result,
      embed,
      query,
      generateAnswer,
      guessTeam,
      ipLimiter,
      globalLimiter,
    };
  };

const search = (
  client: Client,
  payload: Partial<typeof SearchRequest.Type> = {},
) =>
  Effect.result(
    client.search.search({
      payload: { query: "kantine", limit: 5, ...payload },
    }),
  );

const guess = (
  client: Client,
  payload: Partial<typeof TeamGuessRequest.Type> = {},
) =>
  Effect.result(
    client.search.teamGuess({
      payload: {
        query: "mijn zoon speelt bij de pupillen",
        ages: ["U8", "U9", "U10"],
        ...payload,
      },
    }),
  );

const TOO_MANY = {
  failure: {
    _tag: "HttpTooManyRequests",
    error: "Too many searches, try again in a minute",
  },
};

export const searchScenarios = (world: KvWorld) => {
  const run = runIn(world);

  describe("searchCacheKey", () => {
    const key = (request: typeof SearchRequest.Type) =>
      Effect.runPromise(searchCacheKey(request));

    it("normalises the query: trimmed, lowercased, whitespace collapsed", async () => {
      expect(await key({ query: "  Waar   is de\tKANTINE ", limit: 5 })).toBe(
        await key({ query: "waar is de kantine", limit: 5 }),
      );
    });

    it("keeps the prefix readable and hashes the query to SHA-256 hex", async () => {
      expect(
        await key({ query: "kantine", type: "article", limit: 3 }),
      ).toMatch(/^search:v1:article:3:[0-9a-f]{64}$/);
      expect(await key({ query: "kantine", limit: 5 })).toMatch(
        /^search:v1:all:5:[0-9a-f]{64}$/,
      );
    });
  });

  describe("search group — response cache (#3468)", () => {
    it("the same normalised query, type and limit makes no Embedding, Vectorize or AI call the second time", async () => {
      const {
        result: [first, second],
        embed,
        query,
        generateAnswer,
      } = await run({}, (client) =>
        Effect.all([
          // The contract refuses edge whitespace; `searchCacheKey` trims it anyway.
          search(client, { query: "Waar is de KANTINE" }),
          search(client, { query: "waar is de kantine" }),
        ]),
      );

      expect(second).toEqual(first);
      expect(second).toMatchObject({ success: { answer: "Een antwoord." } });
      expect(embed).toHaveBeenCalledTimes(1);
      expect(query).toHaveBeenCalledTimes(1);
      expect(generateAnswer).toHaveBeenCalledTimes(1);
    });

    it("a 1 024-character query is cached too", async () => {
      const query = "a".repeat(1024);
      const { embed } = await run({}, (client) =>
        Effect.all([search(client, { query }), search(client, { query })]),
      );
      expect(embed).toHaveBeenCalledTimes(1);
    });

    it("a response whose answer was dropped (cap, failure, timeout) is not stored", async () => {
      const { embed } = await run({ answer: undefined }, (client) =>
        Effect.all([search(client), search(client)]),
      );
      expect(embed).toHaveBeenCalledTimes(2);
    });

    it("a response that never asked for an answer is stored", async () => {
      const { embed, generateAnswer } = await run({ score: 0.4 }, (client) =>
        Effect.all([search(client), search(client)]),
      );
      expect(generateAnswer).not.toHaveBeenCalled();
      expect(embed).toHaveBeenCalledTimes(1);
    });

    it("a different limit or type is a different entry", async () => {
      const { embed } = await run({}, (client) =>
        Effect.all([
          search(client, { limit: 5 }),
          search(client, { limit: 3 }),
          search(client, { type: "article" }),
        ]),
      );
      expect(embed).toHaveBeenCalledTimes(3);
    });
  });

  describe("search group — rate limits (#3468)", () => {
    it("the 11th search from one client within the window is a 429 with the fixed body and no AI call", async () => {
      const { result, generateAnswer, ipLimiter } = await run(
        { ipLimit: 10 },
        (client) =>
          Effect.gen(function* () {
            yield* Effect.forEach(
              Array.from({ length: 10 }, (_, k) => k),
              (i) => search(client, { query: `q${i}` }),
            );
            return yield* search(client, { query: "q10" });
          }),
      );

      expect(result).toMatchObject(TOO_MANY);
      // Ten answers asked the AI, the eleventh did not.
      expect(generateAnswer).toHaveBeenCalledTimes(10);
      expect(ipLimiter.limit).toHaveBeenLastCalledWith({ key: "ip:unknown" });
    });

    it("the visitor limit runs before the cache: a cached query still counts", async () => {
      const { result } = await run({ ipLimit: 1 }, (client) =>
        Effect.all([search(client), search(client)]),
      );
      expect(result[1]).toMatchObject({
        failure: { _tag: "HttpTooManyRequests" },
      });
    });

    it("the global limit runs only on a cache miss", async () => {
      const { globalLimiter } = await run({}, (client) =>
        Effect.all([search(client), search(client)]),
      );
      expect(globalLimiter.limit).toHaveBeenCalledTimes(1);
      expect(globalLimiter.limit).toHaveBeenCalledWith({ key: "global" });
    });

    it("over the global limit → 429 and no AI call", async () => {
      const { result, embed, generateAnswer } = await run(
        { globalLimit: 0 },
        (client) => search(client),
      );
      expect(result).toMatchObject(TOO_MANY);
      expect(embed).not.toHaveBeenCalled();
      expect(generateAnswer).not.toHaveBeenCalled();
    });

    it("a limiter binding that fails lets the search through", async () => {
      const broken = {
        limit: async () => {
          throw new Error("binding down");
        },
      } as unknown as RateLimit;
      const { result } = await run({}, (client) => search(client), {
        visitor: broken,
        global: broken,
      });
      expect(result).toMatchObject({ success: { answer: "Een antwoord." } });
    });
  });

  describe("search group — 503 (#3468)", () => {
    it("answers exactly `Search service unavailable`, with no internal error text", async () => {
      const { result } = await run({ embedFails: true }, (client) =>
        search(client),
      );
      expect(result).toMatchObject({
        failure: { _tag: "HttpServiceUnavailable" },
      });
      if (result._tag === "Failure")
        expect(result.failure).toMatchObject({
          error: "Search service unavailable",
        });
    });
  });

  describe("team guess (#3559)", () => {
    it("answers the age the AI picked", async () => {
      const { result } = await run({ guess: "U9" }, (client) => guess(client));
      expect(result).toMatchObject({ success: { age: "U9" } });
    });

    it("cap reached or AI error → age null, never an error", async () => {
      const { result } = await run({ guess: undefined }, (client) =>
        guess(client),
      );
      expect(result).toMatchObject({ success: { age: null } });
    });

    it("caches a pick and a none under its own prefix, never a not-asked", async () => {
      const picked = await run({ guess: "U9" }, (client) =>
        Effect.all([
          guess(client),
          guess(client, { query: "Mijn zoon speelt bij de PUPILLEN" }),
        ]),
      );
      expect(picked.guessTeam).toHaveBeenCalledTimes(1);

      const none = await run({ guess: null }, (client) =>
        Effect.all([guess(client), guess(client)]),
      );
      expect(none.guessTeam).toHaveBeenCalledTimes(1);

      const notAsked = await run({ guess: undefined }, (client) =>
        Effect.all([guess(client), guess(client)]),
      );
      expect(notAsked.guessTeam).toHaveBeenCalledTimes(2);
    });

    it("a different team list is a different entry", async () => {
      const { guessTeam } = await run({}, (client) =>
        Effect.all([
          guess(client, { ages: ["U8", "U9"] }),
          guess(client, { ages: ["U9", "U10"] }),
        ]),
      );
      expect(guessTeam).toHaveBeenCalledTimes(2);
    });

    it("keys on the team list as a set: order and duplicates do not matter", async () => {
      const key = (ages: string[]) =>
        Effect.runPromise(teamGuessCacheKey({ query: "pupillen", ages }));
      expect(await key(["U10", "U9", "U9"])).toBe(await key(["U9", "U10"]));
    });

    it("keys on teamguess:v1: plus a SHA-256 hex digest", async () => {
      expect(
        await Effect.runPromise(
          teamGuessCacheKey({ query: "pupillen", ages: ["U9"] }),
        ),
      ).toMatch(/^teamguess:v1:[0-9a-f]{64}$/);
    });

    it("shares the per-visitor limit with /search: 429 and no AI call", async () => {
      const { result, guessTeam } = await run({ ipLimit: 1 }, (client) =>
        Effect.gen(function* () {
          yield* search(client);
          return yield* guess(client);
        }),
      );
      expect(result).toMatchObject({
        failure: { _tag: "HttpTooManyRequests" },
      });
      expect(guessTeam).not.toHaveBeenCalled();
    });

    it("over the global limit → 429 and no AI call", async () => {
      const { result, guessTeam } = await run({ globalLimit: 0 }, (client) =>
        guess(client),
      );
      expect(result).toMatchObject({
        failure: { _tag: "HttpTooManyRequests" },
      });
      expect(guessTeam).not.toHaveBeenCalled();
    });
  });
};
