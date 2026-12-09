/**
 * The related group's tests (#3468, #3493, #3984), run on Node
 * (`related.test.ts`) and in real workerd (`related.workerd.test.ts`). They go
 * through `HttpApiTest` over fake services: the real group, the real
 * `TypedKvCacheService`, the KV of a `KvWorld` (memory on Node, the real
 * `PSD_CACHE` in workerd), an in-memory gate, the inline runner, a `TestClock`,
 * and a fake Vectorize (it has no local emulation).
 */
import { describe, expect, it, vi } from "vitest";
import { Effect, Layer } from "effect";
import { HttpServer } from "effect/http";
import { HttpApiTest } from "effect/http-api";
import { TestClock } from "effect/testing";
import { PsdApi } from "@kcvv/api-contract";
import { RelatedHandlers } from "../related";
import { KvCacheService, TypedKvCacheService } from "../../cache/kv-cache";
import { PsdGateService } from "../../psd/gate";
import {
  BackgroundRunnerService,
  type PsdRefreshEnv,
} from "../../psd/background";
import {
  VectorizeError,
  VectorizeService,
  type VectorizeMatch,
  type VectorRecord,
} from "../../search/vectorize";
import { makeTestEnvLayer } from "../../test-helpers/env-layer";
import type { KvWorld } from "../../test-helpers/kv-world";
import { fakeSlack } from "../../test-helpers/fake-slack";

const FAKE_VECTOR = Array.from({ length: 1024 }, () => 0.1);
const HOUR_MS = 60 * 60 * 1000;
const CACHE_KEY = "related:doc-1:max";

const article = (id: string, score: number, title = id): VectorizeMatch => ({
  id,
  score,
  metadata: { slug: id, type: "article", title, excerpt: `Ex ${id}` },
});

/** The index as the group sees it: what `doc-1` is related to. May change between reads. */
interface Index {
  related: readonly VectorizeMatch[];
  failing?: "getByIds" | "query";
}

const makeVectorize = (index: Index) => {
  const getByIds = vi.fn((ids: string[]) =>
    index.failing === "getByIds"
      ? Effect.fail(new VectorizeError({ message: "down" }))
      : Effect.succeed(
          [
            ...(index.related.length > 0
              ? [{ id: "doc-1", values: FAKE_VECTOR, metadata: {} }]
              : []),
            ...index.related.map((m): VectorRecord => ({
              id: m.id,
              values: FAKE_VECTOR,
              metadata: m.metadata ?? {},
            })),
          ].filter((record) => ids.includes(record.id)),
        ),
  );
  const query = vi.fn(() =>
    index.failing === "query"
      ? Effect.fail(new VectorizeError({ message: "down" }))
      : Effect.succeed([...index.related]),
  );
  return { getByIds, query };
};

const relatedClient = HttpApiTest.groups(PsdApi, ["related"]);
type Client = Effect.Success<typeof relatedClient>;

/** Runs `program` with the related client and the services behind it. */
const runIn =
  (world: KvWorld) =>
  async <A, E>(
    index: Index,
    program: (client: Client) => Effect.Effect<A, E, KvCacheService>,
    options: {
      readonly runner?: Layer.Layer<BackgroundRunnerService>;
      readonly gate?: Layer.Layer<PsdGateService>;
    } = {},
  ) => {
    const vectorize = makeVectorize(index);
    const env = makeTestEnvLayer({ PSD_CACHE: await world.freshKv() });
    const services = Layer.mergeAll(
      VectorizeService.layerTest(vectorize),
      TypedKvCacheService.layerWithoutDependencies,
    ).pipe(
      Layer.provideMerge(
        Layer.mergeAll(
          KvCacheService.layer.pipe(Layer.provide(env)),
          // The cache's Slack pings go to a fake client, never the network.
          fakeSlack().layer,
          options.gate ?? PsdGateService.layerMemory(),
          options.runner ?? BackgroundRunnerService.layerTest,
        ),
      ),
    );
    const layer = RelatedHandlers.pipe(
      Layer.provideMerge(services),
      Layer.provideMerge(env),
      Layer.provideMerge(HttpServer.layerServices),
      Layer.provideMerge(TestClock.layer()),
    );
    const result = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          return yield* program(yield* relatedClient);
        }),
      ).pipe(Effect.provide(layer)),
    );
    return { result, ...vectorize };
  };

const read = (client: Client, id = "doc-1", limit = 4) =>
  Effect.result(client.related.getRelated({ query: { id, limit } }));

const stored = (key: string) =>
  Effect.gen(function* () {
    return yield* (yield* KvCacheService).get(key);
  });

export const relatedScenarios = (world: KvWorld) => {
  const run = runIn(world);
  describe("related group", () => {
    const three = [
      article("doc-2", 0.9, "Art 2"),
      article("doc-3", 0.85, "Art 3"),
      {
        id: "doc-4",
        score: 0.8,
        metadata: {
          slug: "page-4",
          type: "page",
          title: "Page 4",
          excerpt: "Ex 4",
        },
      },
    ];

    it("answers the related items, with every field of the contract", async () => {
      const { result } = await run({ related: [article("doc-2", 0.8)] }, read);
      expect(result).toMatchObject({
        success: [
          {
            id: "doc-2",
            slug: "doc-2",
            type: "article",
            score: 0.8,
            title: "doc-2",
            excerpt: "Ex doc-2",
            imageUrl: null,
          },
        ],
      });
    });

    it("keeps every item up to the maximum, and slices the answer to the limit asked", async () => {
      const once = await run({ related: three }, (client) =>
        read(client, "doc-1", 1),
      );
      const twice = await run({ related: three }, (client) =>
        Effect.gen(function* () {
          const first = yield* read(client, "doc-1", 1);
          const keptInKv = yield* stored(CACHE_KEY);
          const second = yield* read(client, "doc-1", 4);
          return { first, keptInKv, second };
        }),
      );
      expect(twice.result.first).toMatchObject({ success: [{ id: "doc-2" }] });
      expect(twice.result.keptInKv).toContain("doc-4");
      expect(twice.result.second).toMatchObject({
        success: [{ id: "doc-2" }, { id: "doc-3" }, { id: "doc-4" }],
      });
      // The second read, with a bigger limit, is a cache hit: no more Vectorize calls.
      expect(twice.getByIds.mock.calls.length).toBe(
        once.getByIds.mock.calls.length,
      );
      expect(twice.query.mock.calls.length).toBe(once.query.mock.calls.length);
    });

    // #3468 — storing an empty result let any made-up id buy a KV write, and
    // hid a just-published article's related items for the whole TTL.
    it("returns [] for an id with no related items, and never stores it", async () => {
      const { result } = await run({ related: [] }, (client) =>
        Effect.gen(function* () {
          const answer = yield* read(client, "doc-new", 3);
          return { answer, kept: yield* stored("related:doc-new:max") };
        }),
      );
      expect(result.answer).toMatchObject({ success: [] });
      expect(result.kept).toBeNull();
    });

    // `psdBacked: false`: neither an empty answer nor a Vectorize failure may
    // open or close a PSD outage.
    it.each<[string, Index]>([
      ["an empty result", { related: [] }],
      [
        "a Vectorize failure on a cold read",
        { related: [article("doc-2", 0.9)], failing: "query" },
      ],
    ])("%s reports no PSD outage to the gate", async (_label, index) => {
      const reportOutcome = vi.fn(() =>
        Effect.succeed({ incidentOpen: false }),
      );
      const spyGate = Layer.effect(
        PsdGateService,
        Effect.map(PsdGateService, (real) => ({ ...real, reportOutcome })),
      ).pipe(Layer.provide(PsdGateService.layerMemory()));

      const { result } = await run(
        index,
        (client) => read(client, "doc-1", 3),
        {
          gate: spyGate,
        },
      );

      if (index.failing)
        expect(result).toMatchObject({
          failure: { _tag: "HttpServiceUnavailable" },
        });
      expect(reportOutcome).not.toHaveBeenCalled();
    });

    // #3467: a stale read serves the stale items and refreshes behind it, so a
    // refresh that comes back empty only fails (and is logged), it never
    // replaces what is stored.
    it("a stale entry whose refresh comes back empty is served stale", async () => {
      const index: Index = { related: [article("doc-2", 0.9)] };
      const { result } = await run(index, (client) =>
        Effect.gen(function* () {
          yield* read(client);
          index.related = [];
          yield* TestClock.adjust(7 * HOUR_MS); // past TTL.RELATED (6 h)
          return yield* read(client);
        }),
      );
      expect(result).toMatchObject({ success: [{ id: "doc-2" }] });
    });

    // #3984 — a ported group's refresh holds its services. The runner here only
    // collects each refresh; the test then runs it in a fresh runtime with no
    // services at all, as `ctx.waitUntil` does after the request. A refresh that
    // asks for a service by tag dies with "Service not found".
    it("refreshes a stale entry with no services around it", async () => {
      const forked: Effect.Effect<void, unknown, PsdRefreshEnv>[] = [];
      const collect = Layer.succeed(BackgroundRunnerService, {
        fork: (_label, effect) => Effect.sync(() => void forked.push(effect)),
      });
      const index: Index = { related: [article("doc-2", 0.9, "Old")] };
      const { result, getByIds } = await run(
        index,
        (client) =>
          Effect.gen(function* () {
            yield* read(client);
            index.related = [article("doc-2", 0.9, "New")];
            yield* TestClock.adjust(7 * HOUR_MS);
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
        { runner: collect },
      );
      expect(result.detached.length).toBeGreaterThan(0);
      expect(getByIds.mock.calls.length).toBeGreaterThan(2); // the refresh reached Vectorize
      expect(result.stale).toMatchObject({ success: [{ title: "Old" }] });
      expect(result.after).toMatchObject({ success: [{ title: "New" }] });
    });

    // #3493 — a Vectorize failure is the declared 503, never an `orDie` 500.
    it.each(["getByIds", "query"] as const)(
      "answers 503 when Vectorize %s fails",
      async (failing) => {
        const { result } = await run(
          { related: [article("doc-2", 0.9)], failing },
          read,
        );
        expect(result).toMatchObject({
          failure: {
            _tag: "HttpServiceUnavailable",
            error: "Related service unavailable",
          },
        });
      },
    );
  });
};
