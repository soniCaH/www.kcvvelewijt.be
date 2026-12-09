/**
 * Team listing: runs the loader and renders the view (#3990, ADR 0003).
 * `loader.ts` holds the read, `view.tsx` the markup.
 */

import { unstable_rethrow } from "next/navigation";
import { runPromise } from "@/lib/effect/runtime";
import { groupTeamsForLanding } from "@/lib/utils/group-teams";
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

const fetchTeamsPage = async () => {
  // The one allow-listed `try/catch` (apps/web/CLAUDE.md): it covers `AppLayer`
  // construction failing (e.g. a missing `KCVV_API_URL`), which happens outside
  // the effect the loader's `degradeSection` wraps — an in-effect catch cannot
  // see a failure to provide the effect's own context (#2864, same mechanism
  // as `app/layout.tsx`'s nav-teams read).
  try {
    return await runPromise(loadTeamsPage());
  } catch (error) {
    unstable_rethrow(error);
    console.error("[ploegen] failed to fetch teams:", error);
    return groupTeamsForLanding([]);
  }
};

const TeamsPage = async () => {
  const data = await fetchTeamsPage();
  return <TeamsPageView {...data} />;
};

export default TeamsPage;

export const revalidate = 3600;
