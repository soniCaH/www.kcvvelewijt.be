/**
 * Where an old Gatsby youth link now lives (#2227, #3996): the age token of
 * `/jeugd/<age-token>` (`u9`, `u8-wit`), resolved against the youth teams to
 * the canonical `/ploegen/<slug>`. The route runs it and redirects; a test
 * gives it `SanityService.layerTest`.
 */
import { Effect } from "effect";
import { findYouthTeamRows } from "@/lib/repositories/team.repository";
import { resolveYouthSlug } from "@/lib/seo/legacy-redirect";

/** The canonical path of a legacy youth token, or `null` when no team of that age exists. */
export const loadLegacyYouthPath = Effect.fn("loadLegacyYouthPath")(function* (
  token: string,
) {
  const slug = resolveYouthSlug(token, yield* findYouthTeamRows());
  return slug ? `/ploegen/${slug}` : null;
});
