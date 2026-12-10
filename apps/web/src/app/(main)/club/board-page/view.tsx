/**
 * A club board as a plain view of its data (#4116, ADR 0003): the breadcrumb
 * trail, the `board_view` event and the board page.
 */
import { SITE_CONFIG } from "@/lib/constants";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageViewTracker } from "@/components/analytics";
import { BestuurPage } from "@/components/club";
import type { BoardPageData } from "./loader";

export const BoardPageView = ({ slug, header, body, staff }: BoardPageData) => (
  <>
    <JsonLd
      data={buildBreadcrumbJsonLd([
        { name: "Home", url: SITE_CONFIG.siteUrl },
        { name: "De club", url: `${SITE_CONFIG.siteUrl}/club` },
        { name: header.name, url: `${SITE_CONFIG.siteUrl}/club/${slug}` },
      ])}
    />
    {/* `board` slug is non-PII (bestuur / jeugdbestuur / angels). */}
    <PageViewTracker eventName="board_view" params={{ board: slug }} />
    <BestuurPage
      header={header}
      body={body}
      staff={staff}
      upLink={{ href: "/club", label: "De club" }}
    />
  </>
);
