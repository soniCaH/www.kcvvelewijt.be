/**
 * `/inhoud` — the printed contents page (#2622, decision D8 in
 * `docs/research/decision-sheet.md` §8).
 *
 * One route that lists everything the site holds, so a visitor can see the
 * whole of it without guessing at navigation: ploegen with their reeks,
 * nieuws and evenementen with their dates, and the editorial clubpagina's.
 *
 * **Nothing here is authored.** Every row comes from a repository read, so a
 * deleted document leaves the page on the next revalidation and a new one
 * arrives the same way. That is the single invariant this route protects, and
 * it is protected because the hand-written twin of this page — `llms.txt` —
 * shipped `/club/organigram` for months after the route was removed.
 *
 * **No spelers.** An index of ~300 youth players was rejected on privacy
 * grounds (A7) and is unbuildable regardless: 0 of 294 player documents carry
 * a slug, so there is nothing to link to.
 *
 * **Dutch path.** `/inhoud`, not `/index` — every route on this site is Dutch,
 * and `index` is additionally the default document name a web server returns
 * for a directory.
 *
 * The route is reachable from the footer only. The nav is flat and stays flat
 * (#2409 / #2415).
 *
 * The page runs the loader and renders the view (#3995, ADR 0003).
 */

import { runPromise } from "@/lib/effect/runtime";
import { buildPageMetadata } from "@/lib/seo/page-metadata";
import { loadInhoudPage } from "./loader";
import { InhoudPageView } from "./view";

const INHOUD_DESCRIPTION =
  "Alles wat op deze site staat, op één pagina: elke ploeg, elk nieuwsbericht, elk evenement en elke clubpagina.";

export const metadata = buildPageMetadata({
  title: "Inhoud",
  description: INHOUD_DESCRIPTION,
  path: "/inhoud",
  keywords: ["inhoud", "overzicht", "sitemap", "index", "KCVV Elewijt"],
});

const InhoudPage = async () => {
  // Every read is a section the loader degrades, so nothing is left to catch.
  const data = await runPromise(loadInhoudPage());
  return <InhoudPageView {...data} />;
};

export default InhoudPage;

export const revalidate = 3600;
