import { Effect } from "effect";
import { notFound, permanentRedirect } from "next/navigation";

import { runPromise } from "@/lib/effect/runtime";
import { loadLegacyPlayerPath } from "../../legacy-person-loader";

interface LegacyPlayerProps {
  params: Promise<{ slug: string }>;
}

/**
 * Legacy Gatsby player profile URL (`/player/<name-slug>`, also reached via the
 * old plural `/players/<name-slug>`). Resolve the name-slug to a `psdId` and
 * 308 to the canonical `/spelers/<psdId>` route; 404 when the person is gone.
 * `permanentRedirect` emits a 308 — the SEO-equivalent of the AC's "301", and
 * consistent with every `permanent: true` rename in next.config.
 */
const LegacyPlayerRedirect = async ({ params }: LegacyPlayerProps) => {
  const { slug } = await params;
  const path = await runPromise(
    // Subject read: this route exists only to resolve the redirect target, so a
    // failed read takes the page down with it (#2864).
    loadLegacyPlayerPath(slug).pipe(Effect.orDie),
  );
  if (!path) notFound();
  permanentRedirect(path);
};

export default LegacyPlayerRedirect;
