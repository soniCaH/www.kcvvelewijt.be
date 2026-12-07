import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within, userEvent } from "storybook/test";
import { CalendarWidget } from "./CalendarWidget";
import type {
  CalendarMatch,
  CalendarTeamInfo,
} from "@/app/(main)/kalender/utils";
import { buildCalendarFeed } from "@/app/(main)/kalender/utils";
import type { EventListItemVM } from "@/lib/repositories/event.repository";
import CalendarLoading from "@/app/(main)/kalender/loading";
import { fixtureImage } from "@test-fixtures/images";
import { blurActive } from "@test-storybook/blurActive";
import { expectTapTarget } from "@test-storybook/tapTarget";
import { reservationMatch } from "../calendar-mocks";

const kcvv = {
  id: 1,
  name: "KCVV Elewijt A",
  logo: fixtureImage("sponsor-logo", 0),
};
const opponent = {
  id: 2,
  name: "Racing Mechelen",
  logo: fixtureImage("sponsor-logo", 1),
};

const matches: CalendarMatch[] = [
  {
    id: 1,
    date: "2026-03-15T15:00:00",
    time: "15:00",
    homeTeam: kcvv,
    awayTeam: opponent,
    scoreDisplay: { type: "vs" },
    status: "scheduled",
    competition: "Nationale 1",
    team: "A-ploeg",
    kind: "match" as const,
  },
  {
    id: 2,
    date: "2026-03-22T14:30:00",
    time: "14:30",
    homeTeam: opponent,
    awayTeam: kcvv,
    scoreDisplay: { type: "vs" },
    status: "scheduled",
    competition: "Nationale 1",
    team: "A-ploeg",
    kind: "match" as const,
  },
  {
    id: 3,
    date: "2026-03-15T10:00:00",
    time: "10:00",
    homeTeam: kcvv,
    awayTeam: { id: 3, name: "KFC Diest" },
    scoreDisplay: { type: "vs" },
    status: "scheduled",
    competition: "Jeugd",
    team: "U15 A",
    kind: "match" as const,
  },
];

const events: EventListItemVM[] = [
  {
    id: "e1",
    title: "Paastoernooi",
    href: "/evenementen/paastoernooi",
    dateStart: "2026-03-20T10:00:00",
    dateEnd: null,
    eventType: "Clubevent",
    location: "Sportpark Driesput, Elewijt",
    source: "event",
  },
];

const teams: CalendarTeamInfo[] = [
  { id: "t1", name: "A-ploeg", psdId: 101, label: "A-ploeg" },
  { id: "t2", name: "U15 A", psdId: 103, label: "U15 A" },
];

const feed = buildCalendarFeed(matches, events);
// A youth tournament placeholder (#2606) — both sides are KCVV. Own feed,
// kept out of the default `matches` fixture so it doesn't perturb the other
// views' existing baselines.
const feedWithReservation = buildCalendarFeed(
  [...matches, reservationMatch()],
  events,
);
// A finished match with a score, alongside the `vs` fixtures above (#2884) —
// `matches` only exercises `scoreDisplay: { type: "vs" }`, so no
// `CalendarWidget` story previously entered the `{ type: "score" }` branch
// `CalendarWeek`'s week-grid card renders it in (see `WeekMatchCard` in
// `CalendarWeek.tsx`). Mirrors the fixture shape `CalendarWeek.stories.tsx`'s
// `WithPlayedMatch` already uses, `homeScore`/`awayScore` included —
// `transformMatchToCalendar` always writes both alongside `scoreDisplay`
// (`kalender/utils.ts`), so a fixture that omits them locks a state
// production can't produce and (below the `?view=week` → agenda coercion
// on phones) silently stops guarding `CalendarAgenda`'s scoreline, which
// gates on both being numbers. Own feed, dated inside the same navigated
// week as the `vs` fixtures above, so one frame shows both states side by
// side without perturbing the other views' existing baselines.
const feedWithPlayedMatch = buildCalendarFeed(
  [
    ...matches,
    {
      id: 4,
      date: "2026-03-13T20:00:00",
      time: "20:00",
      homeTeam: kcvv,
      awayTeam: { id: 4, name: "SK Londerzeel" },
      scoreDisplay: { type: "score", home: 3, away: 1 },
      homeScore: 3,
      awayScore: 1,
      isHome: true,
      status: "finished",
      competition: "Beker van Vlaanderen",
      team: "A-ploeg",
      kind: "match" as const,
    },
  ],
  events,
);

/**
 * Seeds the REAL browser query string for a story. `CalendarWidget` reads
 * `?view=` / `?type=` from `window.location` on mount (#3382, history-backed so
 * a chip tap makes no server round-trip), which Storybook's `nextjs.navigation`
 * mock — a Next-router shim — has no effect on. Only `search` is rewritten: the
 * iframe's own pathname belongs to Storybook's URL store. The returned cleanup
 * restores the URL on teardown (after the screenshot): Storybook does not
 * hard-navigate between stories, so a leaked `?view=` would seed the next
 * story's mount.
 */
const seedUrl = (search: string): StoryObj["beforeEach"] => {
  return () => {
    const { pathname, hash, search: original } = window.location;
    window.history.replaceState(
      window.history.state,
      "",
      `${pathname}${search}${hash}`,
    );
    return () =>
      window.history.replaceState(
        window.history.state,
        "",
        `${pathname}${original}${hash}`,
      );
  };
};

const meta = {
  title: "Features/Calendar/CalendarWidget",
  component: CalendarWidget,
  parameters: {
    layout: "padded",
  },
  tags: ["autodocs", "vr"],
  args: {
    feed,
    teams,
    // Seed the opening window to the fixtures' month so VR baselines render
    // content regardless of the runner's pinned clock (see the `today` prop).
    today: "2026-03-15",
  },
} satisfies Meta<typeof CalendarWidget>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── Stories ────────────────────────────────────────────────────────────────

export const MonthView: Story = {
  beforeEach: seedUrl("?view=month"),
};

export const WeekView: Story = {
  beforeEach: seedUrl("?view=week"),
};

export const AgendaView: Story = {
  beforeEach: seedUrl("?view=agenda"),
};

/**
 * A finished match's score alongside the week's scheduled `vs` fixtures
 * (#2884) — the three-story baseline set above only ever set
 * `scoreDisplay: { type: "vs" }`, so `CalendarWeek`'s composed week-grid card
 * (the `{ type: "score" }` branch, now mono per #2579's subject/tag rule —
 * previously #2610's `lining-nums` fix) had no `CalendarWidget` baseline
 * exercising it. Own `feedWithPlayedMatch`, not the shared `feed`, so this
 * is the only story whose baseline carries the score row.
 */
export const WeekViewWithPlayedMatch: Story = {
  args: { feed: feedWithPlayedMatch },
  beforeEach: seedUrl("?view=week"),
};

/** By-type filter applied — only `Wedstrijden` (matches) survive the filter. */
export const FilteredToWedstrijden: Story = {
  beforeEach: seedUrl("?view=month&type=Wedstrijden"),
};

/** Filtered-to-zero — a category with no upcoming items shows the reset state. */
export const FilteredToZero: Story = {
  beforeEach: seedUrl("?view=month&type=Supportersactiviteit"),
};

export const SubscribePanelOpen: Story = {
  beforeEach: seedUrl("?view=month"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Abonneer/i }));
    blurActive(canvasElement);
  },
};

/**
 * `/kalender?abonneer=<psdId>` — the link from a Team page's ticket (#3788):
 * the panel starts open with only that Team selected.
 */
export const SubscribePanelFromTeamLink: Story = {
  args: { initialAbonneer: "103" },
  beforeEach: seedUrl("?view=month&abonneer=103"),
};

/**
 * A pitch-reservation placeholder (#2606) on the agenda view — the row a
 * parent scrolling `/kalender` in list mode actually reads. No opponent, no
 * link, the club crest and the competition subject instead (#2688). Own
 * `feedWithReservation`, not the shared `feed`, so this is the only story
 * whose baseline carries the new row.
 */
export const AgendaViewWithReservation: Story = {
  args: { feed: feedWithReservation },
  beforeEach: seedUrl("?view=agenda"),
};

export const RouteSkeleton: Story = {
  render: () => <CalendarLoading />,
  parameters: { layout: "fullscreen" },
};

/**
 * The Tap Target Rule (DESIGN.md): the period arrows are a visible 44px box at every width, not only a hit
 * area, and neither lands on another control. Geometry, so a `play` against this fixture, never an E2E spec
 * against `/kalender` (#4008). `!vr`: assertion-only.
 */
const expectPeriodArrowsAreTapTargets: Story["play"] = async ({
  canvasElement,
}) => {
  const canvas = within(canvasElement);
  const prev = await canvas.findByRole("button", {
    name: /^Vorige (maand|week)$/,
  });
  const next = await canvas.findByRole("button", {
    name: /^Volgende (maand|week)$/,
  });
  expect(getComputedStyle(prev).height).toBe("44px");
  expectTapTarget(prev);
  expectTapTarget(next);
};

export const PeriodArrowsTapTargetsMobile: Story = {
  ...MonthView,
  tags: ["!vr"],
  globals: { viewport: { value: "kcvvMobile" } },
  play: expectPeriodArrowsAreTapTargets,
};

export const PeriodArrowsTapTargetsDesktop: Story = {
  ...MonthView,
  tags: ["!vr"],
  globals: { viewport: { value: "kcvvDesktop" } },
  play: expectPeriodArrowsAreTapTargets,
};
