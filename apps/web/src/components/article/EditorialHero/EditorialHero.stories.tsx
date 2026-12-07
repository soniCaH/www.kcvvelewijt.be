import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useEffect, type ComponentType, type ReactNode } from "react";
import { expect, within } from "storybook/test";
import { settle } from "@test-storybook/settle";
import { EditorialHero, type EditorialHeroProps } from "./EditorialHero";
import { fixtureImage } from "@test-fixtures/images";

const meta = {
  title: "Features/Articles/EditorialHero",
  component: EditorialHero,
  tags: ["autodocs", "vr"],
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "Per-articleType editorial hero (R1.5, #1749). Four variants share a 50/50 shell + landscape cover but render variant-specific kicker, below-H1 (interview credit chips, transfer meta line), and below-hero (event compressed strip — homepage placement only) artefacts. `placement` controls whether the hero wraps in a `<Link>` (homepage) or renders bare (detail). On the event detail page the compressed strip is replaced by the contained `<EventDetailBlock>` panel (#2237).",
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="bg-cream-soft px-12 py-8">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof EditorialHero>;

export default meta;
// Each story's `args` carries a literal `variant` discriminator. To
// keep TypeScript happy through the discriminated union we narrow
// each story's type to its specific variant — `StoryObj<typeof meta>`
// collapses `Partial<EditorialHeroProps>` to `never`, and a
// generic `StoryObj<EditorialHeroProps>` breaks on cross-branch spreads.
type StoryFor<V extends EditorialHeroProps["variant"]> = StoryObj<
  Extract<EditorialHeroProps, { variant: V }>
>;
type AnnouncementStory = StoryFor<"announcement">;
type InterviewStory = StoryFor<"interview">;
type EventStory = StoryFor<"event">;
type TransferStory = StoryFor<"transfer">;
// matchPreview / matchRecap share a single props member whose `variant` is a
// 2-literal union, so `Extract<..., { variant: "matchPreview" }>` collapses to
// never. Extract on the full union recovers the member; each story sets its
// own literal variant.
type MatchStory = StoryObj<
  Extract<EditorialHeroProps, { variant: "matchPreview" | "matchRecap" }>
>;

const COVER_GENERIC = {
  url: fixtureImage("article-hero-generic", 0),
  alt: "Spelers vieren een doelpunt",
};
const COVER_INTERVIEW = {
  url: fixtureImage("article-hero-interview", 0),
  alt: "Jens De Smet in gesprek na de wedstrijd",
};
const COVER_TRANSFER = {
  url: fixtureImage("article-hero-transfer", 0),
  alt: "Bocar Sarr in trainingstenue",
};
const COVER_EVENT = {
  url: fixtureImage("article-hero-evenement", 0),
  alt: "Sfeerbeeld jeugdtoernooi",
};

const PLAYER_PORTRAIT = fixtureImage("player-portrait", 0);

// ─── Announcement ──────────────────────────────────────────────────────────

export const AnnouncementDetail: AnnouncementStory = {
  args: {
    variant: "announcement",
    title: "Kampioen! 58 punten en titel in eerste provinciale.",
    lead: "Met een laatste-speeldagzege wordt de A-ploeg kampioen van de reeks. Zaterdag wordt gevierd op het sportpark.",
    author: "Redactie",
    category: "Clubnieuws",
    date: "3 mei 2026",
    coverImage: COVER_GENERIC,
  },
};

export const AnnouncementHomepage: AnnouncementStory = {
  args: {
    variant: "announcement",
    placement: "homepage",
    slug: "kampioen-58-punten",
    title: "Kampioen! 58 punten en titel in eerste provinciale.",
    lead: "Met een laatste-speeldagzege wordt de A-ploeg kampioen van de reeks. Zaterdag wordt gevierd op het sportpark.",
    author: "Redactie",
    category: "Clubnieuws",
    date: "3 mei 2026",
    coverImage: COVER_GENERIC,
  },
};

// Homepage hero hover treatment — the canonical paper press-down, same as
// every other interactive paper surface (e.g. /jeugd's cards). Hover/focus
// the story: the whole hero translates +1/+1 (motion-safe-gated) while the
// cover figure collapses its offset shadow, and "★ Lees verder →" reveals
// at the bottom-right.
export const AnnouncementHomepagePressDown: AnnouncementStory = {
  args: {
    variant: "announcement",
    placement: "homepage",
    slug: "kampioen-58-punten",
    title: "Kampioen! 58 punten en titel in eerste provinciale.",
    lead: "Met een laatste-speeldagzege wordt de A-ploeg kampioen van de reeks. Zaterdag wordt gevierd op het sportpark.",
    author: "Redactie",
    category: "Clubnieuws",
    date: "3 mei 2026",
    coverImage: COVER_GENERIC,
  },
  parameters: {
    docs: {
      description: {
        story:
          'Static homepage hero hover. The whole `<Link>` presses down with the canonical `PRESS_DOWN_CLASSES` (translate +1/+1, motion-safe-gated) while the cover `<TapedFigure>` collapses its offset shadow on group-hover — matching every other interactive paper surface. "★ Lees verder →" reveals at the bottom-right.',
      },
    },
  },
};

/**
 * The production page's two clips (`root-document.tsx`: `overflow-x-clip` on `<html>` and `<body>`, held
 * by `test/design/design-rules.test.ts`), which the Storybook preview shell does not carry, and a hero that
 * is flush with the viewport like the homepage's: the story shell's `px-12` gutter would absorb the shift.
 */
const FullBleedUnderProductionClips = ({
  children,
}: {
  children: ReactNode;
}) => {
  useEffect(() => {
    const clipped = [document.documentElement, document.body];
    clipped.forEach((el) => el.classList.add("overflow-x-clip"));
    return () =>
      clipped.forEach((el) => el.classList.remove("overflow-x-clip"));
  }, []);
  return <div className="-mx-12 -my-8">{children}</div>;
};

/**
 * Hovering the hero never opens a horizontal scrollbar (#2912, re-homed from the E2E layer by #4008). The
 * homepage hero is a full-bleed `<Link>` that presses down (translate +4px right and down) on hover, and a
 * translated box still counts toward `scrollWidth`, so without the clips the page grows sideways on every
 * hover. `clip` can leave `scrollWidth` inflated with nothing reachable, so the check scrolls for real: a
 * sideways scroll must stay at 0. The hover needs a real pointer (CSS `:hover` ignores a synthetic event),
 * so it runs under `pnpm test:storybook` only, like the scroll-lock play of `SiteHeader`. `!vr`:
 * assertion-only. One story per width: a story's viewport cannot change mid-`play`, and the hero is as wide
 * as the viewport at every size, so any width reproduces the bug.
 */
const expectHoverOpensNoSidewaysScroll = async ({
  canvasElement,
}: {
  canvasElement: HTMLElement;
}) => {
  if (!(globalThis as { __vitest_browser__?: boolean }).__vitest_browser__)
    return;
  const { userEvent: pointer } = await import("vitest/browser");
  const link = within(canvasElement).getByTestId("homepage-hero-link");
  await settle();
  await pointer.hover(link);
  // Let the 300ms press-down settle.
  await new Promise((resolve) => setTimeout(resolve, 400));
  window.scrollTo({ left: 50, behavior: "instant" });
  expect(window.scrollX, "the page scrolls sideways").toBe(0);
};

const hoverStory = (
  viewport: "kcvvMobile" | "kcvvBreakout900" | "kcvvExplorerDesktop",
): AnnouncementStory => ({
  ...AnnouncementHomepagePressDown,
  tags: ["!vr"],
  globals: { viewport: { value: viewport } },
  decorators: [
    (Story: ComponentType) => (
      <FullBleedUnderProductionClips>
        <Story />
      </FullBleedUnderProductionClips>
    ),
  ],
  play: expectHoverOpensNoSidewaysScroll,
});

export const HoverOpensNoSidewaysScrollAt375: AnnouncementStory =
  hoverStory("kcvvMobile");
export const HoverOpensNoSidewaysScrollAt900: AnnouncementStory =
  hoverStory("kcvvBreakout900");
export const HoverOpensNoSidewaysScrollAt1440: AnnouncementStory = hoverStory(
  "kcvvExplorerDesktop",
);

export const AnnouncementNoCategory: AnnouncementStory = {
  args: {
    variant: "announcement",
    title: "Algemene mededeling van het bestuur.",
    lead: "Korte update over het komende seizoen.",
    author: "Bestuur",
    date: "1 mei 2026",
    coverImage: COVER_GENERIC,
  },
};

// ─── Interview ─────────────────────────────────────────────────────────────

const subjectJens = {
  kind: "player" as const,
  playerRef: {
    firstName: "Jens",
    lastName: "De Smet",
    jerseyNumber: 10,
    position: "Middenvelder",
    psdImageUrl: PLAYER_PORTRAIT,
  },
};
const subjectLars = {
  kind: "player" as const,
  playerRef: {
    firstName: "Lars",
    lastName: "Peeters",
    jerseyNumber: 7,
    position: "Aanvaller",
    psdImageUrl: PLAYER_PORTRAIT,
  },
};
const subjectThomas = {
  kind: "player" as const,
  playerRef: {
    firstName: "Thomas",
    lastName: "Vermeulen",
    jerseyNumber: 3,
    position: "Verdediger",
    psdImageUrl: PLAYER_PORTRAIT,
  },
};

export const InterviewSingleSubject: InterviewStory = {
  args: {
    variant: "interview",
    title: '"Met deze ploeg kunnen we ver geraken."',
    lead: "Aanvoerder Jens De Smet over de promotiekansen en het nieuwe trainingsritme.",
    author: "Tom Janssens",
    date: "5 mei 2026",
    coverImage: COVER_INTERVIEW,
    subjects: [subjectJens],
  },
};

export const InterviewTwoSubjects: InterviewStory = {
  args: {
    variant: "interview",
    title: '"Met deze ploeg kunnen we ver geraken."',
    lead: "Aanvoerder Jens De Smet over de promotiekansen en het nieuwe trainingsritme.",
    author: "Tom Janssens",
    date: "5 mei 2026",
    coverImage: COVER_INTERVIEW,
    subjects: [subjectJens, subjectLars],
  },
};

export const InterviewThreeSubjects: InterviewStory = {
  args: {
    variant: "interview",
    title: '"Met deze ploeg kunnen we ver geraken."',
    lead: "Aanvoerder Jens De Smet over de promotiekansen en het nieuwe trainingsritme.",
    author: "Tom Janssens",
    date: "5 mei 2026",
    coverImage: COVER_INTERVIEW,
    subjects: [subjectJens, subjectLars, subjectThomas],
  },
};

export const InterviewHomepage: InterviewStory = {
  args: {
    variant: "interview",
    placement: "homepage",
    slug: "kapitein-jens",
    title: '"Met deze ploeg kunnen we ver geraken."',
    lead: "Aanvoerder Jens De Smet over de promotiekansen en het nieuwe trainingsritme.",
    author: "Tom Janssens",
    date: "5 mei 2026",
    coverImage: COVER_INTERVIEW,
    subjects: [subjectJens],
  },
};

// ─── Event ─────────────────────────────────────────────────────────────────

export const EventDetail: EventStory = {
  args: {
    variant: "event",
    title: "Spelerstornooi U13 — zaterdag 15 juni",
    lead: "Acht ploegen, één toernooi. Inschrijven kan tot 1 juni.",
    author: "Jeugdwerking",
    date: "15 juni 2026",
    coverImage: COVER_EVENT,
    feature: {
      title: "Spelerstornooi U13",
      date: "2026-06-15",
      startTime: "09:00",
      endTime: "17:00",
      location: "Sportpark Elewijt",
      ageGroup: "U13",
    },
  },
};

const EVENT_HOMEPAGE_FEATURE = {
  title: "Spelerstornooi U13",
  date: "2026-06-15",
  startTime: "09:00",
  endTime: "17:00",
  location: "Sportpark Elewijt",
  ageGroup: "U13",
};

const EVENT_HOMEPAGE_ARGS = {
  variant: "event",
  placement: "homepage",
  slug: "spelerstornooi-u13",
  title: "Spelerstornooi U13 — zaterdag 15 juni",
  lead: "Acht ploegen, één toernooi. Inschrijven kan tot 1 juni.",
  author: "Jeugdwerking",
  date: "15 juni 2026",
  coverImage: COVER_EVENT,
  feature: EVENT_HOMEPAGE_FEATURE,
} satisfies EventStory["args"];

export const EventHomepage: EventStory = { args: EVENT_HOMEPAGE_ARGS };

// ── Event strip geometry (#3908) ────────────────────────────────────────────
// The homepage strip's layout facts, asserted in named viewports
// (`globals.viewport`, honoured by `pnpm test:storybook`); happy-dom has no
// layout. Everywhere: the strip text starts at the title's left edge, the
// rules reach past it, and no line starts with a dot. `!vr`: assertion-only;
// `EventHomepage`'s baselines already show the look.

const LONG_VENUE = "Sportcomplex Den Dries, Driesstraat 1, 1982 Elewijt";

const rect = (el: Element) => el.getBoundingClientRect();

const stripGeometry = async (canvasElement: HTMLElement, venue?: string) => {
  await document.fonts.ready;
  const strip = canvasElement.querySelector(
    '[data-testid="hero-compressed-event-strip"]',
  );
  const heading = canvasElement.querySelector("h1, h2");
  const spans = Array.from(strip?.querySelectorAll("span") ?? []);
  const arrow = spans.find((el) => el.textContent === "▸");
  const list = arrow?.nextElementSibling;
  const dateBlock = list?.lastElementChild;
  if (!strip || !heading || !arrow || !list || !dateBlock) {
    throw new Error("event strip or hero heading did not render");
  }
  const location = venue
    ? spans.find((el) => el.textContent === venue)
    : undefined;
  const visibleDots = spans.filter(
    (el) => el.textContent === "·" && rect(el).width > 0,
  );

  expect(Math.abs(rect(arrow).left - rect(heading).left)).toBeLessThanOrEqual(
    1,
  );
  expect(rect(strip).left).toBeLessThan(rect(arrow).left);
  // Every line of the list starts at its left edge; a dot there would open
  // a line.
  visibleDots.forEach((dot) => {
    expect(rect(dot).left).toBeGreaterThan(rect(list).left + 1);
  });
  // Venue and date on one line need the dot between them.
  if (
    location &&
    Math.abs(rect(dateBlock).top - rect(location).top) < rect(dateBlock).height
  ) {
    const between = dateBlock.firstElementChild;
    expect(between?.textContent).toBe("·");
    expect(between ? rect(between).width : 0).toBeGreaterThan(0);
  }
  return { location, dateBlock };
};

interface PlayContext {
  canvasElement: HTMLElement;
}

const playPhoneVenueOwnLine =
  (venue: string) =>
  async ({ canvasElement }: PlayContext) => {
    const { location, dateBlock } = await stripGeometry(canvasElement, venue);
    if (!location) throw new Error(`venue "${venue}" did not render`);
    expect(rect(dateBlock).top).toBeGreaterThanOrEqual(
      rect(location).bottom - 1,
    );
  };

export const EventStripPhone: EventStory = {
  args: EVENT_HOMEPAGE_ARGS,
  globals: { viewport: { value: "kcvvMobile" } },
  tags: ["!vr"],
  play: playPhoneVenueOwnLine(EVENT_HOMEPAGE_FEATURE.location),
};

// Short venue, date only: both would fit on one phone line, yet the venue
// still takes its own line, because the dot before the date is hidden there.
export const EventStripPhoneShortVenue: EventStory = {
  args: {
    ...EVENT_HOMEPAGE_ARGS,
    feature: {
      ...EVENT_HOMEPAGE_FEATURE,
      location: "Kantine",
      startTime: undefined,
      endTime: undefined,
    },
  },
  globals: { viewport: { value: "kcvvMobile" } },
  tags: ["!vr"],
  play: playPhoneVenueOwnLine("Kantine"),
};

export const EventStripPhoneLongVenue: EventStory = {
  args: {
    ...EVENT_HOMEPAGE_ARGS,
    feature: { ...EVENT_HOMEPAGE_FEATURE, location: LONG_VENUE },
  },
  globals: { viewport: { value: "kcvvMobile" } },
  tags: ["!vr"],
  play: playPhoneVenueOwnLine(LONG_VENUE),
};

export const EventStripPhoneNoVenue: EventStory = {
  args: {
    ...EVENT_HOMEPAGE_ARGS,
    feature: { ...EVENT_HOMEPAGE_FEATURE, location: undefined },
  },
  globals: { viewport: { value: "kcvvMobile" } },
  tags: ["!vr"],
  play: async ({ canvasElement }: PlayContext) => {
    await stripGeometry(canvasElement);
  },
};

// From `sm` up the row never wraps: a long venue breaks inside its own box
// and date · time stays on the first line beside it.
export const EventStripSmLongVenue: EventStory = {
  args: {
    ...EVENT_HOMEPAGE_ARGS,
    feature: { ...EVENT_HOMEPAGE_FEATURE, location: LONG_VENUE },
  },
  globals: { viewport: { value: "kcvvEventStripSm" } },
  tags: ["!vr"],
  play: async ({ canvasElement }: PlayContext) => {
    const { location, dateBlock } = await stripGeometry(
      canvasElement,
      LONG_VENUE,
    );
    if (!location) throw new Error("long venue did not render");
    expect(Math.abs(rect(dateBlock).top - rect(location).top)).toBeLessThan(
      rect(dateBlock).height,
    );
    expect(rect(location).height).toBeGreaterThan(rect(dateBlock).height * 1.5);
  },
};

export const EventCompetitionTag: EventStory = {
  args: {
    variant: "event",
    title: "Spelerstornooi U13 — zaterdag 15 juni",
    lead: "Acht ploegen, één toernooi. Inschrijven kan tot 1 juni.",
    author: "Jeugdwerking",
    date: "15 juni 2026",
    coverImage: COVER_EVENT,
    feature: {
      title: "Vriendschappelijk",
      date: "2026-06-15",
      startTime: "20:00",
      endTime: "22:00",
      location: "Sportpark Elewijt",
      competitionTag: "Vriendschappelijk",
    },
  },
};

// ─── Transfer ─────────────────────────────────────────────────────────────

export const TransferIncoming: TransferStory = {
  args: {
    variant: "transfer",
    title: "Aanvalsversterking voor volgend seizoen.",
    lead: "Bocar Sarr tekent voor twee seizoenen.",
    author: "Redactie",
    date: "30 april 2026",
    coverImage: COVER_TRANSFER,
    feature: {
      direction: "incoming",
      playerName: "Bocar Sarr",
      position: "Aanvaller",
      age: 24,
      otherClubName: "KV Mechelen B",
    },
  },
};

export const TransferOutgoing: TransferStory = {
  args: {
    variant: "transfer",
    title: "Tom De Bie verlaat KCVV richting Sporting Mechelen.",
    lead: "Bocar Sarr tekent voor twee seizoenen.",
    author: "Redactie",
    date: "30 april 2026",
    coverImage: COVER_TRANSFER,
    feature: {
      direction: "outgoing",
      playerName: "Tom De Bie",
      position: "Middenvelder",
      age: 22,
      otherClubName: "Sporting Mechelen",
    },
  },
};

export const TransferExtension: TransferStory = {
  args: {
    variant: "transfer",
    title: "Verlenging voor kapitein Frédéric Maes.",
    lead: "Bocar Sarr tekent voor twee seizoenen.",
    author: "Redactie",
    date: "30 april 2026",
    coverImage: COVER_TRANSFER,
    feature: {
      direction: "extension",
      playerName: "Frédéric Maes",
      position: "Verdediger",
      age: 28,
      until: "2028",
    },
  },
};

export const TransferHomepage: TransferStory = {
  args: {
    variant: "transfer",
    placement: "homepage",
    slug: "transfer-bocar-sarr",
    title: "Aanvalsversterking voor volgend seizoen.",
    lead: "Bocar Sarr tekent voor twee seizoenen.",
    author: "Redactie",
    date: "30 april 2026",
    coverImage: COVER_TRANSFER,
    feature: {
      direction: "incoming",
      playerName: "Bocar Sarr",
      position: "Aanvaller",
      age: 24,
      otherClubName: "KV Mechelen B",
    },
  },
};

// ─── Match preview / recap (5.d-mat H3 score-forward hero) ──────────────────

const MATCH_RECAP_DATA = {
  homeTeam: { name: "KCVV Elewijt" },
  awayTeam: { name: "Racing Mechelen" },
  kcvvSide: "home" as const,
  homeScore: 2,
  awayScore: 1,
  status: "finished" as const,
  competition: "3e Provinciale",
  matchDate: "Za 13 september",
};

const MATCH_PREVIEW_DATA = {
  homeTeam: { name: "KCVV Elewijt" },
  awayTeam: { name: "Racing Mechelen" },
  kcvvSide: "home" as const,
  kickoffTime: "15:00",
  status: "scheduled" as const,
  competition: "3e Provinciale",
  matchDate: "Za 13 september",
};

export const MatchRecapDetail: MatchStory = {
  args: {
    variant: "matchRecap",
    title: "KCVV pakt de drie punten in de slotfase.",
    lead: "Een koele strafschop besliste een taaie partij tegen Racing.",
    author: "Redactie",
    date: "13 september 2026",
    coverImage: COVER_GENERIC,
    match: MATCH_RECAP_DATA,
  },
};

export const MatchPreviewDetail: MatchStory = {
  args: {
    variant: "matchPreview",
    title: "Topper tegen Racing wacht.",
    lead: "Een driepunter tilt KCVV naar de subtop.",
    author: "Redactie",
    date: "10 september 2026",
    coverImage: COVER_GENERIC,
    match: MATCH_PREVIEW_DATA,
  },
};

// Graceful degradation: the linked match 404'd, so no `match` data reaches
// the hero. It falls back to the kicker-only editorial shell (no score bar).
export const MatchRecapNoMatch: MatchStory = {
  args: {
    variant: "matchRecap",
    title: "KCVV pakt de drie punten in de slotfase.",
    lead: "Een koele strafschop besliste een taaie partij tegen Racing.",
    author: "Redactie",
    date: "13 september 2026",
    coverImage: COVER_GENERIC,
    match: null,
  },
};

export const TransferMissingFields: TransferStory = {
  args: {
    variant: "transfer",
    title: "Naamloze transfer (graceful-omit demo).",
    lead: "Bocar Sarr tekent voor twee seizoenen.",
    author: "Redactie",
    date: "30 april 2026",
    coverImage: COVER_TRANSFER,
    feature: {
      direction: "incoming",
      playerName: "Onbekende speler",
      otherClubName: "KV Mechelen B",
    },
  },
};
