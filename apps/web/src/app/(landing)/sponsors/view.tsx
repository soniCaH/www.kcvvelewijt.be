/**
 * The sponsors page as a plain view of its data (#3981, ADR 0003): the
 * breadcrumb and ItemList JSON-LD, then the wall.
 */
import { SITE_CONFIG } from "@/lib/constants";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbJsonLd, buildItemListJsonLd } from "@/lib/seo/jsonld";
import { SponsorsPage } from "@/components/sponsors";
import type { SponsorsPageData } from "./loader";

export const SponsorsPageView = ({ sponsors }: SponsorsPageData) => {
  // ItemList of the sponsors that link out: name + external url, no ids.
  const listItems = sponsors.flatMap((sponsor) =>
    sponsor.url ? [{ name: sponsor.name, url: sponsor.url }] : [],
  );
  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", url: SITE_CONFIG.siteUrl },
          { name: "Sponsors", url: `${SITE_CONFIG.siteUrl}/sponsors` },
        ])}
      />
      {listItems.length > 0 && <JsonLd data={buildItemListJsonLd(listItems)} />}
      <SponsorsPage sponsors={[...sponsors]} />
    </>
  );
};
