import { Context, Effect, Layer } from "effect";
import { WorkerEnvService } from "../env";

/**
 * The two Workers Rate Limiting bindings of `/search` (#3468), as one service:
 * `visitor` is `SEARCH_IP_LIMITER` (10 per 60 s, per client), `global` is
 * `SEARCH_GLOBAL_LIMITER` (120 per 60 s, on a cache miss only). The group
 * reads this service, never the bindings.
 */
export interface SearchRateLimiterServiceInterface {
  /**
   * One check: `true` when `key` may go on. Fails open on a binding error:
   * the AI daily cap (`ai-answer.ts`) stays as the backstop, and search
   * stays up.
   */
  readonly allowed: (
    limiter: "visitor" | "global",
    key: string,
  ) => Effect.Effect<boolean>;
}

export class SearchRateLimiterService extends Context.Service<
  SearchRateLimiterService,
  SearchRateLimiterServiceInterface
>()("@kcvv/api/SearchRateLimiterService") {
  static readonly layer = Layer.effect(
    SearchRateLimiterService,
    Effect.gen(function* () {
      const env = yield* WorkerEnvService;
      const allowed = Effect.fn("SearchRateLimiterService.allowed")(function* (
        limiter: "visitor" | "global",
        key: string,
      ) {
        const binding =
          limiter === "visitor"
            ? env.SEARCH_IP_LIMITER
            : env.SEARCH_GLOBAL_LIMITER;
        return yield* Effect.tryPromise(() => binding.limit({ key })).pipe(
          Effect.map((outcome) => outcome.success),
          Effect.catch((cause) =>
            Effect.logWarning(`[search] rate limiter failed for "${key}"`, {
              cause,
            }).pipe(Effect.as(true)),
          ),
        );
      });
      return SearchRateLimiterService.of({ allowed });
    }),
  );
}
