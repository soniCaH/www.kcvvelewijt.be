/**
 * The one Sanity client of the Worker (#3986). The two Sanity services
 * (`projection.ts`, `mutation.ts`), the search-index sweep and both webhooks
 * read the client from here; none of them calls `createClient`. A test gives a
 * fake client with `SanityClientService.layerTest`.
 */
import { createClient, type SanityClient } from "@sanity/client";
import { Context, Effect, Layer, Result, type Config } from "effect";
import { logConfigError } from "../config";
import { sanityClientConfig } from "./config";

export class SanityClientService extends Context.Service<
  SanityClientService,
  {
    /**
     * The client, built on its first read and shared after that. A service
     * layer is built for every request, so a missing SANITY_PROJECT_ID or
     * SANITY_DATASET must not fail there (#3880): it fails the read that
     * needs Sanity, with the ConfigError that names the var. The error is
     * logged once per build.
     */
    readonly client: Effect.Effect<SanityClient, Config.ConfigError>;
  }
>()("@kcvv/api/SanityClientService") {
  static readonly layer = Layer.effect(
    SanityClientService,
    Effect.gen(function* () {
      const config = yield* sanityClientConfig.pipe(
        Effect.tapError(logConfigError),
        Effect.result,
      );
      const holder: { client?: SanityClient } = {};
      return SanityClientService.of({
        client: Result.isFailure(config)
          ? Effect.fail(config.failure)
          : Effect.sync(
              () =>
                (holder.client ??= createClient({
                  ...config.success,
                  useCdn: false,
                })),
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
