/**
 * The `/jeugd` landing page's data (#3994, ADR 0003): the youth teams grouped
 * by division, the Jeugd articles and the editor's nav-hub cards. `page.tsx`
 * runs it; a test gives it `SanityService.layerTest` rows.
 *
 * Each of the three is a section of the nav hub, not the page's subject
 * (#2433 rule 3): a failed read drops that section to what it already renders
 * empty (no directory, the pinned nav cards), and never takes `/jeugd` down.
 */
import { Effect } from "effect";
import { degradeSection } from "@/lib/effect/degrade";
import {
  findArticlesPaginated,
  type ArticleVM,
} from "@/lib/repositories/article.repository";
import {
  findEditorialCards,
  type EditorialCardConfig,
} from "@/lib/repositories/jeugd-landing-page.repository";
import { findTeamsForLanding } from "@/lib/repositories/team.repository";
import {
  groupTeamsForLanding,
  type TeamLandingItem,
  type YouthDivisionGroup,
} from "@/lib/utils/group-teams";

export interface JeugdPageData {
  readonly youthByDivision: YouthDivisionGroup[];
  readonly articles: ArticleVM[];
  /** `null`: no editor config, so the grid shows its pinned nav cards. */
  readonly editorialConfig: EditorialCardConfig[] | null;
}

export const loadJeugdPage = Effect.fn("loadJeugdPage")(function* () {
  const [teams, articles, editorialConfig] = yield* Effect.all(
    [
      degradeSection(
        findTeamsForLanding(),
        [] as TeamLandingItem[],
        "[jeugd] failed to fetch youth teams",
      ),
      degradeSection(
        findArticlesPaginated({ offset: 0, limit: 3, category: "Jeugd" }),
        [] as ArticleVM[],
        "[jeugd] failed to fetch jeugd articles",
      ),
      degradeSection(
        findEditorialCards(),
        null as EditorialCardConfig[] | null,
        "[jeugd] editorial-cards lookup failed; falling back to the pinned nav cards.",
      ),
    ],
    { concurrency: "unbounded" },
  );
  const { youthByDivision } = groupTeamsForLanding(teams);
  return { youthByDivision, articles, editorialConfig } satisfies JeugdPageData;
});
