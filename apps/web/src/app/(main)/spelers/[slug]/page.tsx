/**
 * Player Detail Page — /spelers/[slug]: runs the loader and renders the view
 * (#3993, ADR 0003). `loader.ts` holds the reads, `view.tsx` the markup and
 * its composition notes.
 */

import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { runPromise } from "@/lib/effect/runtime";
import {
  loadPlayerPage,
  playerMetadata,
  PLAYER_READ_FAILED_METADATA,
} from "./loader";
import { fetchPlayerOrNull } from "./player-data";
import { PlayerPageView } from "./view";

interface PlayerPageProps {
  params: Promise<{ slug: string }>;
}

// No static prerendering — the page body fetches PSD-synced Sanity data
// which we don't want to hammer at build time. Pages are built on-demand
// and ISR-cached (see `revalidate` at the bottom of this file).
export const generateStaticParams = async () => {
  return [];
};

export const generateMetadata = async ({
  params,
}: PlayerPageProps): Promise<Metadata> => {
  const { slug } = await params;
  try {
    return playerMetadata(slug, await fetchPlayerOrNull(slug));
  } catch {
    return PLAYER_READ_FAILED_METADATA;
  }
};

const PlayerPage = async ({ params }: PlayerPageProps) => {
  const { slug } = await params;

  // Subject read: the player is this page's entire content, so a failed
  // read takes it down with it — `null` (genuinely no such player) is the
  // only case that resolves to `notFound()` (#2864). The same-segment
  // `layout.tsx` already ran this exact check before the shell flushed
  // (#2968); `cache()` means this call reuses that read rather than firing
  // a second one.
  const player = await fetchPlayerOrNull(slug);

  if (!player) notFound();

  return <PlayerPageView {...await runPromise(loadPlayerPage(slug, player))} />;
};

export default PlayerPage;

// 15m ISR — player data is PSD-synced + editor-published and on-demand
// revalidation keeps it fresh via /api/revalidate (revalidateTag 'players'),
// so the window is not what keeps this page current.
//
// It is what bounds a failure. This route's layout mounts `<MatchStripSlot>`, a
// BFF read that degrades to no strip, and the "Verder lezen." row above now
// degrades to nothing as well — both are then written into this page's ISR
// entry for the whole window (#2433 rule 5, cap 900s). `/api/revalidate` busts
// a profile on a `player` change only, never on an article publish, so nothing
// else shortens it.
export const revalidate = 900;
