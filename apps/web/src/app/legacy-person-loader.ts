/**
 * Where an old Gatsby player or staff link now lives (#2227, #3993): the
 * name-slug of `/player/<name-slug>`, `/players/<name-slug>` and
 * `/staff/<name-slug>`, resolved against the club's people to the canonical
 * `/spelers/<psdId>` or `/staf/<psdId>`. The three routes run it and redirect;
 * a test gives it `SanityService.layerTest`.
 */
import { Effect } from "effect";
import { findPlayerNameRows } from "@/lib/repositories/player.repository";
import { findStaffNameRows } from "@/lib/repositories/staff.repository";
import { resolvePersonPsdId } from "@/lib/seo/legacy-redirect";

/** The canonical path of a legacy player slug, or `null` when nobody matches. */
export const loadLegacyPlayerPath = Effect.fn("loadLegacyPlayerPath")(
  function* (slug: string) {
    const psdId = resolvePersonPsdId(slug, yield* findPlayerNameRows());
    return psdId ? `/spelers/${psdId}` : null;
  },
);

/** The canonical path of a legacy staff slug, or `null` when nobody matches. */
export const loadLegacyStaffPath = Effect.fn("loadLegacyStaffPath")(function* (
  slug: string,
) {
  const psdId = resolvePersonPsdId(slug, yield* findStaffNameRows());
  return psdId ? `/staf/${psdId}` : null;
});
