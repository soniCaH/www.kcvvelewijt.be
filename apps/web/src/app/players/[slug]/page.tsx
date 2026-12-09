import { Effect } from "effect";
import { notFound, permanentRedirect } from "next/navigation";

import { runPromise } from "@/lib/effect/runtime";
import { loadLegacyPlayerPath } from "../../legacy-person-loader";

interface LegacyPlayerProps {
  params: Promise<{ slug: string }>;
}

/**
 * Legacy plural player URL `/players/<name-slug>`. Same resolution as
 * `/player/<name-slug>` — kept as a sibling shim rather than a cross-segment
 * re-export (importing through a `[slug]` literal path is bundler-fragile).
 * The old static `/players/:slug → /spelers/:slug` rename was removed because
 * it passed a name-slug to the psdId-keyed route and 404'd (#2227, SEO-7).
 */
const LegacyPlayersRedirect = async ({ params }: LegacyPlayerProps) => {
  const { slug } = await params;
  const path = await runPromise(
    // Subject read: this route exists only to resolve the redirect target, so a
    // failed read takes the page down with it (#2864).
    loadLegacyPlayerPath(slug).pipe(Effect.orDie),
  );
  if (!path) notFound();
  permanentRedirect(path);
};

export default LegacyPlayersRedirect;
