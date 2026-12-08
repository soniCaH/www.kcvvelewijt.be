import { Effect } from "effect";
import type { BffFailure } from "@/lib/effect/bff-service";
import { isPermanentBffFailure } from "@/lib/effect/classify-bff-failure";

/**
 * Resolve a BFF read's **permanent** failures to `onPermanent` instead of
 * letting them reject; leave a **transient** failure rejecting unchanged. A
 * failure is permanent when `isPermanentBffFailure`
 * (`classify-bff-failure.ts`) says so, the same call the after-the-fact
 * classifier makes, so the two never drift apart.
 *
 * This is the pre-rejection sibling of `isPermanentBffFailure`: use this when
 * the read's error channel is still typed at the call site (an
 * `Effect.gen`/`bff.<method>()` chain before `runPromise`). Once a channel is
 * already flattened to a rejecting `Promise` (e.g. by a dedupe layer), it's
 * too late for this — classify the rejection after the fact with
 * `isPermanentBffFailure` instead. `/ploegen/[slug]/page.tsx`'s `fetchBffData`
 * docstring explains why its two BFF reads need one classifier each.
 *
 * Left to reject, a transient failure keeps the throw-for-ISR-fallback shape:
 * `runPromise` rejects, the page throws, and ISR serves the last-good page
 * instead of caching whatever a caught failure would resolve to (#2540 state
 * 4 / #2636 / #2778).
 *
 * A degrade here always logs (`console.warn`, with the error attached) —
 * unlike `degradeSection` (`lib/effect/degrade.ts`), which takes a
 * caller-supplied `note`, this helper's entire trigger class is failures that
 * need human action (a stale `kcvv_team_id`, contract drift this deploy can't
 * decode), so a single hardcoded message naming the failure is enough
 * signal; nothing here is normal enough to stay silent.
 *
 * The returned error channel is `BffError`, not `BffFailure`: `HttpNotFound`
 * is always permanent, so it never rejects. A `BffError` left in the channel
 * is transient by construction, but the type cannot say so.
 *
 * @see https://github.com/soniCaH/www.kcvvelewijt.be/issues/2778
 */
export const degradeIfPermanent = <A, F, R>(
  effect: Effect.Effect<A, BffFailure, R>,
  onPermanent: F,
) => {
  const warnAndDegrade = (error: BffFailure) => {
    const what =
      error._tag === "BffError"
        ? error.message
        : `${error._tag}: ${error.error}`;
    console.warn(
      `[degradeIfPermanent] ${what} classified as permanent; degrading instead of retrying.`,
      { error },
    );
    return Effect.succeed(onPermanent);
  };
  return effect.pipe(
    Effect.catchTag("HttpNotFound", warnAndDegrade),
    Effect.catchIf(isPermanentBffFailure, warnAndDegrade),
  );
};
