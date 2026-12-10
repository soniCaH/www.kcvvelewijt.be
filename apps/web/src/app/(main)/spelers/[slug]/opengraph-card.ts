/**
 * The player's Open Graph card (#3993, ADR 0003): what `opengraph-image.tsx`
 * renders, read through `findPlayerByPsdId`. A test gives it
 * `SanityService.layerTest`.
 *
 * An OG route has no error boundary to bubble into — a throw there serves a
 * broken image to every social crawler (#2863) — so a failed read, typed or a
 * defect, resolves to the club card. `degradeSection`, not a plain
 * `Effect.catch`: it also covers a stray defect elsewhere in the effect.
 */
import { Effect } from "effect";
import { degradeSection } from "@/lib/effect/degrade";
import { findPlayerByPsdId } from "@/lib/repositories/player.repository";
import type { ShareCardProps } from "@/lib/og/share-card";

/** Club-branded card for an unknown or unfetchable player. */
export const FALLBACK_CARD: ShareCardProps = {
  nameTop: "KCVV",
  nameBottom: "Elewijt",
};

export const loadPlayerShareCard = Effect.fn("loadPlayerShareCard")(function* (
  slug: string,
) {
  return yield* degradeSection(
    findPlayerByPsdId(slug).pipe(
      Effect.map((player): ShareCardProps => {
        if (!player) return FALLBACK_CARD;
        return {
          ...(player.number !== undefined
            ? { stampText: String(player.number) }
            : {}),
          nameTop: player.firstName,
          nameBottom: player.lastName,
          // Same subject as the metadata description (#2567 review): position
          // when authored, else the active team, so the card and its caption
          // never disagree about what's known.
          ...(player.metaLabel ? { meta: player.metaLabel } : {}),
        };
      }),
    ),
    FALLBACK_CARD,
    "[spelers/[slug]/opengraph-image] player read failed; falling back to the club card.",
  );
});
