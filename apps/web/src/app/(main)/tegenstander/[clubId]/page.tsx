/**
 * Opponent History Page — /tegenstander/[clubId]: runs the loader and renders
 * the view (#3989, ADR 0003). `loader.ts` holds the reads, `view.tsx` the
 * markup.
 *
 * Not in navigation. Noindex — personal statistics/preview tool.
 */

import type { Metadata } from "next";
import { parsePsdId } from "@/lib/utils/psd-id";
import { opponentMetadata, readOpponentOr404, readOpponentPage } from "./read";
import { OpponentPageView } from "./view";

interface OpponentPageProps {
  params: Promise<{ clubId: string }>;
}

/** SEO metadata for the opponent of the route's `clubId` (`opponentMetadata`). */
export const generateMetadata = async ({
  params,
}: OpponentPageProps): Promise<Metadata> => {
  const { clubId } = await params;
  return opponentMetadata(parsePsdId(clubId), readOpponentPage);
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
  const { clubId, data } = await readOpponentOr404(
    parsePsdId(clubIdStr),
    readOpponentPage,
  );
  return <OpponentPageView clubId={clubId} {...data} />;
};

export default OpponentPage;
