/**
 * The sponsors page's data (#3981, ADR 0003): every active Sponsor, mapped to
 * the wall's shape and ordered by tier, then name. `page.tsx` runs it; a test
 * gives it `SanityService.layerTest` rows.
 */
import { Effect } from "effect";
import { findSponsors } from "@/lib/repositories/sponsor.repository";
import type { Sponsor } from "@/components/sponsors";
import { sortByTierThenName } from "@/components/sponsors/sortByTierThenName";

export interface SponsorsPageData {
  readonly sponsors: readonly Sponsor[];
}

export const loadSponsorsPage = Effect.fn("loadSponsorsPage")(function* () {
  const rows = yield* findSponsors();
  const sponsors = rows
    .map((row): Sponsor => ({
      id: row.id,
      name: row.name,
      logo: row.logoUrl ?? "",
      url: row.url ?? undefined,
      tier: row.tier ?? undefined,
      featured: row.featured,
      description: row.description ?? undefined,
    }))
    .sort(sortByTierThenName);
  return { sponsors } satisfies SponsorsPageData;
});
