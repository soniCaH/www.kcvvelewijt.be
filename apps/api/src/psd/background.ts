/**
 * Background refresh runner — the stale-while-revalidate execution seam.
 *
 * When a soft-lapsed key is read, the cache serves stale INSTANTLY and schedules
 * the refresh here. The refresh must survive the response returning: the
 * per-request Effect runtime is `dispose()`d in a `finally`, so a fiber forked on
 * it would be interrupted. The live runner (see background-live.ts) therefore
 * runs the refresh on a fresh layer built from `env` and extends the isolate's
 * life with `ctx.waitUntil` — both independent of the request runtime.
 *
 * This module is a leaf (type-only imports) so `cache/kv-cache.ts` can depend on
 * the tag without a `kv-cache → background → service → kv-cache` runtime cycle.
 */
import { Context, Effect, Layer } from "effect";
import type { WorkerEnvService } from "../env";
import type { KvCacheService } from "../cache/kv-cache";
import type { PsdService } from "./service";
import type { PsdGateService } from "./gate";

/**
 * Everything a by-tag background refresh may need; the live runner's layer
 * (see background-live.ts) provides every member. A group that reads its
 * services at build (ranking, matches, opponent, related, search) holds them in
 * the refresh and asks for none of these.
 *
 * `TypedKvCache` (`cache/kv-cache.ts`) takes a `psdBacked` option, a property
 * of the CACHE INSTANCE, not a key-prefix guess: the `related` cache declares
 * `psdBacked: false`, so a Vectorize-only refresh's outcome never reaches
 * `gate.reportOutcome` (which feeds the GLOBAL PSD incident tracker,
 * `psd/incident.ts`) and never opens or closes a PSD outage (#2868 review).
 */
export type PsdRefreshEnv =
  PsdService | KvCacheService | PsdGateService | WorkerEnvService;

export interface BackgroundRunner {
  /** Fire-and-forget a refresh on an env-built layer via `ctx.waitUntil`. */
  readonly fork: (
    label: string,
    effect: Effect.Effect<void, unknown, PsdRefreshEnv>,
  ) => Effect.Effect<void>;
}

/**
 * Runs each refresh inline, in the caller's fiber. A typed failure is logged,
 * as the live runner does; a defect is not caught, so a refresh that dies
 * fails the read and turns the test red. The cast hides what the refresh asks
 * for by tag: it runs with the caller's services, so a test of a group's
 * refresh runs it detached instead (`handlers/tests/ranking.scenario.ts`).
 */
export const inlineRunner: BackgroundRunner = {
  fork: Effect.fn("BackgroundRunnerService.fork")(function* (
    label: string,
    effect: Effect.Effect<void, unknown, PsdRefreshEnv>,
  ) {
    yield* (effect as Effect.Effect<void, unknown>).pipe(
      Effect.catch((error) => Effect.logError(`[bg:${label}]`, error)),
    );
  }),
};

export class BackgroundRunnerService extends Context.Service<
  BackgroundRunnerService,
  BackgroundRunner
>()("@kcvv/api/BackgroundRunnerService") {
  /** {@link inlineRunner}, for tests. */
  static readonly layerTest = Layer.succeed(
    BackgroundRunnerService,
    inlineRunner,
  );
}
