/**
 * Player Detail Page — /spelers/[slug]: runs the loader and renders the view
 * (#3993, ADR 0003). `loader.ts` holds the reads, `view.tsx` the markup and
 * its composition notes.
 */

import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { runPromise } from "@/lib/effect/runtime";
import { SITE_CONFIG, DEFAULT_OG_IMAGE } from "@/lib/constants";
import { loadPlayerPage } from "./loader";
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
    const player = await fetchPlayerOrNull(slug);
    if (!player)
      return {
        title: "Speler niet gevonden",
        // #2963/#2968: belt-and-braces. The same-segment `layout.tsx` now
        // gets a real 404 here, but this noindex stays in case a future
        // `loading.tsx`/ancestor boundary ever reintroduces the soft 200.
        robots: { index: false, follow: false },
      };

    const fullName =
      `${player.firstName} ${player.lastName}`.trim() || "Speler";
    // `metaLabel` (position, else team — #2567) is the same subject the OG
    // share card's `meta` line uses, so the two surfaces in one share
    // preview never disagree. The bare-name rung only fires when neither is
    // known; "bij KCVV Elewijt" still adds the club affiliation beyond the
    // title, so it's kept rather than an empty description.
    const subject = player.metaLabel || fullName;
    const description = `${subject} bij KCVV Elewijt`;

    return {
      title: fullName,
      description,
      alternates: { canonical: `${SITE_CONFIG.siteUrl}/spelers/${slug}` },
      openGraph: {
        title: fullName,
        description,
        type: "profile",
        firstName: player.firstName,
        lastName: player.lastName,
        images: player.imageUrl
          ? [{ url: player.imageUrl, alt: fullName }]
          : [DEFAULT_OG_IMAGE],
      },
    };
  } catch {
    return {
      title: "Speler niet gevonden",
      // Deliberately NOT noindex: this `catch` fires on a read failure
      // (Sanity/BFF outage, timeout, parse error), not only on an unknown
      // id. Emitting noindex here would ask Google to drop a live, indexed
      // page during an outage. Only the genuine not-found branch above
      // carries it.
    };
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
