/**
 * Live background-refresh runner (see background.ts for the seam + rationale).
 *
 * Runs each SWR refresh on a layer built straight from `env` — independent of
 * the per-request Effect runtime, which `index.ts` disposes in a `finally` — and
 * keeps the isolate alive with `ctx.waitUntil`. Imported only by the worker
 * entry, so pulling in the full PSD read stack here can't create an import cycle
 * with `cache/kv-cache.ts`.
 */
import { Effect, Layer } from "effect";
import { WorkerEnvLive, type WorkerEnv } from "../env";
import { KvCacheLive } from "../cache/kv-cache";
import { SanityProjectionLive } from "../sanity/projection";
import { PsdServiceLive } from "./service";
import { PsdGateLive } from "./gate";
import { BackgroundRunnerService, type BackgroundRunner } from "./background";
import { VectorizeServiceLive } from "../search/vectorize";

/** Every service a background refresh may need, exposing every PsdRefreshEnv
 * member — the PSD read stack plus VectorizeService, since `handlers/related.ts`
 * also refreshes through this runner (see the comment on PsdRefreshEnv). */
const backgroundStackLayer = (env: WorkerEnv) =>
  PsdServiceLive.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        KvCacheLive,
        PsdGateLive,
        SanityProjectionLive,
        VectorizeServiceLive,
      ),
    ),
    // VectorizeServiceLive now needs KvCacheService itself (#2873, manifest
    // marker recording) — its own `KvCacheLive` sibling above is merged, not
    // wired to it, so this second provide resolves that leftover requirement
    // the same way `Layer.mergeAll` never auto-connects sibling layers.
    Layer.provide(KvCacheLive),
    Layer.provideMerge(WorkerEnvLive(env)),
  );

const makeBackgroundRunner = (
  env: WorkerEnv,
  ctx: ExecutionContext,
): BackgroundRunner => {
  const layer = backgroundStackLayer(env);
  return {
    fork: (label, effect) =>
      Effect.sync(() => {
        ctx.waitUntil(
          Effect.runPromise(Effect.scoped(Effect.provide(effect, layer))).catch(
            (e: unknown) =>
              console.error(
                `[bg:${label}]`,
                e instanceof Error ? (e.stack ?? e.message) : String(e),
              ),
          ),
        );
      }),
  };
};

export const BackgroundRunnerLive = (env: WorkerEnv, ctx: ExecutionContext) =>
  Layer.succeed(BackgroundRunnerService, makeBackgroundRunner(env, ctx));

/**
 * SPIKE #3957: the thin runner of decision 3 (#3956). No second service
 * stack: a refresh already holds its services, so it gets only the env layer
 * (the config provider). A refresh that still asks for a service by tag dies
 * here with "Service not found"; the cast hides that from the compiler on
 * purpose, the proof test is what catches it.
 */
export const BackgroundRunnerThinLive = (
  env: WorkerEnv,
  ctx: Pick<ExecutionContext, "waitUntil">,
) =>
  Layer.succeed(BackgroundRunnerService, {
    fork: (label, effect) =>
      Effect.sync(() => {
        ctx.waitUntil(
          Effect.runPromise(
            Effect.provide(
              effect as Effect.Effect<void, unknown>,
              WorkerEnvLive(env),
            ),
          ).catch((e: unknown) =>
            console.error(
              `[bg:${label}]`,
              e instanceof Error ? (e.stack ?? e.message) : String(e),
            ),
          ),
        );
      }),
  });
