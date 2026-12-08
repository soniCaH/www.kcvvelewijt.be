/**
 * Team listing: runs the loader and renders the view (#3990, ADR 0003).
 * `loader.ts` holds the read, `view.tsx` the markup.
 */

import { runPromise } from "@/lib/effect/runtime";
import { buildPageMetadata } from "@/lib/seo/page-metadata";
import { loadTeamsPage } from "./loader";
import { PLOEGEN_TITLE } from "./copy";
import { TeamsPageView } from "./view";

// Names the reserves too: the page lists them, and leaving them out of the
// description is the same mis-filing the section heading below used to make.
const PLOEGEN_DESCRIPTION =
  "Alle ploegen van KCVV Elewijt: eerste ploeg, tweede ploeg, reserven en jeugd van U6 tot U21.";

export const metadata = buildPageMetadata({
  title: PLOEGEN_TITLE,
  description: PLOEGEN_DESCRIPTION,
  path: "/ploegen",
});

const TeamsPage = async () => {
  // The loader degrades its one read: a failed read renders an empty listing.
  const data = await runPromise(loadTeamsPage());
  return <TeamsPageView {...data} />;
};

export default TeamsPage;

export const revalidate = 3600;
