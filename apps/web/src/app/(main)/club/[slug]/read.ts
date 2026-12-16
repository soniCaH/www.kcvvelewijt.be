/**
 * The club CMS page read the layout, the page and `generateMetadata` share
 * (#3994).
 *
 * Subject read: this route renders exactly the CMS page it fetches, so a
 * failed read takes the page down with it — `null` (genuinely no such page)
 * is the only case that resolves to `notFound()` (#2864). Wrapped in React
 * `cache()` so the same-segment `layout.tsx` (existence check, #2968),
 * `generateMetadata`, and the page component share one read per request
 * instead of three (#2441).
 */
import { cache } from "react";
import { Effect } from "effect";
import { runPromise } from "@/lib/effect/runtime";
import { loadClubPage } from "./loader";

/** The whole read, un-run: what `readClubPage` runs and a test runs over
 *  `SanityService.layerTest`. */
export const clubPageProgram = (slug: string) =>
  loadClubPage(slug).pipe(
    // The page is this route's whole content: a failure takes the page with it.
    Effect.orDie,
  );

export const readClubPage = cache((slug: string) =>
  runPromise(clubPageProgram(slug)),
);
