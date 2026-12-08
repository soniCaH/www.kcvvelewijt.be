/**
 * Sponsors page: runs the loader and renders the view (#3981, ADR 0003). The
 * example a page copies: `loader.ts` holds the reads, `view.tsx` the markup.
 */
import { Effect } from "effect";
import { runPromise } from "@/lib/effect/runtime";
import { buildPageMetadata } from "@/lib/seo/page-metadata";
import { loadSponsorsPage } from "./loader";
import { SponsorsPageView } from "./view";

export const metadata = buildPageMetadata({
  title: "Sponsors",
  description: "Overzicht van de sponsors die KCVV Elewijt steunen.",
  path: "/sponsors",
});

const SponsorsPageRoute = async () => {
  const data = await runPromise(
    loadSponsorsPage().pipe(
      // The wall is this page's subject: under ISR a caught failure would
      // cache an empty wall for the whole window, a throw keeps the last good page.
      Effect.orDie,
    ),
  );
  return <SponsorsPageView {...data} />;
};

export default SponsorsPageRoute;

// 15m ISR — the sponsor list itself changes rarely and editor publishes
// invalidate it on demand via /api/revalidate (revalidateTag 'sponsors'), so
// the window is not what keeps this page fresh.
//
// It is what bounds a failure. This route sits in the `(landing)` group, whose
// layout mounts `<MatchStripSlot>` — a BFF read that degrades to no strip and
// is then written into this page's ISR entry for the whole window (#2433 rule
// 5, cap 900s). The audit behind #2563 counted BFF routes by what each page
// file reads and so missed every route that inherits the strip from its layout.
export const revalidate = 900;
