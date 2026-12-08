/**
 * The one Sanity client of the Worker (#3986). The two Sanity services
 * (`projection.ts`, `mutation.ts`), the search-index sweep and both webhooks
 * read the client from here; none of them calls `createClient`. A test gives a
 * fake client with `SanityClientService.layerTest`.
 */
import { createClient, type SanityClient } from "@sanity/client";
import {
  Context,
  Effect,
  Layer,
  Result,
  Schema as S,
  type Config,
} from "effect";
import { logConfigError } from "../config";
import { sanityClientConfig } from "./config";

/** `createClient` refused its config (a malformed project id or dataset). */
export class SanityClientError extends S.TaggedError<SanityClientError>()(
  "SanityClientError",
  { message: S.String, cause: S.optional(S.Defect()) },
) {}

/** A client that cannot be built is a deploy mistake: log it and die, as a
 * missing var does. */
export const dieOnClientError = <A, R>(
  read: Effect.Effect<A, Config.ConfigError | SanityClientError, R>,
): Effect.Effect<A, never, R> =>
  read.pipe(
    Effect.tapError((error) =>
      Effect.logError(`[sanity] cannot build the client: ${error}`),
    ),
    Effect.orDie,
  );

export class SanityClientService extends Context.Service<
  SanityClientService,
  {
    /**
     * The client, built on its first read and shared after that. A service
     * layer is built for every request, so a missing SANITY_PROJECT_ID or
     * SANITY_DATASET must not fail there (#3880): it fails the read that
     * needs Sanity, with the ConfigError that names the var. The error is
     * logged once per build. A config `createClient` refuses fails the read
     * too, with a `SanityClientError`, never as a defect.
     */
    readonly client: Effect.Effect<
      SanityClient,
      Config.ConfigError | SanityClientError
    >;
  }
>()("@kcvv/api/SanityClientService") {
  static readonly layer = Layer.effect(
    SanityClientService,
    Effect.gen(function* () {
      const config = yield* sanityClientConfig.pipe(
        Effect.tapError(logConfigError),
        Effect.result,
      );
      return SanityClientService.of({
        client: Result.isFailure(config)
          ? Effect.fail(config.failure)
          : yield* Effect.cached(
              Effect.try({
                try: () => createClient({ ...config.success, useCdn: false }),
                catch: (cause) =>
                  new SanityClientError({
                    message: "Failed to create the Sanity client",
                    cause,
                  }),
              }),
            ),
      });
    }),
  );

  /** A fake client, for a test: the real code runs, only Sanity is fake. */
  static readonly layerTest = (client: Partial<SanityClient>) =>
    Layer.succeed(
      SanityClientService,
      SanityClientService.of({
        client: Effect.succeed(client as SanityClient),
      }),
    );
}
