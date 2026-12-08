/**
 * The team's Open Graph card (#3990, ADR 0003): what `opengraph-image.tsx`
 * renders, read through `findTeamBySlug`. A test gives it
 * `SanityService.layerTest`.
 *
 * An OG route has no error boundary to bubble into — a throw there serves a
 * broken image to every social crawler (#2863) — so a failed read, typed or a
 * defect, resolves to the club card. `degradeSection`, not a plain
 * `Effect.catch`: it also covers a stray defect elsewhere in the effect.
 */
import { Effect } from "effect";
import { degradeSection } from "@/lib/effect/degrade";
import { findTeamBySlug } from "@/lib/repositories/team.repository";
import type { ShareCardProps } from "@/lib/og/share-card";

/** Club-branded card for an unknown or unfetchable team. */
export const FALLBACK_CARD: ShareCardProps = {
  nameTop: "KCVV",
  nameBottom: "Elewijt",
};

export const loadTeamShareCard = Effect.fn("loadTeamShareCard")(function* (
  slug: string,
) {
  return yield* degradeSection(
    findTeamBySlug(slug).pipe(
      Effect.map((team): ShareCardProps => {
        if (!team) return FALLBACK_CARD;
        // Same helper as the `<h1>` and the `<title>` — the share card used to
        // be the third of three names one team could go by (#2630).
        const displayName = team.displayName;
        if (displayName === "") return FALLBACK_CARD;
        const meta = team.tagline ?? team.divisionFull ?? team.division;
        return {
          nameTop: "KCVV Elewijt",
          nameBottom: displayName,
          // Falls back to the division: the card has no mono pill of its own,
          // so unlike the hero this slot is not a duplicate (#2630).
          ...(meta ? { meta } : {}),
        };
      }),
    ),
    FALLBACK_CARD,
    "[ploegen/[slug]/opengraph-image] team read failed; falling back to the club card.",
  );
});
