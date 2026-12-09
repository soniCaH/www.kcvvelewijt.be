/**
 * The related group, in the target shape (#3984): the build function reads
 * the services once, the cache is `TypedKvCacheService.typed(schema)`, and the
 * refresh holds the Vectorize service it was built with. The test goes through
 * `HttpApiTest` over a fake Vectorize (`tests/related.scenario.ts`).
 */
import { Effect, Schema as S } from "effect";
import { HttpApiBuilder } from "effect/http-api";
import {
  HttpServiceUnavailable,
  PsdApi,
  RelatedItem,
} from "@kcvv/api-contract";
import { handleRelated, NoRelatedItems } from "../search/related-handler";
import { TTL, TypedKvCacheService } from "../cache/kv-cache";
import { VectorizeService } from "../search/vectorize";

const DEFAULT_LIMIT = 3;
const MAX_LIMIT = 5; // upper bound from S.check(S.isBetween({ minimum: 1, maximum: 5 })) in api-contract

// Module scope: `typed` memoises its decoder by schema identity, and the build
// function runs on every request.
const RelatedItems = S.Array(RelatedItem);

export const RelatedHandlers = HttpApiBuilder.group(
  PsdApi,
  "related",
  Effect.fn(function* (handlers) {
    const vectorize = yield* VectorizeService;
    // `fetch` needs Vectorize, not PSD — its outcome must never speak for PSD
    // health (`psdBacked`, #2868 review).
    const relatedCache = (yield* TypedKvCacheService).typed(RelatedItems, {
      psdBacked: false,
    });

    const getRelated = (request: { id: string; limit: number }) => {
      const cacheKey = `related:${request.id}:max`;
      // An empty result is returned but never stored (#3468): storing it let any
      // made-up id buy a KV write, and hid a just-published article's related
      // items for the whole TTL. Failing the fetch keeps it out of KV.
      const fetchNonEmpty = handleRelated(vectorize, {
        id: request.id,
        limit: MAX_LIMIT,
      }).pipe(
        Effect.filterOrFail(
          (items) => items.length > 0,
          () => new NoRelatedItems({ message: "No related items" }),
        ),
      );
      return relatedCache
        .getOrFetch(cacheKey, fetchNonEmpty, TTL.RELATED, undefined, {
          // "No related items" is an answer, not an outage: a stale entry is
          // kept with a plain WARN, and the failure is never counted as one.
          shouldServeStale: (error) => error._tag !== "NoRelatedItems",
        })
        .pipe(
          Effect.catchTag("NoRelatedItems", () => Effect.succeed([])),
          // Vectorize failing, a timed-out fetch or a spent budget: the declared
          // 503 (api-contract `related.ts`), not an `orDie` 500.
          Effect.tapError((error) =>
            Effect.logError(`[related] failed: ${error.message}`),
          ),
          Effect.mapError(
            () =>
              new HttpServiceUnavailable({
                error: "Related service unavailable",
              }),
          ),
          Effect.map((items) => items.slice(0, request.limit)),
        );
    };

    return handlers.handle("getRelated", ({ query }) =>
      getRelated({ id: query.id, limit: query.limit ?? DEFAULT_LIMIT }),
    );
  }),
);
