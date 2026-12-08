/**
 * The opponent read the layout, the page and `generateMetadata` share (#3989).
 *
 * Wrapped in React `cache()` so they share one read: they run in the same
 * render pass with the same `clubId`, and Next's `fetch` memoization cannot
 * collapse them because Effect's `FetchHttpClient` always attaches an
 * `AbortSignal`, which opts the request out of it (same reason as
 * `/wedstrijd/[matchId]`'s `fetchMatchOrNotFound`, #2441). Per-render only, no
 * TTL: see `BffService` (#2389). Getting this wrong doubles the live PSD hops
 * on a read path that already 429s, on every cold render.
 */
import { cache } from "react";
import { Effect } from "effect";
import { runPromise } from "@/lib/effect/runtime";
import { loadOpponentPage } from "./loader";

export const readOpponentPage = cache((clubId: number) =>
  runPromise(
    loadOpponentPage(clubId).pipe(
      // Subject read: the senior-team list and each squad's opponent history
      // together are this page's entire content, so an unclassified failure
      // takes it down with it, and ISR keeps the last good page. The
      // per-squad 404 is already a value inside the loader (#2864).
      Effect.orDie,
    ),
  ),
);
