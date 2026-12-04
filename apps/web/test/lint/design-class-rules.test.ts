/**
 * Proves the design rules of `eslint.config.mjs` that read a class string (#3970, ledger rows R83,
 * R91 to R95, R98, R100, R101, R111, R125 and R210): each must report a known-bad sample and leave
 * the good form alone, and each allow list must hold. A selector that fails to parse fails
 * silently — the rule loads, `lint` exits 0 and nothing is checked — so the bad sample is the proof.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { proveRuleCases, webDir, type RuleCase } from "./eslint-rule-harness";

const FILE = "src/components/fixture.tsx";
const TEST_FILE = "src/components/fixture.test.tsx";

const cases: RuleCase[] = [
  {
    rule: "kcvv/no-rounded",
    file: FILE,
    violations: [
      'const a = "rounded-md p-4";',
      'const a = "rounded";',
      "const a = `rounded-lg`;",
      'const a = "md:rounded-xl";',
      'const a = "rounded-t-lg";',
      'const a = "rounded-[4px]";',
      'const a = "hover:rounded-sm";',
      "const a = { borderRadius: 4 };",
      'const a = { borderRadius: "8px" };',
    ],
    allowed: [
      'const a = "rounded-none";',
      'const a = "rounded-full";',
      'const a = "rounded-t-none";',
      'const a = "md:rounded-full";',
      'const a = "rounded-e-full";',
      'const a = "surrounded-by";',
      "const a = { borderRadius: 0 };",
      'const a = { borderRadius: "50%" };',
    ],
    outOfScope: [TEST_FILE],
  },
  {
    rule: "kcvv/no-text-jersey",
    file: FILE,
    violations: [
      'const a = "text-jersey";',
      'const a = "hover:text-jersey px-2";',
    ],
    allowed: [
      'const a = "text-jersey-deep";',
      'const a = "bg-jersey";',
      'const a = "border-jersey";',
    ],
  },
  {
    rule: "kcvv/no-scroll-margin-target",
    file: FILE,
    violations: [
      'const a = "scroll-mt-24";',
      'const a = "md:scroll-mt-[6.5rem]";',
    ],
    allowed: ['const a = "scroll-pt-4";', 'const a = "mt-24";'],
  },
  {
    rule: "kcvv/no-off-curve-motion",
    file: FILE,
    violations: [
      'const a = "ease-in";',
      'const a = "ease-in-out";',
      'const a = "ease-linear";',
      'const a = "motion-safe:animate-spin";',
      'const a = "animate-bounce";',
      'const a = "animate-[wiggle_1s]";',
    ],
    allowed: [
      'const a = "animate-pulse";',
      'const a = "motion-safe:animate-pulse";',
      'const a = "animate-none";',
      'const a = "ease-out";',
    ],
  },
  {
    rule: "kcvv/no-hover-lift",
    file: FILE,
    violations: [
      'const a = "hover:-translate-y-1";',
      'const a = "group-hover:-translate-y-0.5";',
    ],
    allowed: [
      'const a = "hover:translate-y-0.5";',
      'const a = "-translate-y-1";',
    ],
  },
  {
    rule: "kcvv/no-grayscale",
    file: FILE,
    violations: [
      'const a = "grayscale";',
      'const a = "grayscale-[0.35]";',
      'const a = "hover:grayscale";',
      'const a = { filter: "grayscale(1)" };',
    ],
    allowed: ['const a = "text-grayscaled";', 'const a = "bg-gray";'],
    exempt: [
      "src/components/sponsors/SponsorTile/SponsorTile.tsx",
      "src/components/article/blocks/EventDetailBlock/EventDetailBlock.tsx",
    ],
  },
  {
    rule: "kcvv/no-black-italic-accent",
    file: FILE,
    violations: [
      'const a = "font-display-big font-black italic";',
      'const a = "italic font-black font-display-big";',
      "const a = `font-display-big\n font-black\n italic`;",
    ],
    allowed: [
      'const a = "font-display-big font-bold italic";',
      'const a = "font-display-big font-black";',
      'const a = "font-display-big font-black not-italic";',
    ],
  },
  {
    rule: "kcvv/no-bare-hover-reveal",
    file: FILE,
    violations: [
      'const a = "opacity-0 group-hover:opacity-100";',
      'const a = "opacity-0 transition group-hover/card:opacity-100";',
    ],
    allowed: [
      'const a = "reveal-on-hover";',
      'const a = "opacity-0";',
      'const a = "group-hover:opacity-100";',
    ],
  },
  {
    rule: "kcvv/no-soft-tint",
    file: FILE,
    violations: [
      'const a = "bg-alert-soft";',
      'const a = "border-warning-soft";',
      'const a = "text-success-soft";',
      'const a = "hover:bg-alert-soft/50";',
    ],
    allowed: ['const a = "bg-alert";', 'const a = "bg-ink-soft";'],
    exempt: ["src/components/design-system/Alert/Alert.tsx"],
  },
  {
    rule: "kcvv/no-hand-copied-held-open-frame",
    file: FILE,
    violations: ['const a = "border-2 border-dashed border-cream/40 p-4";'],
    allowed: [
      'const a = "border-dashed border-cream/40";',
      'const a = "border-2 border-dashed border-ink";',
    ],
    exempt: ["src/components/home/FirstTeamsBlock/FirstTeamsBlock.tsx"],
  },
  {
    rule: "kcvv/no-chrome-width",
    file: FILE,
    violations: ['const a = "mx-auto max-w-[1440px]";'],
    allowed: [
      'const a = "max-w-[1200px]";',
      'const a = "max-w-[var(--container-wide)]";',
    ],
    exempt: [
      "src/components/layout/SiteHeader/SiteHeader.tsx",
      "src/components/layout/SiteFooter/SiteFooter.tsx",
    ],
  },
  {
    rule: "kcvv/no-gradient-fill",
    file: FILE,
    violations: [
      'const a = "bg-gradient-to-r from-ink";',
      'const a = "bg-linear-to-b";',
      'const a = "bg-radial-[at_top]";',
      'const a = "md:bg-conic-90";',
    ],
    allowed: ['const a = "bg-ink";', 'const a = "from-ink to-cream";'],
    exempt: [
      "src/components/design-system/ScrollHint/ScrollOverlay.tsx",
      "src/components/design-system/ScrollHint/ScrollRail.tsx",
      "src/components/home/IdentityBand/IdentityBand.tsx",
    ],
    outOfScope: [TEST_FILE],
  },
];

proveRuleCases(cases);

// The CSS half of R83: ESLint does not lint a stylesheet, so the rule reads it here.
describe("globals.css radius (R83)", () => {
  const css = readFileSync(join(webDir, "src", "app", "globals.css"), "utf8");
  const radii = [
    ...css.matchAll(/border(?:-[a-z]+)*-radius\s*:\s*([^;}]+)/g),
  ].map(([, value]) => value.trim());

  it("finds the declarations (the pattern is not blind)", () => {
    expect(radii.length).toBeGreaterThan(0);
  });

  it("holds only 0 and 50% (a circle)", () => {
    expect(radii.filter((value) => !/^(0|0px|50%)$/.test(value))).toEqual([]);
  });
});
