import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { LOOKS } from "./looks";
import { H, W, type LookId, type LookProps } from "./look-parts";
import {
  buildArticleContent,
  buildEventContent,
  buildMatchContent,
  fieldsOf,
} from "./share-content";
import type { ShareItem } from "./share-content";
import { ShareSponsorContext } from "../shared/ShareSponsor";
import { STORY_MATCHBAL } from "../shared/share-sponsor.fixtures";

// Fits the whole 1080-wide canvas inside the narrowest VR viewport (375 px),
// so a baseline shows the story, not its top-left corner.
const SCALE = 0.33;

/** A news or event story in one of the four new looks (#3540). */
const LookStory = ({ look, ...props }: LookProps & { look: LookId }) => {
  const Look = LOOKS.find((l) => l.id === look)!.Component;
  return (
    <div
      style={{
        width: W * SCALE,
        height: H[props.format] * SCALE,
        overflow: "hidden",
      }}
    >
      <div
        style={{ transform: `scale(${SCALE})`, transformOrigin: "top left" }}
      >
        <Look {...props} />
      </div>
    </div>
  );
};

// VR rule (#3535): a flat, same-origin colour block — never a photo or a
// fallback webp (photo decode flakes) and never a blur (GPU-dependent).
// Base64 so the `<img>` sink's `encodeURI` leaves it untouched.
const FLAT = `data:image/svg+xml;base64,${btoa(
  "<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'><rect width='16' height='16' fill='#7a8f80'/></svg>",
)}`;

const INTERVIEW: ShareItem = {
  kind: "article",
  slug: "interview",
  type: "interview",
  title: "Jan Peeters over zijn eerste seizoen",
  spans: [
    { text: "Jan Peeters over zijn ", accent: false },
    { text: "eerste seizoen", accent: true },
  ],
  date: "vrijdag 17 oktober",
  time: "",
  location: "",
  day: "17",
  month: "okt",
  cover: null,
};

const QUIZ: ShareItem = {
  kind: "event",
  slug: "quiz",
  type: "Supportersactiviteit",
  title: "Grote supportersquiz",
  spans: [],
  date: "zaterdag 25 oktober",
  time: "20:00",
  location: "Kantine Driesstraat",
  day: "25",
  month: "okt",
  cover: null,
};

const FLAT_PHOTO = {
  src: FLAT,
  source: "own" as const,
  focal: { x: 0.5, y: 0.5 },
};

const flat = (item: ShareItem) => {
  const build =
    item.kind === "article" ? buildArticleContent : buildEventContent;
  return { ...build(item, fieldsOf(item)), photo: FLAT_PHOTO };
};

/** A match moment, kickoff or full-time, on a flat photo. */
const flatMatch = (template: "kickoff" | "full-time") => ({
  ...buildMatchContent({
    template,
    matchName: "KCVV Elewijt — FC Opponent",
    score: "2 - 1",
    minute: "67",
    mood: "win",
    competition: "3de Provinciale B",
    dateTime: "Zaterdag · 20:00",
    squad: "A",
  }),
  photo: FLAT_PHOTO,
});

const meta = {
  title: "Features/Share/Looks",
  component: LookStory,
  parameters: { layout: "fullscreen" },
  tags: ["autodocs"],
  args: {
    look: "kaart",
    content: flat(INTERVIEW),
    format: "story",
    theme: "licht",
    wash: "normaal",
    coverMode: "foto",
    blocks: {},
    fallbackIndex: 0,
  },
} satisfies Meta<typeof LookStory>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── The VR baselines (#3535 Testing Decisions, #3923) ──────────────────────
export const KaartStoryLicht: Story = { tags: ["vr"] };
export const PlakboekStoryLicht: Story = {
  tags: ["vr"],
  args: { look: "plakboek" },
};
export const AfficheStoryLicht: Story = {
  tags: ["vr"],
  args: { look: "affiche", content: flat(QUIZ) },
};
export const AfficheStoryDonker: Story = {
  tags: ["vr"],
  args: { look: "affiche", content: flat(QUIZ), theme: "donker" },
};
export const AfficheSquare: Story = {
  tags: ["vr"],
  args: { look: "affiche", format: "square" },
};
export const TicketStoryLicht: Story = {
  tags: ["vr"],
  args: { look: "ticket", content: flat(QUIZ) },
};
// The body's detail and hero row (#3924): the tightest case, a square.
export const TicketSquareKickoff: Story = {
  tags: ["vr"],
  args: { look: "ticket", format: "square", content: flatMatch("kickoff") },
};
export const TicketSquareResultDonker: Story = {
  tags: ["vr"],
  args: {
    look: "ticket",
    format: "square",
    theme: "donker",
    content: flatMatch("full-time"),
  },
};

// The Matchbal plate in each look's own footer (#3925): story says
// "Matchbal" before the logo, square shows the logo only.
const withMatchbal = (logo = true): Story["decorators"] => [
  (Story) => (
    <ShareSponsorContext.Provider
      value={logo ? STORY_MATCHBAL : { ...STORY_MATCHBAL, logoUrl: null }}
    >
      <Story />
    </ShareSponsorContext.Provider>
  ),
];
export const KaartMatchbal: Story = {
  tags: ["vr"],
  decorators: withMatchbal(),
  args: { content: flatMatch("kickoff") },
};
export const KaartMatchbalSquareDonker: Story = {
  tags: ["vr"],
  decorators: withMatchbal(),
  args: { content: flatMatch("full-time"), format: "square", theme: "donker" },
};
export const PlakboekMatchbal: Story = {
  tags: ["vr"],
  decorators: withMatchbal(),
  args: { look: "plakboek", content: flatMatch("kickoff") },
};
export const PlakboekMatchbalSquare: Story = {
  tags: ["vr"],
  decorators: withMatchbal(),
  args: { look: "plakboek", format: "square", content: flatMatch("full-time") },
};
export const AfficheMatchbal: Story = {
  tags: ["vr"],
  decorators: withMatchbal(),
  args: { look: "affiche", content: flatMatch("full-time"), theme: "donker" },
};
export const AfficheMatchbalSquare: Story = {
  tags: ["vr"],
  decorators: withMatchbal(),
  args: { look: "affiche", format: "square", content: flatMatch("kickoff") },
};
export const TicketMatchbal: Story = {
  tags: ["vr"],
  decorators: withMatchbal(),
  args: { look: "ticket", content: flatMatch("full-time") },
};
export const TicketMatchbalSquare: Story = {
  tags: ["vr"],
  decorators: withMatchbal(),
  args: { look: "ticket", format: "square", content: flatMatch("kickoff") },
};
// A Sponsor without a logo: its name in the plate.
export const KaartMatchbalNoLogo: Story = {
  tags: ["vr"],
  decorators: withMatchbal(false),
  args: { content: flatMatch("kickoff") },
};

// A match moment with a squad badge: the square card stacks the crest and its
// badge above the CTA (#3923). Flat photo, per the VR rule above.
const SQUARE_MATCH = {
  ...buildMatchContent({
    template: "full-time",
    matchName: "KCVV Elewijt — FC Opponent",
    score: "2 - 1",
    minute: "90",
    mood: "win",
    competition: "3de Provinciale B",
    squad: "A",
  }),
  photo: FLAT_PHOTO,
};
// The kickoff row: crest and time block side by side. One crest, no logos.
const SQUARE_KICKOFF = {
  ...buildMatchContent({
    template: "kickoff",
    matchName: "KCVV Elewijt B — Sporting Hasselt-Kermt",
    score: "",
    minute: "",
    mood: "win",
    competition: "3de Provinciale B",
    dateTime: "Zaterdag · 20:00",
    squad: "B",
  }),
  photo: FLAT_PHOTO,
};
export const PlakboekSquareKickoffLicht: Story = {
  tags: ["vr"],
  args: { look: "plakboek", format: "square", content: SQUARE_KICKOFF },
};
export const PlakboekSquareLicht: Story = {
  tags: ["vr"],
  args: { look: "plakboek", format: "square", content: SQUARE_MATCH },
};
export const PlakboekSquareDonker: Story = {
  tags: ["vr"],
  args: {
    look: "plakboek",
    format: "square",
    content: SQUARE_MATCH,
    theme: "donker",
  },
};

// ── Not screenshotted: for tuning by eye ───────────────────────────────────
/** Whole flyer taped over its own blur — CSS blur is GPU-dependent, so no VR. */
export const AfficheWazig: Story = {
  args: {
    look: "plakboek",
    coverMode: "affiche_wazig",
    content: buildArticleContent(
      {
        ...INTERVIEW,
        cover: {
          url: "/images/event-fallback.jpg",
          hotspot: { x: 0.5, y: 0.5 },
        },
      },
      fieldsOf(INTERVIEW),
    ),
  },
};
export const KaartDonker: Story = { args: { theme: "donker" } };
export const PlakboekSquare: Story = {
  args: { look: "plakboek", format: "square" },
};
export const TicketDonker: Story = {
  args: { look: "ticket", content: flat(QUIZ), theme: "donker" },
};
