/**
 * `/club/contact`: reads the key contacts and renders the view (#4116,
 * ADR 0003). `loader.ts` holds the read, `view.tsx` the markup.
 */

import { Effect } from "effect";
import { buildPageMetadata } from "@/lib/seo/page-metadata";
import { runPromise } from "@/lib/effect/runtime";
import { loadContactPage } from "./loader";
import { ContactPageView } from "./view";

export const metadata = buildPageMetadata({
  title: "Contact",
  description:
    "Contacteer KCVV Elewijt. Adres: Driesstraat 32, 1982 Elewijt. Vind de juiste contactpersoon voor algemene vragen, jeugdwerking, sponsoring en meer.",
  path: "/club/contact",
  ogTitle: "Contact - KCVV Elewijt",
  ogDescription: "Contacteer KCVV Elewijt voor al je vragen",
  keywords: [
    "contact",
    "KCVV Elewijt",
    "adres",
    "e-mail",
    "jeugd",
    "sponsoring",
    "Elewijt",
  ],
});

// ISR — the page fetches key staff contacts at request time; refresh hourly so
// contact changes in Sanity surface without a redeploy (matches the other
// club/* fetching pages' cadence).
export const revalidate = 3600;

const ContactPageRoute = async () => {
  const data = await runPromise(
    // Subject read: the key-contacts list is this page's entire content, so a
    // failed read takes the page with it rather than rendering an empty
    // contact page (#2864).
    loadContactPage().pipe(Effect.orDie),
  );

  return <ContactPageView {...data} />;
};

export default ContactPageRoute;
