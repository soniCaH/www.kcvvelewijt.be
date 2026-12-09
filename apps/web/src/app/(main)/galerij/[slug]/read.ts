/**
 * The gallery read the layout, the page and `generateMetadata` share (#3994).
 *
 * Subject read: the gallery is this route's entire content, so a failed read
 * takes it down with it via `Effect.orDie` (#2864). `null` (genuinely no such
 * gallery) is the only case that resolves to `notFound()`. Wrapped in React
 * `cache()` so the same-segment `layout.tsx` (existence check, #2968),
 * `generateMetadata`, and the page share one read per request instead of
 * three (#2441).
 */
import { cache } from "react";
import { Effect } from "effect";
import { runPromise } from "@/lib/effect/runtime";
import { findGalleryBySlug } from "@/lib/repositories/photoGallery.repository";

export const readGallery = cache((slug: string) =>
  runPromise(
    findGalleryBySlug(slug).pipe(
      // The gallery is this page's whole content: a failure takes the page with it.
      Effect.orDie,
    ),
  ),
);
