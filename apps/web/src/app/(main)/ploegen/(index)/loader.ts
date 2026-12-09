/**
 * The team listing's data (#3990, ADR 0003): every team the landing page
 * groups, split into the two flagships and the directory. `page.tsx` runs it;
 * a test gives it `SanityService.layerTest` rows.
 *
 * The page survives without its teams: a failed read, typed or a defect,
 * gives an empty list, so the page renders its header and no cards.
 */
import { Effect } from "effect";
import { degradeSection } from "@/lib/effect/degrade";
import { findTeamsForLanding } from "@/lib/repositories/team.repository";
import {
  groupTeamsForLanding,
  type GroupedTeams,
} from "@/lib/utils/group-teams";

export const loadTeamsPage = Effect.fn("loadTeamsPage")(function* () {
  const teams = yield* degradeSection(
    findTeamsForLanding(),
    [],
    "[ploegen] failed to fetch teams",
  );
  return groupTeamsForLanding(teams);
});

export type TeamsPageData = GroupedTeams;
