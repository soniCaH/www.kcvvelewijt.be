/**
 * Events list page (`/evenementen`): runs the loader and renders the view
 * (#3992, ADR 0003). `loader.ts` holds the read of the upcoming feed,
 * `view.tsx` the markup. The `(main)` group hosts both this list and the
 * `/evenementen/[slug]` detail; `/events/*` 301s here (see `next.config.ts`).
 */

import { Effect } from "effect";

import { runPromise } from "@/lib/effect/runtime";
import { buildPageMetadata } from "@/lib/seo/page-metadata";
import { loadEvenementenPage } from "./loader";
import { EvenementenPageView } from "./view";

export const metadata = buildPageMetadata({
  title: "Evenementen",
  description:
    "Alle aankomende evenementen van KCVV Elewijt — clubactiviteiten, jeugdevenementen en supportersuitjes.",
  path: "/evenementen",
  ogTitle: "Evenementen - KCVV Elewijt",
  ogDescription: "Alle aankomende evenementen van KCVV Elewijt",
  keywords: [
    "evenementen",
    "agenda",
    "activiteiten",
    "club",
    "jeugd",
    "KCVV Elewijt",
  ],
});

// 1h ISR — events listing; on-demand revalidation via /api/revalidate
// (revalidatePath '/evenementen') makes new/edited events appear sooner.
export const revalidate = 3600;

const EvenementenPage = async () => {
  const data = await runPromise(
    loadEvenementenPage().pipe(
      // Subject read: the events feed is this page's entire content, so a
      // failed read takes the page down with it (#2864).
      Effect.orDie,
    ),
  );
  return <EvenementenPageView {...data} />;
};

export default EvenementenPage;
