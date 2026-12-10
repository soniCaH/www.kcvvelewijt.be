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
import { Effect, Schema as S } from "effect";
import { findGalleriesPaginated } from "@/lib/repositories/photoGallery.repository";
import {
  clampListingWindow,
  paginateResults,
  type Paginated,
} from "@/lib/utils/pagination";
import type { GalleryCardGridItem } from "@/components/gallery/gallery-card-grid";
import { toGalleryCardGridItems } from "@/components/gallery/gallery-card-items";

/** The window of one load-more call (`fetchGalleriesAction` is a public POST endpoint, #3875). */
const GalleriesParams = S.Struct({ offset: S.Number, limit: S.Number });
const decodeGalleriesParams = S.decodeUnknownSync(GalleriesParams);

/**
 * The window a client asked for, decoded and clamped before it reaches GROQ: a
 * bad shape throws, an oversized or negative window is clamped.
 */
export const decodeGalleriesWindow = (params: unknown) =>
  clampListingWindow(decodeGalleriesParams(params));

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
