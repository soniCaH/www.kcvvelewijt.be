/**
 * The /nieuws listing as a plain view of its data (#3991, ADR 0003): one
 * chronological 1 → 2 → 3 card grid with a load-more button, under a sticky
 * category filter bar. `fetchArticles` is the server action `page.tsx` hands
 * in, so this file reads nothing itself.
 */
import { SITE_CONFIG } from "@/lib/constants";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import { PageContainer } from "@/components/design-system";
import { PageHero } from "@/components/layout";
import { NewsListingClient } from "./NewsListingClient";
import { NEWS_KICKER, NEWS_HEADLINE } from "./copy";
import type { NewsPageData } from "./loader";

type NewsListingProps = Parameters<typeof NewsListingClient>[0];

export interface NewsPageViewProps extends NewsPageData {
  fetchArticles: NewsListingProps["fetchArticles"];
}

export const NewsPageView = ({
  fetchArticles,
  ...listing
}: NewsPageViewProps) => (
  <>
    {/* The index announces itself. It shipped an `sr-only` <h1> as its only
        announcement until #2555 — the one route on the site with no visible
        opening at all. */}
    <PageContainer width="index" className="pt-12 sm:pt-16">
      <PageHero
        register="minimal"
        kicker={NEWS_KICKER}
        headline={NEWS_HEADLINE}
      />
    </PageContainer>
    <JsonLd
      data={buildBreadcrumbJsonLd([
        { name: "Home", url: SITE_CONFIG.siteUrl },
        { name: "Nieuws", url: `${SITE_CONFIG.siteUrl}/nieuws` },
      ])}
    />
    <NewsListingClient {...listing} fetchArticles={fetchArticles} />
  </>
);
