import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expectNoSidewaysScroll } from "@test-storybook/noSidewaysScroll";
import { DocumentGroup } from "./DocumentGroup";
import {
  blessures,
  ideale,
  integriteit,
  internReglement,
  opleidingsvisie,
  trots,
} from "./documents.fixtures";

const meta = {
  title: "Features/Articles/Blocks/DocumentGroup",
  component: DocumentGroup,
  tags: ["autodocs", "vr"],
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "The Page-body block of #3911: a titled group of document cards, wider than the prose column (the page container's width, as a `wide` article image). Two columns from `md`, one on the phone. A card that would stand alone in its row, or that carries extra content, spans both columns — a group never shows an empty half row.",
      },
    },
  },
  // The same shell and prose column `<ArticleBody>` gives a block, so the
  // breakout is judged against the real column.
  decorators: [
    (Story) => (
      <div className="bg-cream w-full px-4 pb-12 lg:px-0">
        <div
          className="mx-auto w-full"
          style={{ maxWidth: "var(--container-prose)" }}
        >
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof DocumentGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OneCard: Story = {
  name: "1 card (spans the width)",
  args: { value: { title: "Op de sportsite", documents: [ideale] } },
};

export const TwoCards: Story = {
  name: "2 cards (side by side)",
  args: {
    value: {
      title: "Voor jeugdspelers en ouders",
      documents: [internReglement, blessures],
    },
  },
};

export const ThreeCards: Story = {
  name: "3 cards (the last spans the width)",
  args: {
    value: {
      title: "Voor jeugdspelers en ouders",
      documents: [internReglement, blessures, opleidingsvisie],
    },
  },
};

export const CardWithExtra: Story = {
  name: "Card with extra content (spans the width)",
  args: {
    value: {
      title: "Samen veilig en respectvol",
      documents: [trots, integriteit, ideale],
    },
  },
};

// Classic-scrollbar proof for the breakout (#4028): see the same trio in
// `ArticleBody.stories.tsx`. `play` only, no pixels, so no `vr` capture.
const noSidewaysScroll = (viewport: string): Story => ({
  args: {
    value: {
      title: "Voor jeugdspelers en ouders",
      documents: [internReglement, blessures],
    },
  },
  tags: ["!vr"],
  globals: { viewport: { value: viewport } },
  play: expectNoSidewaysScroll,
});

export const NoSidewaysScroll768 = noSidewaysScroll("kcvvBreakout768");
export const NoSidewaysScroll900 = noSidewaysScroll("kcvvBreakout900");
export const NoSidewaysScroll1040 = noSidewaysScroll("kcvvBreakout1040");
