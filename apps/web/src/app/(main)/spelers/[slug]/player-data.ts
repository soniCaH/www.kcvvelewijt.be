import { cache } from "react";
import { Effect } from "effect";
import { runPromise } from "@/lib/effect/runtime";
import { findPlayerByPsdId } from "@/lib/repositories/player.repository";

/**
 * Subject read shared by `layout.tsx` (existence check, #2968),
 * `generateMetadata` and the page itself. Wrapped in React `cache()` so the
 * three share one read per request instead of three — Effect's
 * `FetchHttpClient` always attaches an `AbortSignal`, which opts the request
 * out of Next's own `fetch` memoization (same pattern as `/wedstrijd/[matchId]`'s
 * `readMatch`, #2441).
 */
export const fetchPlayerOrNull = cache(async function fetchPlayerOrNull(
  slug: string,
) {
  return runPromise(
    // Subject read: the player is this page's entire content, so a failed read
    // takes it down with it; `null` (no such player) is the only value that
    // gives a 404 (#2864).
    findPlayerByPsdId(slug).pipe(Effect.orDie),
  );
});
