/**
 * Opponent History Page — /tegenstander/[clubId]: runs the loader and renders
 * the view (#3989, ADR 0003). `loader.ts` holds the reads, `view.tsx` the
 * markup.
 *
 * Not in navigation. Noindex — personal statistics/preview tool.
 */

import { notFound, unstable_rethrow } from "next/navigation";
import type { Metadata } from "next";
import { parsePsdId } from "@/lib/utils/psd-id";
import { DEFAULT_OG_IMAGE } from "@/lib/constants";
import { opponentHistoryDescription } from "./opponent-data";
import { readOpponentPage } from "./read";
import { OpponentPageView } from "./view";

/** Not-found metadata for an unparseable or unknown `clubId`. `robots` is
 *  still carried here — a 404'd opponent page must never become indexable
 *  just because the not-found branch forgot the tag. */
const NOT_FOUND_METADATA: Metadata = {
  title: "Tegenstander niet gevonden",
  robots: { index: false, follow: false },
};

interface OpponentPageProps {
  params: Promise<{ clubId: string }>;
}

/**
 * Build SEO metadata for the opponent history page using the route `clubId`.
 *
 * `robots: { index: false, follow: false }` is set on every branch — this
 * route stays noindex (triage 2026-09-10) regardless of whether the opponent
 * resolves. No `alternates` on any branch either: `buildPageMetadata` is
 * explicitly "not for noindex routes" (see `src/lib/seo/page-metadata.ts`),
 * so this Metadata object is hand-rolled the way `/wedstrijd/[matchId]` is,
 * minus its `alternates`.
 *
 * The title deliberately does not reuse `/wedstrijd/[matchId]`'s
 * `"KCVV Elewijt vs <opponent>"` string — this page is the whole head-to-head
 * record, not one match, so it borrows the page's own "Onderlinge
 * geschiedenis" kicker instead.
 */
export const generateMetadata = async ({
  params,
}: OpponentPageProps): Promise<Metadata> => {
  const { clubId: clubIdStr } = await params;
  const clubId = parsePsdId(clubIdStr);

  if (clubId === null) {
    return NOT_FOUND_METADATA;
  }

  try {
    const data = await readOpponentPage(clubId);
    if (!data) {
      return NOT_FOUND_METADATA;
    }

    const { opponentName } = data;
    const title = `Onderlinge geschiedenis met ${opponentName}`;
    const description = opponentHistoryDescription(opponentName);

    return {
      title,
      description,
      robots: { index: false, follow: false },
      openGraph: {
        title,
        description,
        type: "website",
        images: [DEFAULT_OG_IMAGE],
      },
    };
  } catch (error) {
    // Next control-flow throws (`notFound()`, the build-time
    // `DYNAMIC_SERVER_USAGE` bailout) pass through (#3135).
    unstable_rethrow(error);
    // Mirrors /wedstrijd/[matchId]'s generateMetadata: a genuine upstream
    // failure degrades metadata generation to the not-found title rather
    // than 500ing here. The page component awaits the same memoized read
    // separately and surfaces the real failure through Next's error
    // boundary (or notFound() for a genuinely unknown club).
    return NOT_FOUND_METADATA;
  }
};

// 15 min ISR — renders live PSD opponent-match history, aligned to the BFF
// freshness window.
export const revalidate = 900;

// No static prerendering — the body fetches live PSD data via the rate-limited
// BFF. Empty, but required: without this export the segment never enters the
// ISR cache and `revalidate` is inert (#2391).
export const generateStaticParams = async () => {
  return [];
};

const OpponentPage = async ({ params }: OpponentPageProps) => {
  const { clubId: clubIdStr } = await params;
  const clubId = parsePsdId(clubIdStr);

  if (clubId === null) notFound();

  const data = await readOpponentPage(clubId);
  if (!data) notFound();

  return <OpponentPageView clubId={clubId} {...data} />;
};

export default OpponentPage;
