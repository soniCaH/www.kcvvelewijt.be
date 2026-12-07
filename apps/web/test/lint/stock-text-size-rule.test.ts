/**
 * Proves R89 (#4004), no stock text size, against `eslint.config.mjs`: the selector reports a known-bad
 * sample and leaves the good form alone, and the old sites are a guarded list in `eslint-suppressions.json`,
 * so a file on it stays green while a NEW break, in a file off the list or on top of the listed count, is red.
 * A selector that fails to parse fails silently, so the bad sample is the proof.
 */
import {
  proveGuardedList,
  proveRuleCases,
  type RuleCase,
} from "./eslint-rule-harness";

const RULE = "kcvv/no-stock-text-size";
const FILE = "src/components/fixture.tsx";

const cases: RuleCase[] = [
  {
    rule: RULE,
    file: FILE,
    violations: [
      'const a = "text-sm";',
      'const a = "text-base text-ink";',
      'const a = "text-lg";',
      'const a = "text-xl";',
      'const a = "text-2xl";',
      'const a = "text-3xl";',
      'const a = "text-4xl";',
      'const a = "text-5xl";',
      'const a = "text-6xl";',
      'const a = "text-9xl";',
      "const a = `text-sm`;",
      'const a = "md:text-lg";',
      'const a = "!text-xl";',
      'const a = "text-sm/6";',
      'const a = "[&>p]:text-base";',
      'export const A = () => <p className="p-2 text-sm text-ink" />;',
      // `text-xs` passes beside `font-mono` only: anywhere else it is a stock size.
      'const a = "text-xs";',
      'const a = "text-xs uppercase";',
      'const a = "md:text-xs text-ink";',
      // The table skin covers `text-xs` alone: another stock size beside `font-mono` is reported.
      'const a = "font-mono text-sm";',
      'const a = "font-mono text-xs md:text-lg";',
    ],
    allowed: [
      // The table skin (DESIGN.md → The One Table Skin Rule): `font-mono text-xs`.
      'const a = "font-mono text-xs";',
      'const a = "text-xs font-mono uppercase";',
      "const a = `font-mono text-xs`;",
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
