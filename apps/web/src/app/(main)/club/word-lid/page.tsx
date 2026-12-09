/**
 * Word lid — membership intake
 *
 * Static sibling under `club/` that beats the `club/[slug]` CMS catch-all.
 * The structured membership-signup entry point, reached from the "Word lid"
 * CTAs. The CMS "Praktische Informatie" page (`/club/praktische-informatie`) stays as the
 * practical-info hub. The page is ISR (hourly): it reads who holds each role's
 * contact box so the confirmation card can name them (#3640). The form POSTs
 * to `/api/membership`.
 */

import { unstable_rethrow } from "next/navigation";
import { runPromise } from "@/lib/effect/runtime";
import { buildPageMetadata } from "@/lib/seo/page-metadata";
import { loadWordLidPage, type WordLidPageData } from "./loader";
import { WordLidPageView } from "./view";

export const metadata = buildPageMetadata({
  title: "Word lid",
  description:
    "Laat je interesse weten bij KCVV Elewijt — als speler, jeugdspeler, vrijwilliger, trainer of scheidsrechter. Vul het formulier in en we nemen contact met je op.",
  path: "/club/word-lid",
  ogTitle: "Word lid van KCVV Elewijt",
  ogDescription:
    "Laat je interesse weten bij KCVV Elewijt — speler, jeugd, vrijwilliger, trainer of scheidsrechter.",
  keywords: [
    "word lid",
    "inschrijven",
    "lid worden",
    "KCVV Elewijt",
    "speler",
    "jeugd",
    "vrijwilliger",
    "Elewijt",
  ],
});

// An editor's change to a contact box reaches the card within the hour.
export const revalidate = 3600;

// The loader degrades a failed read to no contacts. The outer try/catch covers
// `AppLayer` construction failing, which happens outside the effect
// `degradeSection` wraps (same as `/jeugd`): the form stays, the card keeps
// the generic sentence.
const loadData = async (): Promise<WordLidPageData> => {
  try {
    return await runPromise(loadWordLidPage());
  } catch (error) {
    unstable_rethrow(error);
    console.error("[word-lid] contact-box lookup failed:", error);
    return { contacts: {} };
  }
};

const WordLidPage = async () => {
  const data = await loadData();
  return <WordLidPageView {...data} />;
};

export default WordLidPage;
