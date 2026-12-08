/**
 * Match Detail Page: runs the loader and renders the view (#3995, ADR 0003).
 * `read.ts` holds the match read the layout and the metadata share,
 * `loader.ts` the reads around it, `view.tsx` the markup.
 */
import { Effect } from "effect";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { runPromise } from "@/lib/effect/runtime";
import { parsePsdId } from "@/lib/utils/psd-id";
import { buildMatchMetadata } from "./utils";
import { loadMatchPage } from "./loader";
import { readMatch } from "./read";
import { MatchPageView } from "./view";

interface MatchPageProps {
  params: Promise<{ matchId: string }>;
}

// No static prerendering — the body fetches live PSD match data via the
// rate-limited BFF. Empty, but required: without this export the segment never
// enters the ISR cache and `revalidate` is inert (#2391).
export const generateStaticParams = async () => {
  return [];
};

/**
 * Build SEO metadata for a match page using the route `matchId`.
 *
 * Reads the match for the given `params.matchId` and produces a metadata
 * object containing a page `title`; when match data is available, also adds
 * `description` and `openGraph` fields populated from the match.
 */
export const generateMetadata = async ({
  params,
}: MatchPageProps): Promise<Metadata> => {
  const { matchId } = await params;
  const numericId = parsePsdId(matchId);

  if (numericId === null) {
    return {
      title: "Wedstrijd niet gevonden",
      // #2963/#2968: belt-and-braces. The same-segment `layout.tsx` now
      // gets a real 404 here, but this noindex stays in case a future
      // `loading.tsx`/ancestor boundary ever reintroduces the soft 200.
      robots: { index: false, follow: false },
    };
  }

  const read = await readMatch(numericId);
  // An unknown match 404s here too: the same-segment `layout.tsx` (#2968)
  // awaits the same memoized read ahead of this one and is what puts the 404
  // on the wire. Never a baked-in generic title for a match that does not
  // exist (#3135).
  if (read._tag === "NotFound") notFound();
  // #2963: deliberately NOT noindex. A failed read cannot tell an unknown
  // match from a BFF failure — an unknown PSD id returns 200 with an empty
  // body and dies at `response.json()`, exactly like a transient outage.
  // Emitting noindex here would ask Google to drop live match pages during an
  // outage. Only the `parsePsdId` branch above, which can never be a real
  // match, carries it.
  if (read._tag === "Failed") return { title: "Wedstrijd niet gevonden" };

  return buildMatchMetadata(read.match, numericId);
};

const MatchPage = async ({ params }: MatchPageProps) => {
  const { matchId } = await params;
  const numericId = parsePsdId(matchId);

  if (numericId === null) {
    notFound();
  }

  const read = await readMatch(numericId);
  if (read._tag === "NotFound") notFound();
  // Rethrown, so ISR keeps serving the last good render.
  if (read._tag === "Failed") throw read.error;

  const data = await runPromise(
    loadMatchPage(matchId, numericId, read.match).pipe(
      // What the loader leaves in the channel is a transient BFF failure on
      // the ranking read: it rejects, so ISR keeps the last good page rather
      // than caching a page without its table (#2778). Every Sanity read is a
      // section the loader already degrades.
      Effect.orDie,
    ),
  );
  return <MatchPageView {...data} />;
};

export default MatchPage;

/**
 * ISR at 15 minutes: the cap for a route carrying a BFF-fed section (#2433
 * rule 5; `REVALIDATE_CAP_SECONDS` in `cross-page-consistency.test.ts`). The
 * window is not shorter because every regeneration is an ISR write (#3708).
 *
 * Freshness: a new final score shows after the BFF's own match-detail KV TTL
 * (`apps/api` `matchDetailTtl`) plus up to 15 min of ISR on top, and the first
 * visitor after the window still gets the old page while it regenerates. A
 * section that degraded quietly (standings, linked articles or galleries
 * during a short outage) stays cached for the whole window too. The page's own
 * Sanity reads (linked articles/galleries) are tag-cached (Scope B), so
 * re-running this render does not re-hit the Sanity CDN.
 */
export const revalidate = 900;
