/**
 * The event detail page's markup (#3992, ADR 0003).
 *
 * The editorial, cream counterpoint to the dark ticket-wall list (design lock
 * 6e5 — variant D "Editoriaal"): a centred `<EventHero>` with the Reserveer /
 * "Zet in agenda" CTAs, followed by `<RelatedRow>` (#2443/#2581). `event_view`
 * fires client-side via `<EventViewTracker>`; the CTAs fire
 * `event_detail_cta_click`. `/events/[slug]` 301s here (see `next.config.ts`).
 */
import { SanityImage } from "@/lib/image/sanity-image";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbJsonLd, buildEventJsonLd } from "@/lib/seo/jsonld";
import { SITE_CONFIG } from "@/lib/constants";
import { PageContainer, UpLink } from "@/components/design-system";
import { EventHero } from "@/components/event/event-hero";
import { EventViewTracker } from "@/components/event/event-view-tracker";
import { RelatedRow } from "@/components/related";
import { EventDetailCtas } from "./EventDetailCtas";
import type { EventPageData } from "./loader";

export const EventPageView = ({
  event,
  canonicalUrl,
  eventJsonLdInput,
  relatedRowItems,
}: EventPageData) => (
  <div className="bg-cream">
    <JsonLd
      data={buildBreadcrumbJsonLd([
        { name: "Home", url: SITE_CONFIG.siteUrl },
        { name: "Evenementen", url: `${SITE_CONFIG.siteUrl}/evenementen` },
        { name: event.title, url: canonicalUrl },
      ])}
    />
    {eventJsonLdInput && <JsonLd data={buildEventJsonLd(eventJsonLdInput)} />}

    <EventViewTracker eventSlug={event.slug} eventType={event.eventType} />

    <PageContainer as="main" className="pb-12">
      {/* Always the container's left edge, even though EventHero itself
          is centred (#2442 rule 3). */}
      <UpLink href="/evenementen" label="Evenementen" className="mb-6" />
      <EventHero
        title={event.title}
        eventType={event.eventType}
        dateStart={event.dateStart}
        dateEnd={event.dateEnd}
        location={event.location}
        cover={
          event.coverImageUrl ? (
            <SanityImage
              src={event.coverImageUrl}
              alt={event.coverImageAlt ?? ""}
              fill
              priority
              sizes="(min-width: 768px) 760px, 100vw"
              className="object-cover"
            />
          ) : undefined
        }
        ctas={
          <EventDetailCtas
            eventSlug={event.slug}
            eventId={event.id}
            eventTitle={event.title}
            dateStart={event.dateStart}
            dateEnd={event.dateEnd}
            location={event.location}
            description={`Evenement van KCVV Elewijt — meer info: ${canonicalUrl}`}
            canonicalUrl={canonicalUrl}
            externalUrl={event.externalLink?.url}
            externalLabel={event.externalLink?.label}
          />
        }
      />
    </PageContainer>

    {/* One mixed, cross-type onward-navigation slot (#2443/#2581) — galleries
        linked to this event, then other upcoming events. Auto-hides on empty. */}
    <RelatedRow
      items={relatedRowItems}
      pageType="event"
      pageSlug={event.slug}
    />
  </div>
);
