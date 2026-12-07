import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { TeamEnrolmentCta } from "./TeamEnrolmentCta";

const meta = {
  title: "Features/Teams/TeamEnrolmentCta",
  component: TeamEnrolmentCta,
  parameters: { layout: "fullscreen" },
  tags: ["autodocs", "vr"],
  // Mirror the on-page frame: the CTA mounts inside the team page's
  // `sectionClass` (max-w-5xl, px-4 py-10) on the cream page background, so the
  // jersey-deep card pops and the full-width lead reads at realistic width.
  decorators: [
    (Story) => (
      <div className="bg-cream">
        <div className="mx-auto max-w-5xl px-4 py-10">
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof TeamEnrolmentCta>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Youth team — the visible state. Jersey carries the age group ("U13"). */
export const Youth: Story = {
  args: {
    teamType: "youth",
    teamSlug: "kcvv-elewijt-u13",
    ageGroup: "U13",
  },
};

/**
 * Youth team whose age string yields no normalised age group (e.g. age =
 * "jeugd"). The jersey renders without a chest letter. VR disabled — the only
 * delta from `Youth` is the absent overlay; one visible baseline is enough.
 */
export const YouthNoChestLetter: Story = {
  args: {
    teamType: "youth",
    teamSlug: "kcvv-elewijt-jeugd",
    ageGroup: undefined,
  },
  parameters: {
    // vr.disable: the only delta from `Youth` is the absent chest letter; a second baseline
    // would pin one missing glyph and add noise to the VR diff suite.
    // Repro: render <TeamEnrolmentCta teamType="youth" ageGroup={undefined} /> next to `Youth`;
    // the jersey differs by the overlay letter only.
    // Approved by: PR #4074 code review 2026-12-07
    // Re-evaluate: when the chest-letter overlay carries more than one glyph.
    vr: { disable: true },
  },
};

/**
 * Senior team (A/B-ploeg) — renders nothing. Senior recruitment runs via
 * trials/contact. VR disabled (nothing to snapshot).
 */
export const Senior: Story = {
  args: {
    teamType: "senior",
    teamSlug: "kcvv-elewijt-a",
    ageGroup: undefined,
  },
  parameters: {
    // vr.disable: a senior team renders nothing, so the snapshot would be an empty image that adds
    // noise to the VR diff suite without exercising any layout.
    // Repro: render <TeamEnrolmentCta teamType="senior" />; the component returns null.
    // Approved by: PR #4074 code review 2026-12-07
    // Re-evaluate: when a senior team gets a recruitment call to action of its own.
    vr: { disable: true },
  },
};
