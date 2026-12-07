/**
 * Proves the story rules of `eslint.config.mjs` (#3970, ledger rows R06, R08, R133 and R134; #4007,
 * R02, R05, R07 and R104): the handler form, the title groups, the a11y parameters, the viewport,
 * the story type, no non-null assertion, no `as unknown as` and local imagery. A selector that fails
 * to parse fails silently, so each bad sample must be reported and each good form must not be.
 */
import { proveRuleCases, type RuleCase } from "./eslint-rule-harness";

const STORY = "src/components/Fixture/Fixture.stories.tsx";
const NOT_A_STORY = "src/components/Fixture/Fixture.tsx";
const MOCKS = "src/components/Fixture/Fixture.mocks.ts";

const cases: RuleCase[] = [
  {
    rule: "kcvv/no-story-argtypes-action",
    file: STORY,
    violations: [
      'const meta = { argTypes: { onClick: { action: "clicked" } } };',
      'export default { argTypes: { "onClick": { action: "clicked" } } };',
    ],
    allowed: [
      "const meta = { args: { onClick: fn() } };",
      'const meta = { argTypes: { size: { control: "select" } } };',
      "const a = { action: 1 };",
    ],
    outOfScope: [NOT_A_STORY],
  },
  {
    rule: "kcvv/story-title-group",
    file: STORY,
    violations: [
      'const meta = { title: "Components/Button" };',
      'export default { title: "Misc/X" };',
      'const meta = { title: "Features/Button" } satisfies Meta;',
      'const meta = { title: "ui/Button" } as Meta;',
    ],
    allowed: [
      'const meta = { title: "UI/Button" };',
      'const meta = { title: "Foundation/Colors" };',
      'const meta = { title: "Features/Articles/Blocks/X" } satisfies Meta;',
      'const meta = { title: "Layout/SiteHeader" };',
      'export default { title: "Pages/Privacy" };',
      'const meta = { args: { title: "Anything" } };',
    ],
    outOfScope: [NOT_A_STORY],
  },
  {
    rule: "kcvv/no-story-a11y-override",
    file: STORY,
    violations: [
      "const meta = { parameters: { a11y: { disable: true } } };",
      'const meta = { parameters: { a11y: { config: { rules: [{ id: "color-contrast", enabled: false }] } } } };',
    ],
    allowed: ['const meta = { parameters: { layout: "centered" } };'],
    outOfScope: [NOT_A_STORY],
  },
  {
    rule: "kcvv/no-story-vitest-browser",
    file: STORY,
    violations: ['import { page } from "vitest/browser";'],
    allowed: ['import { fn } from "storybook/test";'],
    outOfScope: [NOT_A_STORY],
  },
  {
    rule: "@typescript-eslint/no-non-null-assertion",
    file: STORY,
    violations: [
      "export const Single = { args: { groups: [GROUPS[0]!] } };",
      "const logo = SPONSORS.find((s) => s.id === 'a')!.logo;",
      "const el = root.querySelector('a')!;",
    ],
    allowed: [
      "export const Single = { args: { groups: GROUPS.slice(0, 1) } };",
      "const logo = SPONSORS.find((s) => s.id === 'a')?.logo ?? FALLBACK;",
      "const same = a !== b;",
    ],
    outOfScope: [NOT_A_STORY],
  },
  {
    rule: "kcvv/story-obj-typeof-meta",
    file: STORY,
    violations: [
      "type Story = StoryObj<typeof PullQuote>;",
      "type Story = StoryObj<typeof Component>;",
      "type Story = StoryObj<typeof PullQuote & Extra>;",
      "type Story = StoryObj<Omit<typeof Component, 'x'>>;",
    ],
    allowed: [
      "type Story = StoryObj<typeof meta>;",
      "type AvatarStory = StoryObj<AvatarStoryArgs>;",
      "type Story = StoryObj<typeof meta & Extra>;",
      "type Other = Wrapper<typeof PullQuote>;",
    ],
    outOfScope: [NOT_A_STORY],
  },
  {
    rule: "kcvv/no-story-unknown-cast",
    file: STORY,
    violations: [
      "const block = { _type: 'x' } as unknown as PortableTextBlock;",
      "const blocks = [a, b] as unknown as PortableTextBlock[];",
      "const x = (value as unknown) as Foo;",
    ],
    allowed: [
      "const block = customBlock({ _type: 'x' });",
      "const x = value as Foo;",
      "const y = value as unknown;",
      "const z: unknown = value;",
    ],
    outOfScope: [NOT_A_STORY],
  },
  {
    rule: "kcvv/no-remote-placeholder-image",
    file: STORY,
    violations: [
      'const logo = "https://placehold.co/200x133/4B9B48/FFFFFF?text=Sponsor+1";',
      'const photo = "https://picsum.photos/seed/x/600/800";',
      'const photo = "https://images.unsplash.com/photo-1";',
      'const logo = "https://via.placeholder.com/150";',
      "const logo = `https://placehold.co/${w}x${h}`;",
    ],
    allowed: [
      'const logo = fixtureImage("sponsor-logo", 0);',
      'const logo = "/images/logo-flat.png";',
      'const crest = "https://dfaozfi7c7f3s.cloudfront.net/logos/extra_groot/1235.png?v=1";',
      'const url = "https://example.com/sponsor1";',
      'const note = "placehold.co is remote";',
    ],
    outOfScope: [NOT_A_STORY],
  },
  {
    rule: "@typescript-eslint/no-non-null-assertion",
    file: MOCKS,
    violations: ["export const first = LIST[0]!;"],
    allowed: ["export const first = LIST[0] ?? FALLBACK;"],
  },
  {
    rule: "@typescript-eslint/no-non-null-assertion",
    file: "test/fixtures/images/index.ts",
    violations: ["export const first = LIST[0]!;"],
    allowed: ["export const first = LIST[0] ?? FALLBACK;"],
  },
  {
    rule: "kcvv/no-remote-placeholder-image",
    file: "src/components/Fixture/fixture-mocks.ts",
    violations: ['export const logo = "https://placehold.co/200x133";'],
    allowed: ['export const logo = "/images/logo-flat.png";'],
  },
  {
    rule: "kcvv/no-remote-placeholder-image",
    file: "src/components/Fixture/Fixture.fixture.tsx",
    violations: ['export const logo = "https://picsum.photos/200";'],
    allowed: ['export const logo = "/images/logo-flat.png";'],
  },
  {
    rule: "kcvv/no-remote-placeholder-image",
    file: "test/storybook/helper.ts",
    violations: ['export const logo = "https://placehold.co/200x133";'],
    allowed: ['export const logo = "/images/logo-flat.png";'],
  },
  {
    rule: "kcvv/no-remote-placeholder-image",
    file: MOCKS,
    violations: ['export const logo = "https://placehold.co/200x133";'],
    allowed: ['export const logo = fixtureImage("sponsor-logo", 0);'],
  },
];

proveRuleCases(cases);
