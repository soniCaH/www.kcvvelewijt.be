/**
 * The opponent read the layout, the page and `generateMetadata` share (#3989).
 * It answers with a result, so each caller branches on it without a
 * try/catch: the data, no data (a 404), or a failed read.
 *
 * Wrapped in React `cache()` so they share one read: they run in the same
 * render pass with the same `clubId`, and Next's `fetch` memoization cannot
 * collapse them because Effect's `FetchHttpClient` always attaches an
 * `AbortSignal`, which opts the request out of it (same reason as
 * `/wedstrijd/[matchId]`'s `fetchMatchOrNotFound`, #2441). Per-render only, no
 * TTL: see `BffService` (#2389). Getting this wrong doubles the live PSD hops
 * on a read path that already 429s, on every cold render.
 *
 * A failed read is a value only for a genuine failure. Next's own control-flow
 * signals (`notFound()`, the build-time `DYNAMIC_SERVER_USAGE` bailout) are
 * rethrown first (#3135), so they still reach Next from whoever awaits this.
 * The page and the layout rethrow a `Failed` error so ISR keeps the last good
 * page; `generateMetadata` degrades to the not-found title.
 */
import { cache } from "react";
import { Effect } from "effect";
import { unstable_rethrow } from "next/navigation";
import { runPromise } from "@/lib/effect/runtime";
import { loadOpponentPage } from "./loader";
import type { OpponentPageData } from "./opponent-data";

export type OpponentRead =
  | { readonly _tag: "Found"; readonly data: OpponentPageData }
  | { readonly _tag: "NotFound" }
  | { readonly _tag: "Failed"; readonly error: unknown };

export const readOpponentPage = cache((clubId: number): Promise<OpponentRead> =>
  runPromise(
    loadOpponentPage(clubId).pipe(
      // Subject read: the senior-team list and each squad's opponent history
      // together are this page's entire content, so an unclassified failure
      // takes it down with it, and ISR keeps the last good page. The
      // per-squad 404 is already a value inside the loader (#2864).
      Effect.orDie,
    ),
  ).then(
    (data): OpponentRead =>
      data ? { _tag: "Found", data } : { _tag: "NotFound" },
    (error: unknown): OpponentRead => {
      unstable_rethrow(error);
      return { _tag: "Failed", error };
    },
  ),
);
