/**
 * Background refresh runner — the stale-while-revalidate execution seam.
 *
 * When a soft-lapsed key is read, the cache serves stale INSTANTLY and schedules
 * the refresh here. The refresh must survive the response returning: the
 * per-request Effect runtime is `dispose()`d in a `finally`, so a fiber forked on
 * it would be interrupted. The runner therefore runs the refresh on a runtime of
 * its own and extends the isolate's life with `ctx.waitUntil` (#3957, #4011).
 *
 * The refresh holds its services: the cache logic and the fetch effect were
 * built from the request's services, so a refresh needs nothing from its
 * context but the config. The runner gives it exactly that, the env layer
 * (`WorkerEnvService.layer`), and builds no service of its own. A refresh
 * that asks for a service by tag does not compile: `fork` takes an effect with
 * requirement `never`.
 *
 * This module is a leaf (it reads `env.ts` only) so `cache/kv-cache.ts` can
 * depend on the tag without a `kv-cache → background → service → kv-cache`
 * runtime cycle.
 */
import { Context, Effect, Layer } from "effect";
import { WorkerEnvService, type WorkerEnv } from "../env";

/** A refresh has requirement `never`: it holds its services (#4011). */
type Fork = (
  label: string,
  effect: Effect.Effect<void, unknown>,
) => Effect.Effect<void>;

export interface BackgroundRunner {
  /** Fire-and-forget a refresh on a runtime of its own via `ctx.waitUntil`. */
  readonly fork: Fork;
}

/**
 * Runs each refresh inline, in the caller's fiber. A typed failure is logged,
 * as the real runner does; a defect is not caught, so a refresh that dies
 * fails the read and turns the test red.
 */
export const inlineRunner: BackgroundRunner = {
  fork: Effect.fn("BackgroundRunnerService.fork")(function* (label, effect) {
    yield* effect.pipe(
      Effect.catch((error) => Effect.logError(`[bg:${label}]`, error)),
    );
  }),
};

export class BackgroundRunnerService extends Context.Service<
  BackgroundRunnerService,
  BackgroundRunner
>()("@kcvv/api/BackgroundRunnerService") {
  /**
   * The Worker's runner: each refresh goes to `ctx.waitUntil` on a runtime of
   * its own, with the env layer for its config reads. Every entry point that
   * forks a refresh gives it its own `env` and `ctx`.
   */
  static readonly layer = (env: WorkerEnv, ctx: ExecutionContext) => {
    const envLayer = WorkerEnvService.layer(env);
    return Layer.succeed(BackgroundRunnerService, {
      fork: Effect.fn("BackgroundRunnerService.fork")(
        function* (label, effect) {
          ctx.waitUntil(
            Effect.runPromise(effect.pipe(Effect.provide(envLayer))).catch(
              (e: unknown) =>
                console.error(
                  `[bg:${label}]`,
                  e instanceof Error ? (e.stack ?? e.message) : String(e),
                ),
            ),
          );
        },
      ),
    });
  };

  /** {@link inlineRunner}, for tests. */
  static readonly layerTest = Layer.succeed(
    BackgroundRunnerService,
    inlineRunner,
  );
}
