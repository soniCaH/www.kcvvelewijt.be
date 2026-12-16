/**
 * The match read the layout, the page and `generateMetadata` share (#3995).
 * It answers with a result, so each caller branches on it without a
 * try/catch: the match, no match (a 404), or a failed read.
 *
 * Wrapped in React `cache()` so they share one read: they run in the same
 * render pass with the same `matchId`, and Next's `fetch` memoization cannot
 * collapse them because Effect's `FetchHttpClient` always attaches an
 * `AbortSignal`, which opts the request out of it (#2441). Per-render only, no
 * TTL: see `BffService` (#2389).
 *
 * **Deliberately narrow (#2782)**, not converged onto `degradeIfPermanent`'s
 * split. Only the BFF's `HttpNotFound` is "no match". Widening to a permanent
 * `BffError` would tell a visitor "this match does not exist" about a real
 * match this deploy simply failed to decode. Left to fail, it throws instead,
 * and at this route's 15-minute ISR window a *cached* match keeps serving its
 * last-good render rather than a false 404. That fallback exists only once the
 * route has rendered successfully at least once: on a cold render the same
 * throw sends the visitor to the error boundary. Staying narrow is the better
 * of two imperfect outcomes.
 *
 * An empty-body HTTP 200 from `/games/{id}/info` for an unknown `matchId` is
 * converted to `HttpNotFound` by the BFF (`emptyBodyIsNotFound`, #2911), so
 * the `NotFound` branch is reachable for a bogus `matchId`.
 *
 * A failed read is a value only for a genuine failure. Next's own control-flow
 * signals (the build-time `DYNAMIC_SERVER_USAGE` bailout) are rethrown first
 * (#3135), so they still reach Next from whoever awaits this. The page and the
 * layout rethrow a `Failed` error so ISR keeps the last good page;
 * `generateMetadata` degrades to the not-found title.
 */
import { cache } from "react";
import { Effect } from "effect";
import { notFound, unstable_rethrow } from "next/navigation";
import type { MatchDetail } from "@kcvv/api-contract";
import { runPromise } from "@/lib/effect/runtime";
import { BffService } from "@/lib/effect/bff-service";

export type MatchRead =
  | { readonly _tag: "Found"; readonly match: MatchDetail }
  | { readonly _tag: "NotFound" }
  | { readonly _tag: "Failed"; readonly error: unknown };

/** The BFF read as a value: the match, or no such match. Any other failure
 *  stays in the error channel (see the narrow-by-design note above). */
export const readMatchEffect = Effect.fn("readMatchEffect")(function* (
  matchId: number,
) {
  const bff = yield* BffService;
  return yield* bff.getMatchDetail(matchId).pipe(
    Effect.map((match): MatchRead => ({ _tag: "Found", match })),
    Effect.catchTag("HttpNotFound", (): Effect.Effect<MatchRead> =>
      Effect.succeed({ _tag: "NotFound" }),
    ),
  );
});

/**
 * A match read whose rejection is a value: `Failed` for a genuine failure,
 * after Next's own control-flow signals are rethrown (#3135).
 */
export const classifyMatchRead = (
  read: Promise<MatchRead>,
): Promise<MatchRead> =>
  read.catch((error: unknown): MatchRead => {
    unstable_rethrow(error);
    return { _tag: "Failed", error };
  });

/** The whole read, un-run: what `readMatch` runs (then classifies) and a test
 *  runs over `BffService.layerTest`. The classification stays outside Effect:
 *  it must see the rejection `runPromise` gives, after its build-phase step. */
export const matchProgram = (matchId: number) =>
  // Every other BFF error is meant to reject unchanged: `Effect.orDie` only
  // makes that decision visible to the narrowed `runPromise` signature (#2864).
  readMatchEffect(matchId).pipe(Effect.orDie);

export const readMatch = cache((matchId: number): Promise<MatchRead> =>
  classifyMatchRead(runPromise(matchProgram(matchId))),
);

/**
 * The page's and the layout's shared not-found condition, over `readMatch`
 * (a test hands in its own read): a `matchId` that is not a strict PSD id (`null` from `parsePsdId`,
 * #3486) never reaches the read, an unknown match 404s, and a failed read is rethrown so
 * ISR keeps serving the last good render.
 */
export const readMatchOr404 = async (
  matchId: number | null,
  read: (matchId: number) => Promise<MatchRead> = readMatch,
) => {
  if (matchId === null) notFound();

  const result = await read(matchId);
  if (result._tag === "NotFound") notFound();
  if (result._tag === "Failed") throw result.error;
  return { matchId, match: result.match };
};
