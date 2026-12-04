/**
 * Proves the story rules of `eslint.config.mjs` (#3970, ledger rows R06, R08, R133 and R134):
 * the handler form, the title groups, the a11y parameters and the viewport. A selector that fails
 * to parse fails silently, so each bad sample must be reported and each good form must not be.
 */
import { proveRuleCases, type RuleCase } from "./eslint-rule-harness";

const STORY = "src/components/Fixture/Fixture.stories.tsx";
const NOT_A_STORY = "src/components/Fixture/Fixture.tsx";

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
];

proveRuleCases(cases);
