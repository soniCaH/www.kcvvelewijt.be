/**
 * Calendar page (`/kalender`): runs the loader and renders the view (#3992,
 * ADR 0003). `loader.ts` holds the reads, `initial-state.ts` what the request
 * seeds the widget with, `view.tsx` the markup.
 */

import { headers } from "next/headers";
import { Effect } from "effect";
import { runPromise } from "@/lib/effect/runtime";
import { buildPageMetadata } from "@/lib/seo/page-metadata";
import {
  readCalendarInitialState,
  type CalendarSearchParams,
} from "./initial-state";
import { loadCalendarPage } from "./loader";
import { CalendarPageView } from "./view";

export const metadata = buildPageMetadata({
  // Two different labels for this route, on purpose (#2415): the flat nav says
  // "Wedstrijden" — short enough for a one-line bar — while the page's H1 and
  // its metadata both say "Wedstrijdkalender". The title was the thing out of
  // step; it used to read "Kalender", matching neither.
  title: "Wedstrijdkalender",
  description:
    "Alle wedstrijden én clubactiviteiten van KCVV Elewijt op één kalender — A-ploeg, B-ploeg en jeugd. Bekijk per maand, week of als agenda, of abonneer je op je ploeg.",
  path: "/kalender",
  ogTitle: "Wedstrijdkalender — KCVV Elewijt",
  ogDescription:
    "Alle wedstrijden én clubactiviteiten van KCVV Elewijt op één kalender.",
  keywords: [
    "wedstrijden",
    "kalender",
    "agenda",
    "evenementen",
    "activiteiten",
    "A-ploeg",
    "B-ploeg",
    "jeugd",
    "KCVV Elewijt",
  ],
});

const CalendarPage = async ({
  searchParams,
}: {
  searchParams: Promise<CalendarSearchParams>;
}) => {
  const initialState = readCalendarInitialState(
    await searchParams,
    await headers(),
  );
  const data = await runPromise(
    loadCalendarPage().pipe(
      // The team list is this page's subject: an empty calendar would claim
      // the club plays nothing (#2399), so a failed read takes the page down
      // to the one global boundary (#2433 rule 2/3). Every other read of the
      // loader degrades on its own.
      Effect.orDie,
    ),
  );
  return <CalendarPageView {...data} {...initialState} />;
};

export default CalendarPage;

// Skip build-time prerendering — the page depends on BFF + Sanity APIs
// that aren't available during build. Runtime caching is handled by the BFF
// layer (24h KV cache) so per-request rendering is still fast.
export const dynamic = "force-dynamic";
