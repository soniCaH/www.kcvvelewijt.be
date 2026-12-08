/**
 * Live background-refresh runner (see background.ts for the seam + rationale).
 *
 * Runs each SWR refresh on a layer built straight from `env` and keeps the
 * isolate alive with `ctx.waitUntil`. That layer builds KV, the gate, PSD, the
 * Sanity projection and Vectorize for every refresh, independent of the
 * per-request runtime, which `worker.ts` disposes in a `finally`. A by-tag
 * refresh finds its services there. A refresh from a ported group (ranking,
 * #3979) holds the request's services and asks for none by tag, so for it that
 * layer goes unused until #4011 removes it. Imported only by the worker entry,
 * so pulling in the full PSD read stack here can't create an import cycle with
 * `cache/kv-cache.ts`.
 */
import { Effect, Layer } from "effect";
import { WorkerEnvService, type WorkerEnv } from "../env";
import { KvCacheService } from "../cache/kv-cache";
import { SanityProjectionService } from "../sanity/projection";
import { PsdService } from "./service";
import { PsdGateService } from "./gate";
import {
  BackgroundRunnerService,
  type BackgroundRunner,
  type PsdRefreshEnv,
} from "./background";
import { VectorizeServiceLive } from "../search/vectorize";

/** Every service a background refresh may need, exposing every PsdRefreshEnv
 * member — the PSD read stack plus VectorizeService, since `handlers/related.ts`
 * also refreshes through this runner (see the comment on PsdRefreshEnv). */
const backgroundStackLayer = (env: WorkerEnv) =>
  PsdService.layer.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        KvCacheService.layer,
        PsdGateService.layer,
        SanityProjectionService.layer,
        VectorizeServiceLive,
      ),
    ),
    // VectorizeServiceLive now needs KvCacheService itself (#2873, manifest
    // marker recording) — its own `KvCacheService.layer` sibling above is merged, not
    // wired to it, so this second provide resolves that leftover requirement
    // the same way `Layer.mergeAll` never auto-connects sibling layers.
    Layer.provide(KvCacheService.layer),
    Layer.provideMerge(WorkerEnvService.layer(env)),
  );

const makeBackgroundRunner = (
  env: WorkerEnv,
  ctx: ExecutionContext,
): BackgroundRunner => {
  const layer = backgroundStackLayer(env);
  return {
    fork: Effect.fn("BackgroundRunnerService.fork")(function* (
      label: string,
      effect: Effect.Effect<void, unknown, PsdRefreshEnv>,
    ) {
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
