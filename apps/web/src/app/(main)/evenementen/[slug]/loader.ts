/**
 * The event detail page's data (#3992, ADR 0003): the event the shared read
 * found (`./read.ts`), its JSON-LD input and the related row under it.
 * `page.tsx` runs it; a test gives it `SanityService.layerTest` rows.
 *
 * `<RelatedRow>` (#2443/#2581): galleries linked to this event (domain tier)
 * above other upcoming events (siblings tier), replacing the former standalone
 * `<AndereEvents>` list + `<GallerySection>` pair (#2443 rule 2: galleries
 * above siblings).
 */
import { Effect } from "effect";
import { degradeSection } from "@/lib/effect/degrade";
import {
  findEvents,
  type EventDetailVM,
} from "@/lib/repositories/event.repository";
import {
  findGalleriesByLinkedEvent,
  type GalleryCardVM,
} from "@/lib/repositories/photoGallery.repository";
import { SITE_CONFIG } from "@/lib/constants";
import { buildEventPageJsonLdInput } from "@/lib/seo/jsonld";
import {
  mapGalleriesToRelatedRow,
  eventVMsToSiblingItems,
} from "@/lib/utils/article-related-items";
import type { EVENTS_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import type { RelatedRowItem } from "@/lib/utils/related-content.types";
import { mergeRelatedRow } from "@/components/related/mergeRelatedRow";

export interface EventPageData {
  readonly event: EventDetailVM;
  readonly canonicalUrl: string;
  /** `undefined` when the event has no place: no place, no Event (#3910). */
  readonly eventJsonLdInput: ReturnType<typeof buildEventPageJsonLdInput>;
  readonly relatedRowItems: RelatedRowItem[];
}

export const loadEventPage = Effect.fn("loadEventPage")(function* (
  event: EventDetailVM,
) {
  // Both reads need only the event the caller already has, so they run
  // together, and both are sections: the page works without them, so a Sanity
  // hiccup degrades to "no other events" or "no galleries" (#1471) instead of
  // failing the page. Only the event itself (`read.ts`) is the subject.
  const [upcoming, galleries] = yield* Effect.all(
    [
      degradeSection(
        findEvents(),
        [] as EVENTS_QUERY_RESULT,
        "[evenementen] upcoming events read failed; rendering the event without them.",
      ),
      degradeSection(
        findGalleriesByLinkedEvent(event.id),
        [] as GalleryCardVM[],
        "[evenementen] linked galleries read failed; rendering the event without them.",
      ),
    ],
    { concurrency: "unbounded" },
  );

  const canonicalUrl = `${SITE_CONFIG.siteUrl}/evenementen/${event.slug}`;
  const otherEvents = upcoming.filter((other) => other.id !== event.id);

  const relatedRowItems = mergeRelatedRow({
    domain: mapGalleriesToRelatedRow(galleries),
    curated: [],
    reference: [],
    semantic: [],
    siblings: eventVMsToSiblingItems(otherEvents),
  });

  return {
    event,
    canonicalUrl,
    eventJsonLdInput: buildEventPageJsonLdInput(event, canonicalUrl),
    relatedRowItems,
  } satisfies EventPageData;
});
