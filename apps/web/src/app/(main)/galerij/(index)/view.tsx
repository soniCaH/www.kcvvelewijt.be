/**
 * Photo gallery list page (`/galerij`) as a plain view of its first window
 * (#3994, ADR 0003).
 *
 * Renders published `photoGallery` documents (newest first) as retro-terrace
 * `<GalleryCard>`s — cover in colour newsprint, photo count, title and date.
 * Paints 24 and appends 12 per click: galleries never drop off, so this is the
 * one listing besides `/nieuws` whose payload grows without a bound (#2569).
 */
import { SITE_CONFIG } from "@/lib/constants";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import { EmptyState, PageContainer } from "@/components/design-system";
import { PageHero } from "@/components/layout";
import { pendingEmptyBody } from "@/lib/utils/empty-state-copy";
import { GalleryListingClient } from "./GalleryListingClient";
import { GALERIJ_KICKER, GALERIJ_HEADLINE } from "./copy";
import type { GalleriesWindow } from "./loader";

export interface GalleriesPageViewProps {
  readonly initial: GalleriesWindow;
  /** The load-more read: the page hands in its server action. */
  readonly fetchGalleries: (params: {
    offset: number;
    limit: number;
  }) => Promise<GalleriesWindow>;
}

export const GalleriesPageView = ({
  initial,
  fetchGalleries,
}: GalleriesPageViewProps) => (
  <div className="bg-cream flex min-h-screen flex-col">
    <JsonLd
      data={buildBreadcrumbJsonLd([
        { name: "Home", url: SITE_CONFIG.siteUrl },
        { name: "Galerij", url: `${SITE_CONFIG.siteUrl}/galerij` },
      ])}
    />
    {/* The opening and the listing are ONE padded section, not two stacked on
        the same colour (#2479 rule 3). */}
    <PageContainer as="main" width="index" className="flex-1 py-12 sm:py-16">
      <PageHero
        register="minimal"
        kicker={GALERIJ_KICKER}
        headline={GALERIJ_HEADLINE}
      />
      {initial.items.length === 0 ? (
        <EmptyState tier="surface" heading="Nog geen fotogalerijen">
          {pendingEmptyBody("we een fotogalerij publiceren", "ze")}
        </EmptyState>
      ) : (
        <GalleryListingClient
          initialGalleries={initial.items}
          hasMore={initial.hasMore}
          fetchGalleries={fetchGalleries}
        />
      )}
    </PageContainer>
  </div>
);
