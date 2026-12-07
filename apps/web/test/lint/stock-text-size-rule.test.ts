/**
 * Proves R89 (#4004), no stock text size, against `eslint.config.mjs`: the rule reports a known-bad sample once
 * per stock token and leaves the good form alone, the two table-skin files are its allow list, and the old
 * sites are a guarded list in `eslint-suppressions.json`, so a file on it stays green while a NEW break, in a
 * file off the list or on top of the listed count, is red.
 */
import {
  proveGuardedList,
  proveRuleCases,
  type RuleCase,
} from "./eslint-rule-harness";

const RULE = "kcvv/no-stock-text-size";
const FILE = "src/components/fixture.tsx";

// Every stock name: the ten `@theme` pins and the three larger names Tailwind ships.
const STOCK_SIZES = [
  "xs",
  "sm",
  "base",
  "lg",
  "xl",
  "2xl",
  "3xl",
  "4xl",
  "5xl",
  "6xl",
  "7xl",
  "8xl",
  "9xl",
];

const cases: RuleCase[] = [
  {
    rule: RULE,
    file: FILE,
    violations: [
      ...STOCK_SIZES.map((size) => `const a = "text-${size}";`),
      "const a = `text-sm`;",
      // An escape before the class: the template makes a newline or a tab, not the letter `n` or `t`.
      "const a = `flex\\ntext-sm`;",
      "const a = `flex\\ttext-sm`;",
      "const a = `flex\\n\\ttext-sm ${b}`;",
      "const a = `${b}\\ntext-lg`;",
      'const a = "text-base text-ink";',
      'const a = "md:text-lg";',
      'const a = "!text-xl";',
      'const a = "text-sm/6";',
      'const a = "[&>p]:text-base";',
      'export const A = () => <p className="p-2 text-sm text-ink" />;',
      // The table skin is a file allow list, not a pattern: `font-mono text-xs` is a break anywhere else.
      'const a = "font-mono text-xs";',
      'const a = "font-mono text-sm";',
      'const a = "font-mono text-xs md:text-lg";',
      'const a = "[&_td]:font-mono text-xs";',
      'const a = cn("font-mono", "text-xs");',
      'const a = "text-xs uppercase";',
    ],
    allowed: [
      // The twelve role steps are the ramp.
      'const a = "text-display-2xl";',
      'const a = "text-display-sm";',
      'const a = "text-body-lg";',
      'const a = "text-body-md md:text-body-lg";',
      'const a = "text-mono-sm";',
      'const a = "text-label text-label-sm";',
      // Not a size: a colour, an alignment, an arbitrary value (owned by `kcvv/no-off-ramp-font-size`).
      'const a = "text-ink text-center text-balance text-cream-quiet";',
      'const a = "text-[11px]";',
      'const a = "text-base-ink";',
      'const a = "context-xs";',
      'const a = "text-xsmall";',
      // A tagged template keeps its raw text: `String.raw` means the backslash and the letter.
      "const a = String.raw`flex\\ntext-sm`;",
    ],
    // One report per stock token, so a guarded list counts sites: three tokens in one string are three.
    counts: [
      ['const a = "text-sm";', 1],
      ['const a = "text-sm md:text-lg text-2xl";', 3],
      ['const a = "text-sm text-sm";', 2],
      ["const a = `text-sm ${b} md:text-lg`;", 2],
      ['const a = cn("font-mono", "text-xs");', 1],
      ["const a = `flex\\ntext-sm\\ttext-lg`;", 2],
    ],
    // The table skin: the two files with `font-mono text-xs` on purpose (DESIGN.md → The One Table Skin Rule).
    exempt: [
      "src/components/team/StandingsTable/StandingsTable.tsx",
      "src/components/article/blocks/HtmlTableBlock/HtmlTableView.tsx",
    ],
    outOfScope: ["src/components/fixture.test.tsx"],
  },
];

proveRuleCases(cases);

// The guarded list: `eslint --suppress-rule kcvv/no-stock-text-size` wrote `eslint-suppressions.json`.
proveGuardedList(
  RULE,
  'export const extraStockSize = "text-sm";',
  "src/components/fixture.tsx",
);
