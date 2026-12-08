/**
 * True when a value caught from a rejected `Effect.runPromise` is a failure
 * that "will not resolve itself on the next retry": a `BffError` whose
 * `reason` is `"permanent"` (a response that no longer matches this deploy's
 * contract, or a request the worker refused), or the contract's own
 * `HttpNotFound` (a mistyped or stale `psdId` in Sanity). Every other
 * `BffError` is transient: a timeout, a transport error, a 5xx. It is retried
 * by the next ISR regeneration, which is exactly what letting it throw is for.
 *
 * **The single source of truth for this split.** `degradeIfPermanent`
 * (`lib/effect/degrade-if-permanent.ts`) classifies with this function too, so
 * the two never disagree: `/ploegen/[slug]/page.tsx`'s `fetchBffData` relies on
 * both classifying identically for its two BFF reads (#2778 review finding 1).
 * The decision itself is `BffError.reason` (`lib/effect/bff-service.ts`),
 * made once where the failure arises; there is no list of Effect's own error
 * tags to keep in step with it.
 *
 * A rejected `runPromise` is the failure itself, so its fields are read
 * directly. A value that is not one of ours (a plain `TypeError`, a value
 * thrown by non-Effect code) reads as **not** permanent, so it still throws and
 * gets the ISR-fallback treatment rather than silently degrading.
 *
 * @see https://github.com/soniCaH/www.kcvvelewijt.be/issues/2636 — finding 3
 */
export const isPermanentBffFailure = (error: unknown): boolean => {
  const failure = error as
    { _tag?: unknown; reason?: unknown } | null | undefined;
  return (
    failure?._tag === "HttpNotFound" ||
    (failure?._tag === "BffError" && failure.reason === "permanent")
  );
};
