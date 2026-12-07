import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, within } from "storybook/test";
import { expectTapTarget } from "@test-storybook/tapTarget";
import { ContactCard } from "./ContactCard";

const meta = {
  title: "Features/Hulp/ContactCard",
  component: ContactCard,
  parameters: { layout: "centered" },
  args: { onContactClick: fn(), onShowInStructure: fn() },
  decorators: [
    (Story) => (
      <div className="bg-cream w-[420px] p-4">
        <Story />
      </div>
    ),
  ],
  tags: ["autodocs", "vr"],
} satisfies Meta<typeof ContactCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Position contact — real person, ✉/☎, and the "Toon in structuur →" cross-link. */
export const PositionWithStructuurLink: Story = {
  args: {
    contact: {
      name: "Luc Boons",
      role: "Gerechtigd correspondent",
      email: "gc@kcvvelewijt.be",
      phone: "0470 12 34 56",
      nodeId: "node-gc",
      organigramHref: "/hulp?member=node-gc#structuur",
    },
  },
};

/** Position contact whose member has a photo — the avatar shows it, not a monogram. */
export const PositionWithPhoto: Story = {
  args: {
    contact: {
      name: "Karel Vermeulen",
      role: "Voorzitter",
      imageUrl: "/player-fixtures/player-schulz.jpg",
      email: "voorzitter@kcvvelewijt.be",
      nodeId: "node-vz",
      organigramHref: "/hulp?member=node-vz#structuur",
    },
  },
};

/** Manual contact — name == role, e-mail only (no phone, no cross-link). */
export const ManualEmailOnly: Story = {
  args: {
    contact: {
      name: "Secretariaat",
      role: "Secretariaat",
      email: "info@kcvvelewijt.be",
    },
  },
};

/** Team-role contact — generic label + a plain "Vind je ploeg →" link. */
export const TeamRole: Story = {
  args: {
    contact: {
      name: "Trainer van jouw ploeg",
      role: "Trainer van jouw ploeg",
      organigramHref: "/ploegen",
    },
  },
};

/**
 * The Tap Target Rule (DESIGN.md): the E-mail and Bel actions answer to a 44 x 44 hit area that never lands on
 * the "Toon in structuur" link beside them. Geometry, so a `play` against this fixture, which always carries
 * both actions, never an E2E spec against `/hulp` (#4008). `!vr`: assertion-only.
 */
const expectActionsAreTapTargets: Story["play"] = async ({ canvasElement }) => {
  const actions = within(canvasElement).getAllByLabelText(/^(E-mail|Bel) /);
  expect(actions).toHaveLength(2);
  actions.forEach((action) => expectTapTarget(action));
};

export const TapTargetsMobile: Story = {
  ...PositionWithStructuurLink,
  tags: ["!vr"],
  globals: { viewport: { value: "kcvvMobile" } },
  play: expectActionsAreTapTargets,
};

export const TapTargetsDesktop: Story = {
  ...PositionWithStructuurLink,
  tags: ["!vr"],
  globals: { viewport: { value: "kcvvDesktop" } },
  play: expectActionsAreTapTargets,
};
