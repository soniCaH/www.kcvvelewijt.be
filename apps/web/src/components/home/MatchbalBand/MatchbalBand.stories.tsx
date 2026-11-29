import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fixtureImage } from "@test-fixtures/images";
import { MatchbalBand } from "./MatchbalBand";

const meta = {
  title: "Features/Home/MatchbalBand",
  component: MatchbalBand,
  tags: ["autodocs", "vr"],
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          'Homepage matchday sponsor band (#3918, look A of #3913): a cream band right under "Eerste ploegen". A green team tag, "Matchbal · day · time", the two teams, "aangeboden door {Sponsor}" and the framed logo on the right. Any team can have a Matchbal, so the tag names the team. `<SponsorWallTracker source="matchbal">` sends the impression and the click.',
      },
    },
  },
  args: {
    sponsor: {
      id: "sponsor-1",
      name: "Alupoort",
      url: "https://www.alupoort.be",
      logoUrl: fixtureImage("sponsor-logo", 0),
    },
    fixture: {
      team: "A-Ploeg",
      teams: "KCVV Elewijt – Racing Mechelen",
      when: "Zo 6 december · 15:00",
    },
  },
} satisfies Meta<typeof MatchbalBand>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const YouthTeam: Story = {
  args: {
    fixture: {
      team: "U21",
      teams: "SK Londerzeel – KCVV Elewijt",
      when: "Za 5 december · 18:30",
    },
  },
};
