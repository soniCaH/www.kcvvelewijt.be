/**
 * The sponsor wall's data (#3994, ADR 0003): the Sponsors of the hoofd and
 * sponsor tiers, in the wall's shape. The homepage loader and the team page
 * read it and hand it to `<SponsorsSection>`; a test gives it
 * `SanityService.layerTest`.
 */
import { Effect } from "effect";
import { degradeSection } from "@/lib/effect/degrade";
import { findSponsors } from "@/lib/repositories/sponsor.repository";
import type { Sponsor } from "@/components/sponsors";

/**
 * The wall is a section of the page, not its subject: a failed read degrades to
 * an empty wall, which `<SponsorsBlock>` renders as nothing, rather than taking
 * the page down. `degradeSection`, not `Effect.catch` — `findSponsors()` carries
 * a typed `SanityReadError` (#2864), and a `catch` would only catch that
 * channel, not a stray defect elsewhere in the same `Effect.gen` (#2505
 * round-3 review finding M1).
 */
export const loadSponsorWall = Effect.fn("loadSponsorWall")(function* () {
  return yield* degradeSection(
    findSponsors().pipe(
      Effect.map((all) =>
        all
          .filter(
            (s) =>
              s.tier === "hoofdsponsor" ||
              s.tier === "sponsor" ||
              (!s.tier &&
                s.type &&
                ["crossing", "green", "white"].includes(s.type)),
          )
          .map((s): Sponsor => ({
            id: s.id,
            name: s.name,
            logo: s.logoUrl ?? "",
            url: s.url ?? undefined,
            tier: s.tier ?? "sponsor",
          })),
      ),
    ),
    [] as Sponsor[],
    "[SponsorsSection] sponsors read failed; falling back to an empty list.",
  );
});
