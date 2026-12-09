/**
 * Dynamic Open Graph Image for Staff Member Pages
 *
 * Staff carry no shirt number, so the crest fills the stamp and the organigram
 * position becomes the meta line. Layout, palette and typography live in
 * `@/lib/og/share-card`.
 */

import { runPromise } from "@/lib/effect/runtime";
import { OG_CONTENT_TYPE, OG_SIZE, renderShareCard } from "@/lib/og/share-card";
import { loadStaffShareCard } from "./opengraph-card";

export const runtime = "nodejs";

export const size = OG_SIZE;

export const contentType = OG_CONTENT_TYPE;

// This route is ISR-cached (the parent segment exports `generateStaticParams`)
// and, like every such route, defaults to `revalidate: false` — permanently
// cached — unless it declares its own window. A degraded club-card fallback
// would otherwise be baked in for the life of the deploy on a Sanity flake
// during its first render, and `/api/revalidate` cannot rescue it:
// `revalidatePath` targets the sibling page route, not this one. Matches
// `page.tsx`'s own 86400s window rather than the general 900s cap
// (`cross-page-consistency.test.ts` rule 5): `/staf/[slug]` is the one route
// #2433 deliberately left at 86400 despite degrading a Sanity section, and this
// image shares the same subject and the same webhook- freshness argument (#2863
// review round 2, finding 2).
export const revalidate = 86400;

interface ImageProps {
  params: Promise<{ slug: string }>;
}

/**
 * Generate an Open Graph PNG for a staff member identified by the provided slug.
 *
 * @param params - A promise resolving to the member's PSD id as `slug`
 * @returns A 1200×630 PNG with the club crest, the member's name and their role
 */
const Image = async ({ params }: ImageProps) => {
  const { slug } = await params;

  // `loadStaffShareCard` degrades a failed read to the club card.
  const card = await runPromise(loadStaffShareCard(slug));

  return renderShareCard(card);
};

export default Image;
