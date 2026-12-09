/**
 * The staff member's Open Graph card (#3993, ADR 0003): what
 * `opengraph-image.tsx` renders, read through `findStaffMemberByPsdId`. A test
 * gives it `SanityService.layerTest`.
 *
 * An OG route has no error boundary to bubble into — a throw there serves a
 * broken image to every social crawler (#2863) — so a failed read, typed or a
 * defect, resolves to the club card. `degradeSection`, not a plain
 * `Effect.catch`: it also covers a stray defect elsewhere in the effect.
 */
import { Effect } from "effect";
import { degradeSection } from "@/lib/effect/degrade";
import { findStaffMemberByPsdId } from "@/lib/repositories/staff.repository";
import type { ShareCardProps } from "@/lib/og/share-card";

/** Club-branded card for an unknown or unfetchable staff member. */
export const FALLBACK_CARD: ShareCardProps = {
  nameTop: "KCVV",
  nameBottom: "Elewijt",
};

export const loadStaffShareCard = Effect.fn("loadStaffShareCard")(function* (
  slug: string,
) {
  return yield* degradeSection(
    findStaffMemberByPsdId(slug).pipe(
      Effect.map((member): ShareCardProps => {
        if (!member) return FALLBACK_CARD;
        const role = member.organigramPositions[0]?.title;
        return {
          nameTop: member.firstName,
          nameBottom: member.lastName,
          ...(role ? { meta: role } : {}),
        };
      }),
    ),
    FALLBACK_CARD,
    "[staf/[slug]/opengraph-image] staff-member read failed; falling back to the club card.",
  );
});
