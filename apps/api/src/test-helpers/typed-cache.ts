import { Effect, Option, Schema as S } from "effect";
import {
  TypedKvCacheService,
  type GetOrFetchOptions,
  type TypedCacheOptions,
} from "../cache/kv-cache";
import { BackgroundRunnerService, inlineRunner } from "../psd/background";

/**
 * The cache logic of one schema over the services the test puts in context
 * (`KvCacheService`, `PsdGateService`, an `HttpClient`, and optionally a
 * `BackgroundRunnerService`; none → the refresh runs inline). For the tests of
 * the cache itself, which vary the layers around each call. A handler group
 * reads `TypedKvCacheService` once, at build, instead.
 */
export const typedCacheFromContext = <A, I>(
  schema: S.Codec<A, I>,
  options?: TypedCacheOptions,
) => ({
  getOrFetch: <E>(
    key: string,
    fetch: Effect.Effect<A, E>,
    softTtl: number | ((value: A, now: number) => number),
    hardTtl?: number,
    fetchOptions?: GetOrFetchOptions<A, E>,
  ) =>
    Effect.gen(function* () {
      const runner = Option.getOrElse(
        yield* Effect.serviceOption(BackgroundRunnerService),
        () => inlineRunner,
      );
      const { typed } = yield* TypedKvCacheService.pipe(
        Effect.provide(TypedKvCacheService.layerWithoutDependencies),
        Effect.provideService(BackgroundRunnerService, runner),
      );
      return yield* typed(schema, options).getOrFetch(
        key,
        fetch,
        softTtl,
        hardTtl,
        fetchOptions,
      );
    }),
});
