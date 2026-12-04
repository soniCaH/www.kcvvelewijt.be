import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { PortableTextBlock } from "@portabletext/react";
import { InfoBox } from "./InfoBox";

const API_LINE = [
  {
    _type: "block",
    _key: "api",
    style: "normal",
    markDefs: [
      { _type: "link", _key: "mail", href: "mailto:api@kcvvelewijt.be" },
      { _type: "link", _key: "hulp", href: "/hulp?categorie=gedrag#hulp" },
    ],
    children: [
      {
        _type: "span",
        _key: "1",
        text: "Aanspreekpunt Integriteit:",
        marks: ["strong"],
      },
      { _type: "span", _key: "2", text: " mail naar ", marks: [] },
      { _type: "span", _key: "3", text: "api@kcvvelewijt.be", marks: ["mail"] },
      {
        _type: "span",
        _key: "4",
        text: ". Liever bellen of iemand spreken? ",
        marks: [],
      },
      {
        _type: "span",
        _key: "5",
        text: "Hier vind je wie onze API is",
        marks: ["hulp"],
      },
      { _type: "span", _key: "6", text: ".", marks: [] },
    ],
  },
] as PortableTextBlock[];

const HEADLINE =
  "Elk kind moet zich veilig voelen bij onze club. Zie of voel je iets dat niet klopt? Ons Aanspreekpunt Integriteit (API) luistert, vertrouwelijk en zonder drempel.";

const meta = {
  title: "Features/Articles/Blocks/InfoBox",
  component: InfoBox,
  tags: ["autodocs", "vr"],
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "The dark green highlight box of a Page body (#3911): optional icon, one large italic line, smaller text with bold and links. Links are warm yellow and underlined — on this surface the cream-surface link marker is invisible.",
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="bg-cream w-full px-4 py-8 lg:px-0">
        <div
          className="mx-auto w-full"
          style={{ maxWidth: "var(--container-prose)" }}
        >
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof InfoBox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithLinks: Story = {
  name: "With bold text and links",
  args: { value: { headline: HEADLINE, body: API_LINE, icon: "shield" } },
};

export const NoIcon: Story = {
  name: "No icon, headline only",
  args: {
    value: {
      headline: "Elk kind moet zich veilig voelen bij onze club.",
      icon: "none",
    },
  },
};
