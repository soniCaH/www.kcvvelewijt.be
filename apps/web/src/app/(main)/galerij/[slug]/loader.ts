/**
 * The gallery detail page's data (#3994, ADR 0003): the gallery the shared
 * read found (`./read.ts`) and the related row under it. `page.tsx` runs it;
 * a test gives it `BffService.layerTest`.
 *
 * Ends on `<RelatedRow>` (#2443/#2581) — this was the one true dead end on
 * the site before this decision (every other detail page had *some* onward
 * affordance). Domain tier: the event this gallery documents, when there is
 * one (`linkedEvent`, a real Sanity reference). Semantic tier: the BFF's
 * vector-nearest articles/pages/galleries (#3338). Auto-hides at zero.
 */
import { Effect } from "effect";
import { BffService } from "@/lib/effect/bff-service";
import { degradeSection } from "@/lib/effect/degrade";
import type { GalleryDetailVM } from "@/lib/repositories/photoGallery.repository";
import { formatArticleDate } from "@/lib/utils/dates";
import {
  mapBffRelatedItems,
  mapRelatedToRelatedRow,
} from "@/lib/utils/article-related-items";
import type {
  RelatedContentItem,
  RelatedRowItem,
} from "@/lib/utils/related-content.types";
import { mergeRelatedRow } from "@/components/related/mergeRelatedRow";

export interface GalleryPageData {
  readonly gallery: GalleryDetailVM;
  readonly relatedRowItems: RelatedRowItem[];
}

/**
 * Domain tier (#2443 rule 4): the event this gallery documents — bounded (at
 * most one) and defining. `linkedMatch` (a bare string) deliberately has no
 * equivalent here — see `GALLERY_BY_SLUG_QUERY`'s docblock. `title`/`slug`
 * are both `coalesce(..., "")` in the query, so an event with a missing slug
 * must be guarded here the same way `mapCuratedEntry`'s own event branch
 * already does (review round 1, #2788) — otherwise it renders an empty-titled
 * card linking to the `/evenementen` archive instead of a specific event.
 */
const toDomainItems = (gallery: GalleryDetailVM): RelatedRowItem[] => {
  const linkedEvent =
    gallery.linkedEvent &&
    gallery.linkedEvent.slug !== "" &&
    gallery.linkedEvent.title !== ""
      ? gallery.linkedEvent
      : null;
  return linkedEvent
    ? [
        {
          title: linkedEvent.title,
          href: `/evenementen/${linkedEvent.slug}`,
          imageUrl: linkedEvent.coverImageUrl ?? undefined,
          badge: "EVENEMENT",
          date: linkedEvent.dateStart
            ? formatArticleDate(linkedEvent.dateStart)
            : undefined,
          analyticsId: linkedEvent.id,
          analyticsSource: "domain",
          analyticsType: "event",
          analyticsTargetSlug: linkedEvent.slug,
        },
      ]
    : [];
};

export const loadGalleryPage = Effect.fn("loadGalleryPage")(function* (
  gallery: GalleryDetailVM,
) {
  const bff = yield* BffService;
  // Semantic tier (#3338), a section: related content is polish, so any
  // failure of the BFF read renders the gallery without it rather than
  // failing the page. The gallery itself comes from Sanity and this BFF read
  // is an extra, so it may degrade and never takes the page down.
  const semanticItems = yield* degradeSection(
    bff.getRelated(gallery.id).pipe(Effect.map(mapBffRelatedItems)),
    [] as RelatedContentItem[],
    "[galerij] related-content read failed; rendering the gallery without it.",
  );

  const relatedRowItems = mergeRelatedRow({
    domain: toDomainItems(gallery),
    curated: [],
    reference: [],
    semantic: mapRelatedToRelatedRow(semanticItems),
    siblings: [],
  });

  return { gallery, relatedRowItems } satisfies GalleryPageData;
});
