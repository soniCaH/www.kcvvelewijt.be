/**
 * `/jeugd`: runs the loader and renders the view (#3994, ADR 0003).
 * `loader.ts` holds the reads, `view.tsx` the markup.
 */
import { unstable_rethrow } from "next/navigation";
import { runPromise } from "@/lib/effect/runtime";
import { buildPageMetadata } from "@/lib/seo/page-metadata";
import { loadJeugdPage, type JeugdPageData } from "./loader";
import { JeugdPageView } from "./view";

export const metadata = buildPageMetadata({
  title: "Jeugdopleiding",
  description:
    "Ontdek de jeugdopleiding van KCVV Elewijt. Van U6 tot U21: ploegen, nieuws, trainingsinfo en meer.",
  path: "/jeugd",
});

const EMPTY_DATA: JeugdPageData = {
  youthByDivision: [],
  articles: [],
  editorialConfig: null,
};

// The loader degrades each failed read. The one allow-listed `try/catch`
// (apps/web/CLAUDE.md) covers `AppLayer` construction failing (e.g. a missing
// `KCVV_API_URL`), which happens outside the effect the loader's
// `degradeSection` wraps: an in-effect catch cannot see a failure to provide
// the effect's own context (#2864, same mechanism as `app/layout.tsx`'s
// nav-teams read).
const loadData = async (): Promise<JeugdPageData> => {
  try {
    return await runPromise(loadJeugdPage());
  } catch (error) {
    unstable_rethrow(error);
    console.error("[jeugd] failed to load the page:", error);
    return EMPTY_DATA;
  }
};

const JeugdPage = async () => {
  const data = await loadData();
  return <JeugdPageView {...data} />;
};

export default JeugdPage;

// 15m ISR — capped by #2433 rule 5, not by content freshness: the `(landing)`
// layout mounts `<MatchStripSlot>`, whose BFF read degrades to no strip and is
// then cached in this page's ISR entry for the whole window.
export const revalidate = 900;
