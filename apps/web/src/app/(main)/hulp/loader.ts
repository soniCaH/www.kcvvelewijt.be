/**
 * The `/hulp` data (#3995, ADR 0003): the org structure and the FAQ paths, the
 * youth team card, and what the view derives from them. `page.tsx` runs it; a
 * test gives it `SanityService.layerTest`.
 */
import { Effect } from "effect";
import { degradeSection } from "@/lib/effect/degrade";
import { findResponsibilityPaths } from "@/lib/repositories/responsibility.repository";
import { findOrgChartNodes } from "@/lib/repositories/staff.repository";
import { findTeamsForLanding } from "@/lib/repositories/team.repository";
import { responsibilityPathsToFaqEntries } from "@/lib/responsibility-utils";
import { isAgeCode } from "@/lib/utils/group-teams";
import { seasonStartYear } from "@/lib/utils/season";
import { deriveStructureIndex } from "@/components/organigram";

export const loadHulpPage = Effect.fn("loadHulpPage")(function* (now: Date) {
  // Subject read: both the org structure and the FAQ are this page's entire
  // content, so a failed read stays in the error channel and `page.tsx` takes
  // the page down with it (#2864).
  const [members, responsibilityPaths] = yield* Effect.all(
    [findOrgChartNodes(), findResponsibilityPaths()],
    { concurrency: 2 },
  );

  // Context read: the youth team card (#3558) is an extra above the search
  // results, so a failed read only drops the card. The coordinator and TVJO
  // boxes it shows are already in `members` (by `roleCode`). The landing read
  // carries each team's staff, so a "Staf van …" link only aims at `#staf`
  // where the team page renders that section.
  const teams = yield* degradeSection(
    findTeamsForLanding(),
    [],
    "[HulpHubPage] failed to load youth teams — no team card",
  );
  const youthTeamCard = {
    teams: teams.flatMap((t) =>
      t.age && isAgeCode(t.age)
        ? [
            {
              _id: t._id,
              slug: t.slug,
              name: t.name,
              displayName: t.displayName,
              age: t.age,
              hasStaff: (t.staff?.length ?? 0) > 0,
            },
          ]
        : [],
    ),
    seasonYear: seasonStartYear(now),
    calendarYear: now.getFullYear(),
  };

  return {
    members,
    responsibilityPaths,
    youthTeamCard,
    structureIndex: deriveStructureIndex(members),
    faqEntries: responsibilityPathsToFaqEntries(responsibilityPaths),
  };
});

export type HulpPageData = Effect.Success<ReturnType<typeof loadHulpPage>>;
