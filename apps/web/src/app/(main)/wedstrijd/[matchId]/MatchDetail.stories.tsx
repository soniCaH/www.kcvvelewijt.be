/**
 * Pages/* assembly story for `/wedstrijd/[matchId]` — the Phase 6.B match
 * detail composition.
 *
 * Renders the visible page sections (MatchHero → MatchLineupSection →
 * MatchEventsSection → MatchStandingsSection → RelatedRow) with fixture
 * data, mirroring the server `page.tsx` body but WITHOUT the server-only
 * chrome (`<MatchStripSlot>`, `<PageViewTracker>`, `<TrackInView>`,
 * `<JsonLd>`), which require runtime BFF / Sanity fetches and analytics
 * context. Functional smoke for the assembled route lives in the Playwright
 * suite; the per-section visuals are VR-tested under `Features/Matches/*`
 * and `Features/Related/RelatedRow`.
 *
 * `<MatchArticleLinkCard>` is retired (#2443/#2581) — the recap article now
 * folds into `<RelatedRow>`'s domain tier as one card among the rest.
 *
 * Per `apps/web/CLAUDE.md`, Pages/* stories are NOT VR-tested. Add or change
 * visual baselines on the per-section stories
 * (`Features/Matches/MatchHero`, `…/MatchLineupSection`, `…/MatchEventsSection`,
 * `…/MatchStandingsSection`, `Features/Related/RelatedRow`) instead.
 */

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fixtureImage } from "@test-fixtures/images";
import type { RankingEntry } from "@kcvv/api-contract";
import { MatchHero } from "@/components/match/MatchHero";
import { MatchPracticalAnalytics } from "@/components/match/MatchPracticalAnalytics";
import { MatchLineupSection } from "@/components/match/MatchLineupSection";
import type { LineupPlayer } from "@/components/match/MatchLineup/MatchLineup";
import { MatchEventsSection } from "@/components/match/MatchEventsSection";
import type { MatchEvent } from "@/components/match/MatchEvents/MatchEvents";
import { MatchStandingsSection } from "@/components/match/MatchStandingsSection";
import { RelatedRow } from "@/components/related/RelatedRow";
import type { RelatedRowItem } from "@/lib/utils/related-content.types";
import {
  EditorialLink,
  PageContainer,
  StripedSeam,
} from "@/components/design-system";
import { planMatchBody } from "./utils";

const KCVV_LOGO = fixtureImage("sponsor-logo", 0);
const OPPONENT_LOGO = fixtureImage("sponsor-logo", 1);

const HOME_NAME = "KCVV Elewijt";
const AWAY_NAME = "RC Mechelen";

const finishedDate = new Date("2025-09-06T13:30:00Z");

const homeLineup: LineupPlayer[] = [
  {
    id: 1,
    name: "Ben Lievens",
    number: 1,
    minutesPlayed: 90,
    isCaptain: false,
    status: "starter",
    isKeeper: true,
  },
  {
    id: 4,
    name: "Wim Verhoeven",
    number: 5,
    minutesPlayed: 90,
    isCaptain: true,
    status: "starter",
  },
  {
    id: 5,
    name: "Maxim Breugelmans",
    number: 6,
    minutesPlayed: 90,
    isCaptain: false,
    status: "starter",
    card: "yellow",
  },
  {
    id: 6,
    name: "Lars De Vos",
    number: 7,
    minutesPlayed: 71,
    isCaptain: false,
    status: "substituted",
  },
  {
    id: 7,
    name: "Pieter De Bondt",
    number: 16,
    minutesPlayed: 19,
    isCaptain: false,
    status: "subbed_in",
  },
];

const awayLineup: LineupPlayer[] = [
  {
    id: 11,
    name: "Stijn Vandenberg",
    number: 1,
    minutesPlayed: 90,
    isCaptain: false,
    status: "starter",
    isKeeper: true,
  },
  {
    id: 12,
    name: "Kevin Smets",
    number: 3,
    minutesPlayed: 90,
    isCaptain: false,
    status: "starter",
    card: "yellow",
  },
  {
    id: 13,
    name: "Robbie Vermeiren",
    number: 10,
    minutesPlayed: 90,
    isCaptain: true,
    status: "starter",
  },
];

const events: MatchEvent[] = [
  { id: 1, type: "goal", minute: 12, team: "home", player: "Lars De Vos" },
  {
    id: 2,
    type: "yellow_card",
    minute: 28,
    team: "away",
    player: "Kevin Smets",
  },
  {
    id: 3,
    type: "goal",
    minute: 45,
    additionalTime: 2,
    team: "home",
    player: "Maxim Breugelmans",
    isPenalty: true,
  },
  { id: 4, type: "goal", minute: 56, team: "away", player: "Tom Janssens" },
  {
    id: 5,
    type: "substitution",
    minute: 71,
    team: "home",
    playerIn: "Pieter De Bondt",
    playerOut: "Lars De Vos",
  },
  {
    id: 6,
    type: "goal",
    minute: 78,
    team: "home",
    player: "Maxim Breugelmans",
  },
];

const entry = (
  position: number,
  team_id: number,
  team_name: string,
  played: number,
  won: number,
  drawn: number,
  lost: number,
  goals_for: number,
  goals_against: number,
  points: number,
): RankingEntry => {
  return {
    position,
    team_id,
    club_id: team_id,
    team_name,
    played,
    won,
    drawn,
    lost,
    goals_for,
    goals_against,
    goal_difference: goals_for - goals_against,
    points,
  } as RankingEntry;
};

// KCVV (club 1235) vs RC Mechelen (club 103) — both rows surface from the full
// division, KCVV tinted.
const KCVV_CLUB_ID = 1235;
const AWAY_CLUB_ID = 103;
const standings: RankingEntry[] = [
  entry(1, 101, "KSK Kampenhout", 18, 13, 3, 2, 41, 17, 42),
  entry(2, 102, "FC Perk", 18, 12, 4, 2, 38, 19, 40),
  entry(3, AWAY_CLUB_ID, "RC Mechelen", 18, 11, 3, 4, 35, 22, 36),
  entry(4, 104, "Eppegem B", 18, 9, 5, 4, 30, 24, 32),
  entry(5, 105, "SK Kampenhout B", 18, 8, 6, 4, 28, 23, 30),
  entry(6, KCVV_CLUB_ID, "KCVV Elewijt", 18, 8, 4, 6, 27, 25, 28),
];

const relatedRowItems: RelatedRowItem[] = [
  {
    title: "KCVV kopt zich in extremis langs RC Mechelen.",
    href: "/nieuws/kcvv-mechelen-verslag",
    imageUrl: fixtureImage("article-hero-matchverslag", 0),
    badge: "NIEUWS",
  },
  {
    title: "KCVV Elewijt A",
    href: "/ploegen/eerste-elftal-a",
    imageUrl: fixtureImage("team-group", 0),
    badge: "PLOEG",
  },
  {
    title: "RC Mechelen",
    href: "/tegenstander/103",
    imageUrl: OPPONENT_LOGO,
    badge: "TEGENSTANDER",
  },
];

// Every section renders in this story, so the page's own plan (`page.tsx`
// reads the same helper) hands out the section spacing.
const spacing = Object.fromEntries(
  planMatchBody({
    hasLineup: true,
    hasEvents: true,
    hasStandings: true,
    hasRelated: true,
  }).sections.map(({ key, spacing }) => [key, spacing]),
);

/**
 * Page-level composition of the finished-match detail route. Mirrors the
 * section ordering, the `<StripedSeam>` cadence and the section spacing of
 * `page.tsx`.
 */
const MatchDetailAssembly = () => {
  return (
    <>
      <PageContainer className="pb-12 lg:pb-16">
        <MatchHero
          match={{
            kind: "match",
            homeTeam: {
              id: KCVV_CLUB_ID,
              name: HOME_NAME,
              logo: KCVV_LOGO,
              score: 3,
            },
            awayTeam: {
              id: 103,
              name: AWAY_NAME,
              logo: OPPONENT_LOGO,
              score: 1,
            },
            date: finishedDate,
            time: "14:30",
            venue: "Sportpark Elewijt",
            status: "finished",
            competition: "3e provinciale A",
            kcvvTeamLabel: "KCVV-A",
          }}
        />
        <MatchPracticalAnalytics
          matchId={12345}
          status="finished"
          className="mt-6"
        >
          <EditorialLink href="/club/contact" data-match-practical>
            Parking · inkom · kantine
          </EditorialLink>
        </MatchPracticalAnalytics>
      </PageContainer>

      <StripedSeam colorPair="ink-cream" height="md" />

      <MatchLineupSection
        className={spacing.lineup}
        homeTeamName={HOME_NAME}
        awayTeamName={AWAY_NAME}
        homeLineup={homeLineup}
        awayLineup={awayLineup}
      />

      <StripedSeam colorPair="ink-cream" height="md" />

      <MatchEventsSection
        className={spacing.events}
        homeTeamName={HOME_NAME}
        awayTeamName={AWAY_NAME}
        homeTeamLogo={KCVV_LOGO}
        awayTeamLogo={OPPONENT_LOGO}
        events={events}
      />

      <StripedSeam colorPair="ink-cream" height="md" />

      <MatchStandingsSection
        className={spacing.standings}
        entries={standings}
        homeClubId={KCVV_CLUB_ID}
        awayClubId={AWAY_CLUB_ID}
        highlightClubId={KCVV_CLUB_ID}
      />

      <StripedSeam colorPair="ink-cream" height="md" />

      <RelatedRow items={relatedRowItems} />
    </>
  );
};

const meta = {
  title: "Pages/Matches/MatchDetail",
  component: MatchDetailAssembly,
  tags: ["autodocs"],
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "Phase 6.B `/wedstrijd/[matchId]` composition (finished league match). See the per-section stories under `Features/Matches/*` for VR-tested visuals; this story exists as a design reference only and is not VR-tested.",
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="bg-cream min-h-screen">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MatchDetailAssembly>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Finished league match — every body section renders (lineup, events,
 * standings, recap card), the maximal composition.
 */
export const FinishedLeagueMatch: Story = {};
