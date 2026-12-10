/**
 * The events list page's markup (#3992, ADR 0003): a single-column,
 * month-grouped list of `<TicketStub>` with colour-coded filter chips
 * (#1965 + #1966) on a dark `jersey-deep-dark` field (design lock 6e §2).
 * Event-doc tickets link to `/evenementen/[slug]`, article tickets to
 * `/nieuws/[slug]`; the feed resolved each item's `href`.
 *
 * The filter chips, empty / filtered-to-zero states, and analytics live in the
 * `<EventsBrowser>` client shell; this view only places it.
 *
 * No `<Suspense>` boundary around `<EventsBrowser>` — it reads its active
 * facet from `window.location` on mount rather than `useSearchParams`
 * (#2564 review item 2), so the page stays server-rendered/prerendered on its
 * ISR route: the ticket list ships in the HTML, not a loading skeleton thrown
 * away at hydration.
 */
import { SITE_CONFIG } from "@/lib/constants";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageContainer } from "@/components/design-system";
import { PageHero } from "@/components/layout";
import { EventsBrowser } from "@/components/event/events-browser";
import type { EvenementenPageData } from "./loader";
import { EVENEMENTEN_KICKER, EVENEMENTEN_HEADLINE } from "./copy";

export const EvenementenPageView = ({ events }: EvenementenPageData) => (
  <div className="bg-jersey-deep-dark flex min-h-screen flex-col">
    <JsonLd
      data={buildBreadcrumbJsonLd([
        { name: "Home", url: SITE_CONFIG.siteUrl },
        { name: "Evenementen", url: `${SITE_CONFIG.siteUrl}/evenementen` },
      ])}
    />
    {/* The opening and the listing are ONE padded section, not two stacked on
        the same colour (#2479 rule 3) — the dark field runs from the kicker to
        the last ticket without an internal seam. */}
    <PageContainer as="main" width="index" className="flex-1 py-12 sm:py-16">
      <PageHero
        register="minimal"
        tone="dark"
        kicker={EVENEMENTEN_KICKER}
        headline={EVENEMENTEN_HEADLINE}
      />
      <EventsBrowser events={events} />
    </PageContainer>
  </div>
);
