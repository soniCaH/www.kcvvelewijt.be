/**
 * Scheurkalender — private InDesign-poster data source (#2137).
 *
 * Not a public page: `noindex` + unlinked (no nav/footer/sitemap entry,
 * reachable only by typing the URL). Renders the full-season A + B *league*
 * fixture table the club screenshots into the A2 season poster.
 * See `docs/design/mockups/phase-10-scheurkalender/`.
 *
 * Runs the loader (`loader.ts`, #3992, ADR 0003) and renders
 * `<ScheurkalenderPage>`, which is the plain view: data in, markup out.
 */

import type { Metadata } from "next";
import { Effect } from "effect";
import { runPromise } from "@/lib/effect/runtime";
import { ScheurkalenderPage } from "@/components/scheurkalender/ScheurkalenderPage";
import { loadScheurkalenderPage } from "./loader";

export const metadata: Metadata = {
  title: "Scheurkalender",
  description:
    "Interne wedstrijdkalender (competitie A + B) — bron voor de seizoensposter.",
  // Private tool: keep it out of search indexes (also unlinked everywhere).
  robots: { index: false, follow: false },
};

const ScheurkalenderPageRoute = async () => {
  const { matches, season } = await runPromise(
    loadScheurkalenderPage().pipe(
      // The senior-team list is this sheet's subject: a failed read takes the
      // render down to the one global boundary (#2864); the fixtures read of
      // each team degrades inside the loader.
      Effect.orDie,
    ),
  );
  return <ScheurkalenderPage matches={matches} season={season} />;
};

export default ScheurkalenderPageRoute;

// 15 min ISR — renders live PSD fixtures, so its cache is aligned to the BFF
// freshness window. Never generateStaticParams (PSD rate limits); ISR keeps
// per-request rendering fast without build fan-out.
export const revalidate = 900;
