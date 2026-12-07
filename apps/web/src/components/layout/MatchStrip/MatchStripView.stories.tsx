import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import { expectTapTarget } from "@test-storybook/tapTarget";
import { MatchStripView } from "./MatchStripView";
import { stripDates } from "./strip-dates";
import type { MatchStripData } from "@/lib/server/match-data";
import type {
  ScheduleMatch,
  ScheduleReducedMatch,
  ScheduleReservation,
} from "@/lib/utils/match-schedule.types";
import { KCVV_CLUB_ID } from "@/lib/constants";

const meta = {
  title: "Features/Matches/MatchStrip",
  component: MatchStripView,
  tags: ["autodocs", "vr"],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof MatchStripView>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * The view prints no date it did not receive (#3480): `<MatchStrip>` formats
 * them on the server, so every story hands over the same labels through the
 * same function. Keeps each story's baseline identical to what the deployed
 * strip renders.
 */
const withDates = (data: MatchStripData) => ({
  data,
  dates: { result: stripDates(data.result), fixture: stripDates(data.fixture) },
});

const KCVV = { id: KCVV_CLUB_ID, name: "KCVV Elewijt" };
const OPPONENT = {
  id: 9999,
  name: "RC Mechelen",
  logo: "/images/logos/kcvv-logo.png",
};

const homeWin: ScheduleMatch = {
  kind: "match",
  id: 12345,
  date: new Date("2026-08-03T15:00:00Z"),
  status: "finished",
  competition: "Tweede Provinciale A",
  homeTeam: KCVV,
  awayTeam: OPPONENT,
  homeScore: 3,
  awayScore: 1,
  isHome: true,
};

const awayFixture: ScheduleMatch = {
  kind: "match",
  id: 12346,
  date: new Date("2026-08-08T18:00:00Z"),
  time: "18:00",
  status: "scheduled",
  competition: "Beker van Vlaanderen",
  homeTeam: { id: 8888, name: "Boutersem United" },
  awayTeam: KCVV,
  isHome: false,
};

export const ResultAndFixture: Story = {
  args: withDates({ result: homeWin, fixture: awayFixture }),
};

/**
 * #2616 — the dark jersey ground. The next fixture is today's, so the
 * fixture row/slide relabels to "Vandaag" with its kickoff and the whole
 * strip — including the still-listed last result — takes the dark ground,
 * per the checkpoint against `matchstrip-locked.md` (see the PR body): CTA
 * `inverted`, arrows/dividers/slide label to cream alphas, team names and
 * score to cream, the meta line to `warm`.
 *
 * No venue: `ScheduleMatch` carries no such field at all (#2398) — a
 * deliberate type-level omission, unaffected by the BFF sourcing `venue` for
 * other consumers since #2491 — so the strip never claims a ground.
 */
const todaysFixture: ScheduleMatch = {
  kind: "match",
  id: 12349,
  date: new Date("2026-08-15T15:00:00Z"),
  time: "15:00",
  status: "scheduled",
  competition: "Tweede Provinciale A",
  homeTeam: KCVV,
  awayTeam: { id: 7654, name: "KFC Hofstade" },
  isHome: true,
};

export const MatchDay: Story = {
  args: {
    ...withDates({ result: homeWin, fixture: todaysFixture }),
    matchDay: true,
  },
};

/** Outside the 72h window, or at the start of a season — fixture only. */
export const FixtureOnly: Story = {
  args: withDates({ result: null, fixture: awayFixture }),
};

/** End of season, or a mid-week result with nothing scheduled yet. */
export const ResultOnly: Story = {
  args: withDates({ result: homeWin, fixture: null }),
};

/**
 * A draw carries its own ink-muted outcome sweep (#2512/#2656) — no longer
 * unmarked — and the mobile ledger's stub reads "Gelijk" instead of "Uitslag".
 */
export const Draw: Story = {
  args: withDates({
    result: { ...homeWin, homeScore: 2, awayScore: 2 },
    fixture: awayFixture,
  }),
};

/** Away loss: scoreboard order puts the opponent's goals first. */
export const AwayLoss: Story = {
  args: withDates({
    result: {
      ...homeWin,
      homeTeam: { id: 8888, name: "KVC Sint-Pieters-Leeuw United" },
      awayTeam: KCVV,
      homeScore: 2,
      awayScore: 0,
      isHome: false,
    },
    fixture: awayFixture,
  }),
};

/**
 * Kicked off, score not yet published (#2390). `pickLastResult` — shared with
 * the homepage block — now routes such a match to the result side, so the strip
 * shows a result whose scoreline does not exist yet. The score slot shows `–`
 * (#2587), not the kickoff time; the stub caption stays "Uitslag" (its `w-14`
 * is sized to "Volgende") and the accessible name says "Uitslag volgt". The
 * desktop slider defaults to this slide, which is why the slot must not be
 * empty for the hours after every kickoff.
 */
export const AwaitingResult: Story = {
  args: withDates({
    result: {
      ...homeWin,
      id: 12347,
      date: new Date("2026-08-06T17:30:00Z"),
      time: "19:30",
      status: "scheduled",
      homeScore: undefined,
      awayScore: undefined,
      awayTeam: { id: 7777, name: "FC Zemst Sportief" },
    },
    fixture: awayFixture,
  }),
};

/**
 * A pitch-reservation placeholder (#2606) as the next fixture — no opponent,
 * no score slot, no `Wedstrijddetails` CTA. Mirrors `<TeamAgendaRow>`'s
 * reduced treatment rather than inventing a second vocabulary (#2688).
 */
const reservation: ScheduleReservation = {
  kind: "reservation",
  id: 12348,
  date: new Date("2026-05-09T09:30:00Z"),
  time: "09:30",
  team: KCVV,
  status: "scheduled",
  competition: "Tornooi",
};

export const ReservationFixture: Story = {
  args: withDates({ result: homeWin, fixture: reservation }),
};

/**
 * A tournament fixture with no result yet (#2696/#2802) as the next fixture
 * — the gap this ticket closes: `<MatchStripView>` never called
 * `isReducedMatchRow`, so this rendered the ordinary linked two-crest
 * scoreboard against a club PSD hasn't confirmed as a genuine opponent.
 * Same reduced treatment as `ReservationFixture` above, but the crest and
 * subject name the other club, not KCVV's own.
 */
const tournamentFixture: ScheduleReducedMatch = {
  kind: "reduced",
  id: 12349,
  date: new Date("2026-08-30T09:30:00Z"),
  time: "09:30",
  team: { id: 1391, name: "FC Zemst Sportief" },
  status: "scheduled",
  competition: "Tornooi",
  competitionType: "tournament",
};

export const TournamentFixture: Story = {
  args: withDates({ result: homeWin, fixture: tournamentFixture }),
};

/** No opponent logo, no kickoff time, no competition — the fallback path. */
export const WithoutOptionalFields: Story = {
  args: withDates({
    result: null,
    fixture: {
      ...awayFixture,
      time: undefined,
      competition: undefined,
      homeTeam: { id: 8888, name: "VK De Volharding" },
    },
  }),
};

/**
 * The Tap Target Rule (DESIGN.md): the result and fixture toggles answer to a 44 x 44 hit area that never
 * lands on another control. The strip renders its toggles from `lg` up only, so there is one width: desktop.
 * Geometry, so a `play` against this fixture, which always holds a result and a fixture, never an E2E spec
 * against `/` (#4008). `!vr`: assertion-only.
 */
export const ToggleTapTargetsDesktop: Story = {
  ...ResultAndFixture,
  tags: ["!vr"],
  globals: { viewport: { value: "kcvvDesktop" } },
  play: async ({ canvasElement }) => {
    const toggles = await within(canvasElement).findAllByRole("button", {
      name: /^Toon de (laatste uitslag|volgende wedstrijd)$/,
    });
    expect(toggles).toHaveLength(2);
    toggles.forEach((toggle) => expectTapTarget(toggle));
  },
};
