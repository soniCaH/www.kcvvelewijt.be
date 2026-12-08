import { Effect } from "effect";
import {
  SanityService,
  type GroqCacheOptions,
  type SanityReadError,
} from "./sanity-service";

export {
  readPreviewMode,
  SanityReadError,
  type GroqCacheOptions,
} from "./sanity-service";

/**
 * The old way to read Sanity, kept as a thin call through `SanityService`
 * until the last repository moves (#3996). New code requires `SanityService`
 * and calls `query`: `lib/repositories/sponsor.repository.ts` is the example.
 *
 * It provides the service itself, so a repository that still uses it keeps
 * its `never` requirement.
 */
export const fetchGroq = <T>(
  query: string,
  params?: Record<string, unknown>,
  options?: GroqCacheOptions,
): Effect.Effect<T, SanityReadError> =>
  Effect.gen(function* () {
    const sanity = yield* SanityService;
    // The old callers name their result type themselves, as before.
    return (yield* sanity.query(query, params, options)) as T;
  }).pipe(Effect.provide(SanityService.layer));
