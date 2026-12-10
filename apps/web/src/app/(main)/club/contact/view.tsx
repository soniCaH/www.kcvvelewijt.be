/**
 * The `/club/contact` page as a plain view of its data (#4116, ADR 0003): the
 * breadcrumb trail and the contact page.
 */
import { SITE_CONFIG } from "@/lib/constants";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import { JsonLd } from "@/components/seo/JsonLd";
import { ContactPage } from "@/components/club";
import type { ContactPageData } from "./loader";

export const ContactPageView = ({ keyContacts }: ContactPageData) => (
  <>
    <JsonLd
      data={buildBreadcrumbJsonLd([
        { name: "Home", url: SITE_CONFIG.siteUrl },
        { name: "De club", url: `${SITE_CONFIG.siteUrl}/club` },
        { name: "Contact", url: `${SITE_CONFIG.siteUrl}/club/contact` },
      ])}
    />
    <ContactPage
      keyContacts={keyContacts}
      upLink={{ href: "/club", label: "De club" }}
    />
  </>
);
