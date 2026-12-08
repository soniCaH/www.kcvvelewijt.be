/**
 * Runs the real `PsdService` for a test (#3980, spec #3965 seam 3). Fake only
 * at the edges: PSD answers through a fake `HttpClient`, Sanity through its
 * stub, the gate in memory, time through a `TestClock` set to `NOW`.
 *
 * The KV is the one edge that changes with the runtime: a scenario file takes
 * a `PsdWorld`. On Node it is an in-memory namespace; in workerd it is the
 * real `PSD_CACHE` binding, cleared before each read (the Cloudflare pool does
 * not clear it between tests of one file).
 */
import { Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { PsdService } from "../service";
import { PsdGateService } from "../gate";
import type { BffError } from "../errors";
import {
  KvCacheService,
  memoryNamespace,
  type KvCacheInterface,
} from "../../cache/kv-cache";
import { SanityProjection } from "../../sanity/projection";
import { makeTestEnvLayer, type TestEnv } from "../../test-helpers/env-layer";
import { makeSanityProjectionStub } from "../../test-helpers/sanity-projection-stub";
import {
  fakeHttpClient,
  type FakeAnswer,
} from "../../test-helpers/fake-http-client";

/** The instant every PSD test runs at. Fixtures are built around it. */
export const NOW = Date.parse("2025-03-01T12:00:00Z");
export const DAY_MS = 24 * 60 * 60 * 1000;

/** Where the KV of one run lives: a fresh, empty namespace per call. */
export interface PsdWorld {
  readonly freshKv: () => Promise<KVNamespace>;
}

/** One `set` the service made, as the cache saw it. */
export interface KvWrite {
  readonly key: string;
  readonly value: string;
  readonly ttl: number | undefined;
}

export interface PsdRun {
  /** What PSD answers, per URL. Default: every call fails the test loudly. */
  readonly answer?: (url: URL) => FakeAnswer | Promise<FakeAnswer>;
  /** KV keys present before the read. */
  readonly kv?: Readonly<Record<string, string>>;
  /** Sanity as the service sees it. Default: team "1" is visible. */
  readonly sanity?: Parameters<typeof makeSanityProjectionStub>[0];
  readonly env?: Partial<TestEnv>;
  /** Changes how the cache behaves, for a test of a failing KV. */
  readonly wrapKv?: (real: KvCacheInterface) => KvCacheInterface;
}

const noPsd = (url: URL): FakeAnswer => {
  throw new Error(`unexpected PSD call: ${url.pathname}${url.search}`);
};

/**
 * Runs `program` against the real `PsdService`. Returns the result (an
 * Effect `Result`, never a rejection), every PSD URL called, every KV write,
 * and the namespace, so a test can read what was stored.
 */
export const runPsd =
  (world: PsdWorld) =>
  async <A>(
    program: (psd: PsdService["Service"]) => Effect.Effect<A, BffError>,
    run: PsdRun = {},
  ) => {
    const namespace = await world.freshKv();
    for (const [key, value] of Object.entries(run.kv ?? {})) {
      await namespace.put(key, value);
    }
    const http = fakeHttpClient(run.answer ?? noPsd);
    const writes: KvWrite[] = [];
    const recordingKv = Layer.effect(
      KvCacheService,
      Effect.gen(function* () {
        const real = yield* KvCacheService;
        const kv = run.wrapKv ? run.wrapKv(real) : real;
        return KvCacheService.of({
          ...kv,
          set: (key, value, ttl) => {
            writes.push({ key, value, ttl });
            return kv.set(key, value, ttl);
          },
        });
      }),
    ).pipe(Layer.provide(KvCacheService.layer));

    const layer = PsdService.layerWithoutDependencies.pipe(
      Layer.provideMerge(
        Layer.mergeAll(
          http.layer,
          recordingKv,
          PsdGateService.layerMemory(),
          Layer.succeed(
            SanityProjection,
            makeSanityProjectionStub({
              getVisibleTeamPsdIds: () => Effect.succeed(["1"]),
              ...run.sanity,
            }),
          ),
        ),
      ),
      // Config is read per call, so the env reaches the call too.
      Layer.provideMerge(
        makeTestEnvLayer({
          SANITY_PROJECT_ID: "test-project",
          ...run.env,
          PSD_CACHE: namespace,
        }),
      ),
      Layer.provideMerge(TestClock.layer()),
    );

    const result = await Effect.runPromise(
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW);
        return yield* Effect.result(program(yield* PsdService));
      }).pipe(Effect.provide(layer)),
    );
    return { result, calls: http.calls, writes, namespace };
  };

/** The Node world: a fresh in-memory namespace per run. */
export const nodeWorld: PsdWorld = { freshKv: async () => memoryNamespace() };
