/**
 * The forms group under test (#3985): the real `FormsHandlers` through
 * `HttpApiTest` over fake services, a fake `HttpClient` for Turnstile and a
 * `TestClock` set to the day the test names. Shared by `darts.scenario.ts` and
 * `forms.scenario.ts`; both run on Node and in real workerd.
 */
import { Effect, Layer, Logger } from "effect";
import { HttpServer } from "effect/http";
import { HttpApiTest } from "effect/http-api";
import { TestClock } from "effect/testing";
import { PsdApi } from "@kcvv/api-contract";
import { FormsHandlers } from "../forms";
import { KvCacheService, type KvCacheInterface } from "../../cache/kv-cache";
import {
  EmailTransportService,
  type EmailTransportInterface,
} from "../../email/resend";
import {
  SanityMutationService,
  type SanityMutationInterface,
} from "../../sanity/mutation";
import {
  SanityProjectionService,
  type SanityProjectionInterface,
} from "../../sanity/projection";
import { makeTestEnvLayer, type TestEnv } from "../../test-helpers/env-layer";
import { fakeHttpClient } from "../../test-helpers/fake-http-client";
import { noopDurableKv } from "../../test-helpers/kv-cache-mock";
import { makeSanityProjectionStub } from "../../test-helpers/sanity-projection-stub";

export const BEFORE_EVENT = new Date("2026-11-25T10:00:00Z");

export const formsClient = HttpApiTest.groups(PsdApi, ["forms"]);
export type FormsClient = Effect.Success<typeof formsClient>;

export interface FormsWorld {
  readonly projection?: Partial<SanityProjectionInterface>;
  readonly mutation?: Partial<SanityMutationInterface>;
  readonly dispatch?: EmailTransportInterface["dispatchEmail"];
  /** The KV copy of the routing config, as a raw string. */
  readonly cached?: string;
  readonly env?: Partial<TestEnv>;
  /** The `Clock` starts here; the default is before the EK Darts event. */
  readonly now?: Date;
  /** Receives each error-level log line. */
  readonly errors?: string[];
}

/** Runs `program` with the forms client over the services `world` describes. */
export const runForms = <A, E>(
  world: FormsWorld,
  program: (client: FormsClient) => Effect.Effect<A, E>,
) => {
  const mutation = {
    writeMembershipApplication: () => Effect.void,
    writeDartsSignup: () => Effect.void,
    ...world.mutation,
  } as unknown as SanityMutationInterface;
  const cache: KvCacheInterface = {
    get: () => Effect.succeed(world.cached ?? null),
    set: () => Effect.void,
    delete: () => Effect.void,
    durable: noopDurableKv,
  };
  const services = Layer.mergeAll(
    Layer.succeed(
      SanityProjectionService,
      makeSanityProjectionStub(world.projection),
    ),
    Layer.succeed(SanityMutationService, mutation),
    EmailTransportService.layerTest(world.dispatch),
    Layer.succeed(KvCacheService, cache),
    // no TURNSTILE_SECRET: verification is skipped by the dev flag, or refused
    fakeHttpClient(() => Response.json({ success: true })).layer,
    Logger.layer([
      Logger.make(({ logLevel, message }) => {
        if (logLevel === "Error") world.errors?.push(String([message].flat()));
      }),
    ]),
  );
  const layer = FormsHandlers.pipe(
    Layer.provideMerge(services),
    Layer.provideMerge(
      makeTestEnvLayer({ ALLOW_MISSING_FORM_SECRETS: "true", ...world.env }),
    ),
    Layer.provideMerge(HttpServer.layerServices),
    Layer.provideMerge(TestClock.layer()),
  );
  return Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        yield* TestClock.setTime((world.now ?? BEFORE_EVENT).getTime());
        return yield* program(yield* formsClient);
      }),
    ).pipe(Effect.provide(layer)),
  );
};
