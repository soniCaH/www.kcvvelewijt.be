/**
 * The `/galerij` list's data (#3994, ADR 0003): one window of photo galleries,
 * newest first, on the 24 + 12 contract `/nieuws` shares (#2569). `page.tsx`
 * runs it for the first window and the load-more action for the next ones; a
 * test gives it `SanityService.layerTest` rows.
 *
 * The date is formatted here rather than in the grid: the grid is rendered by
 * a client component on the load-more path, and formatting there would drag
 * Luxon across the client boundary for a page that shipped no card JS at all.
 *
 * It asks for one row more than the window to learn whether another window
 * follows.
 */
import { Effect } from "effect";
import { findGalleriesPaginated } from "@/lib/repositories/photoGallery.repository";
import { paginateResults, type Paginated } from "@/lib/utils/pagination";
import type { GalleryCardGridItem } from "@/components/gallery/gallery-card-grid";
import { toGalleryCardGridItems } from "@/components/gallery/gallery-card-items";

export const loadGalleriesWindow = Effect.fn("loadGalleriesWindow")(
  function* (range: { offset: number; limit: number }) {
    const rows = yield* findGalleriesPaginated({
      offset: range.offset,
      limit: range.limit + 1,
    });
    return paginateResults(toGalleryCardGridItems(rows), range.limit);
  },
);

export type GalleriesWindow = Paginated<GalleryCardGridItem>;
