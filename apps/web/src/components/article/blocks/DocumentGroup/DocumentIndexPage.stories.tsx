import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { PortableTextBlock } from "@portabletext/react";
import { ArticleBody } from "@/components/article/ArticleBody";
import { CtaBand } from "@/components/design-system";
import { customBlock } from "@test-fixtures/portable-text";
import {
  block,
  blessures,
  ideale,
  integriteit,
  internReglement,
  opleidingsvisie,
  trots,
} from "./documents.fixtures";

const content: PortableTextBlock[] = [
  block(
    "lead",
    "Bij KCVV Elewijt, de plezantste compagnie, zorgen we voor mekaar. Daarvoor maken we duidelijke afspraken: voor spelers, ouders, begeleiders en iedereen die onze sportsite betreedt.",
  ),
  customBlock({
    _type: "infoBox",
    _key: "box",
    headline:
      "Elk kind moet zich veilig voelen bij onze club. Zie of voel je iets dat niet klopt? Ons Aanspreekpunt Integriteit (API) luistert, vertrouwelijk en zonder drempel.",
    icon: "shield",
    body: [
      {
        _type: "block",
        _key: "box-b",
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
          {
            _type: "span",
            _key: "3",
            text: "api@kcvvelewijt.be",
            marks: ["mail"],
          },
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
    ],
  }),
  block(
    "index",
    "Hieronder vind je al onze afspraken: van Trots op 55, onze gedragscode (55 is ons stamnummer bij de voetbalbond), tot de huisregels van de sportsite.",
  ),
  customBlock({
    _type: "documentGroup",
    _key: "g1",
    title: "Samen veilig en respectvol",
    documents: [trots, integriteit, ideale],
  }),
  customBlock({
    _type: "documentGroup",
    _key: "g2",
    title: "Voor jeugdspelers en ouders",
    documents: [internReglement, blessures, opleidingsvisie],
  }),
];

const meta = {
  title: "Features/Articles/Blocks/DocumentIndexPage",
  component: ArticleBody,
  tags: ["autodocs", "vr"],
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          'The `/club/reglementen` body as the Page route composes it (#3911): a plain lead sentence (no drop cap), the info box, the index line and the document groups, no "EINDE ARTIKEL", then the page\'s closing band (`closingCta`). The body gives its bottom side back a step above the band.',
      },
    },
  },
} satisfies Meta<typeof ArticleBody>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithClosingBand: Story = {
  render: () => (
    <>
      <ArticleBody
        className="pb-10 sm:pb-14"
        dropCap={false}
        endMark={false}
        content={content}
      />
      <CtaBand
        ariaLabel="Staat je vraag er niet bij?"
        heading="Staat je vraag er niet bij?"
        emphasis={{ text: "er niet bij", tone: "warm" }}
        lead="Op de hulppagina vind je altijd de juiste persoon."
        buttonLabel={
          <>
            Naar de hulppagina <span aria-hidden="true">+</span>
          </>
        }
        href="/hulp"
      />
    </>
  ),
  args: { content },
};
