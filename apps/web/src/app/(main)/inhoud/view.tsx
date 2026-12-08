/**
 * `/inhoud` as a plain view of its groups (#3995, ADR 0003). See `./page.tsx`
 * for what the route is and what it deliberately leaves out.
 */
import { SiteContents, SiteContentsAnalytics } from "@/components/club";
import { PageViewTracker } from "@/components/analytics";
import { PageContainer } from "@/components/design-system";
import { PageHero } from "@/components/layout";
import { JsonLd } from "@/components/seo/JsonLd";
import { SITE_CONFIG } from "@/lib/constants";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import type { InhoudPageData } from "./loader";

const INHOUD_TITLE = "Inhoud";

export const InhoudPageView = ({ groups }: InhoudPageData) => {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", url: SITE_CONFIG.siteUrl },
          { name: INHOUD_TITLE, url: `${SITE_CONFIG.siteUrl}/inhoud` },
        ])}
      />
      <PageViewTracker eventName="inhoud_view" />

      {/* No `as="main"`: the root layout already owns the `<main>` landmark. */}
      <PageContainer width="index" className="py-12 sm:py-16">
        <PageHero
          register="minimal"
          kicker="KCVV Elewijt · Overzicht"
          headline={INHOUD_TITLE}
          lead="Elke ploeg, elk artikel, elk evenement en elke clubpagina — automatisch bijgewerkt."
        />

        <SiteContentsAnalytics>
          <SiteContents groups={groups} />
        </SiteContentsAnalytics>
      </PageContainer>
    </>
  );
};
