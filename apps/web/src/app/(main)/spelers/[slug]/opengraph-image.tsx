/**
 * Dynamic Open Graph Image for Player Pages
 *
 * The shirt number fills the stamp; players without one fall back to the crest.
 * Layout, palette and typography live in `@/lib/og/share-card`.
 */

import { runPromise } from "@/lib/effect/runtime";
import { OG_CONTENT_TYPE, OG_SIZE, renderShareCard } from "@/lib/og/share-card";
import { loadPlayerShareCard } from "./opengraph-card";

export const runtime = "nodejs";

export const size = OG_SIZE;

export const contentType = OG_CONTENT_TYPE;

// This route is ISR-cached (the parent segment exports `generateStaticParams`)
// and, like every such route, defaults to `revalidate: false` — permanently
// cached — unless it declares its own window. A degraded club-card fallback
// would otherwise be baked in for the life of the deploy on a Sanity flake
// during its first render, and `/api/revalidate` cannot rescue it:
// `revalidatePath` targets the sibling page route, not this one. Matches
// `page.tsx`'s own 900s window (#2433 rule 5 cap) so a degraded card self-heals
// on the same cadence as the page it illustrates (#2863 review round 2, finding
// 2).
export const revalidate = 900;

interface ImageProps {
  params: Promise<{ slug: string }>;
}

/**
 * Generate an Open Graph PNG for a player identified by the provided slug.
 *
 * @param params - A promise resolving to the player's PSD id as `slug`
 * @returns A 1200×630 PNG with the player's shirt number, name and position
 */
const Image = async ({ params }: ImageProps) => {
  const { slug } = await params;

  // `loadPlayerShareCard` degrades a failed read to the club card.
  const card = await runPromise(loadPlayerShareCard(slug));

  return renderShareCard(card);
};

export default Image;
