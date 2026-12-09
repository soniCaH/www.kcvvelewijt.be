/**
 * Proves the design rules of `eslint.config.mjs` that read a class string (#3970, ledger rows R83,
 * R84, R85, R86, R87, R88, R90, R91 to R95, R98, R100, R101, R102, R103, R110, R111, R125 and R210): each must report a known-bad sample and leave
 * the good form alone, and each allow list must hold. A selector that fails to parse fails
 * silently — the rule loads, `lint` exits 0 and nothing is checked — so the bad sample is the proof.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { OUTCOME_TINT } from "../../src/lib/utils/match-display";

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
      'const a = <h2 className="font-display-big font-black">Juli <em className="text-jersey-deep font-bold italic">’26</em>.</h2>;',
      'const a = <h2 className="font-display-big font-black">Juli <em className="italic">’26</em>.</h2>;',
      'const a = <h2 className="font-display-big font-black">Juli <span><em className="md:italic">’26</em></span>.</h2>;',
      'const a = <h2 className="font-display-big"><em className={cn("text-jersey-deep", "italic")}>x</em></h2>;',
    ],
    allowed: [
      'const a = "font-display-big font-bold italic";',
      'const a = "font-display-big font-black";',
      'const a = "font-display-big font-black not-italic";',
      // The inherited case (#4079): an italic with no family of its own inside a `font-display-big`
      // heading. The scheurkalender year was this; the wedstrijden year, which names `font-display`, is the fix.
      'const a = <h2 className="font-display-big font-black">Juli <em className="font-display text-jersey-deep italic">’26</em>.</h2>;',
      'const a = <h2 className="font-display-big font-black">Juli <em className="font-mono italic">’26</em>.</h2>;',
      'const a = <h2 className="font-display-big font-black">Juli <em className="not-italic">’26</em>.</h2>;',
      'const a = <h2 className="font-display-big font-black">Juli</h2>;',
      'const a = <p className="font-sans"><em className="italic">x</em></p>;',
      'const a = <h2 className="font-display-big"><em className={cn("font-display italic", x)}>x</em></h2>;',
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
  {
    rule: "kcvv/no-arbitrary-shadow",
    file: FILE,
    violations: [
      'const a = "shadow-[2px_2px_0_0_var(--color-ink)]";',
      'const a = "hover:shadow-[3px_3px_0_0_var(--color-ink)]";',
      "const a = `border-2 shadow-[inset_3px_0_0_var(--color-jersey-deep)]`;",
      'const a = "[&>table>td:last-child]:shadow-[-2px_0_4px_-1px_rgba(0,0,0,0.12)]";',
      'const a = "inset-shadow-[0_0_0_2px_red]";',
      'const a = "shadow-[var(--x)]";',
      'const a = "shadow-[var(--shadow-paper-sm),0_0_8px_red]";',
      'const a = "shadow-(--x-literal)";',
      'const a = "hover:shadow-(color:--color-ink)";',
      'const a = "[box-shadow:2px_2px_0_0_red]";',
      'const a = "md:[-webkit-box-shadow:0_0_4px_red]";',
    ],
    allowed: [
      'const a = "shadow-paper-sm";',
      'const a = "shadow-[var(--shadow-paper-sm)]";',
      'const a = "hover:shadow-[var(--shadow-paper-sm-hover)]";',
      'const a = "shadow-none";',
      'const a = "ring-4 ring-cream inset-ring-2";',
      'const a = "shadow-(--shadow-paper-sm)";',
      'const a = { boxShadow: "0 0 4px red" };',
    ],
    outOfScope: [TEST_FILE],
  },
  {
    rule: "kcvv/no-blur",
    file: FILE,
    violations: [
      'const a = "object-cover blur-[2px]";',
      'const a = "blur-sm";',
      'const a = "p-4 blur";',
      'const a = cn("a", x && "blur");',
      'const a = "blur";',
      'const a = <div className="blur" />;',
      'const a = <Rail trackClassName="blur-sm" />;',
      'const a = "md:blur-md";',
      'const a = "!blur-sm";',
      'const a = "backdrop-blur";',
      'const a = "bg-cream/80 backdrop-blur-sm";',
      'const a = "drop-shadow-md";',
      'const a = "drop-shadow";',
      'const a = "inset-shadow-sm";',
      'const a = "text-shadow-lg";',
      "const a = `hover:backdrop-blur-xl`;",
      'const a = "[backdrop-filter:blur(4px)]";',
    ],
    allowed: [
      'const a = "object-cover";',
      'const a = "blurb-text";',
      'const a = "shadow-paper-sm";',
      'const a = <Image placeholder="blur" />;',
      'const a = <Image placeholder={ok ? "blur" : "empty"} />;',
      'const a = <input data-testid="blur-toggle" />;',
      'const a = new Event("blur");',
      'const a = el.addEventListener("blur", fn);',
      'const a = "/images/blur-bg.jpg";',
      'const a = "https://example.com/blur-up.png";',
      'const a = "onBlur handler";',
      'const a = "Thumbnails render with LQIP blur; the first row is priority";',
      'const a = { filter: "blur(4px)" };',
      'const a = { filter: "drop-shadow(0 0 4px red)" };',
    ],
    outOfScope: [TEST_FILE],
  },
  {
    rule: "kcvv/no-white-surface",
    file: FILE,
    violations: [
      'const a = "border-2 bg-white px-3";',
      'const a = "print:bg-white";',
      "const a = `bg-white`;",
    ],
    allowed: [
      'const a = "bg-ink/20";',
      'const a = "bg-cream";',
      'const a = "text-white";',
      'const a = "bg-white-smoke";',
      // Black is the other rule's.
      'const a = "bg-black/20";',
    ],
    exempt: [
      "src/components/design-system/ClippedCard/ClippedCard.tsx",
      "src/components/sponsors/PackageExplainer/PackageExplainer.tsx",
      "src/components/scheurkalender/ScheurkalenderPage.tsx",
      "src/components/scheurkalender/PrintButton.tsx",
      "src/app/(main)/scheurkalender/loading.tsx",
    ],
    outOfScope: [TEST_FILE],
  },
  {
    // The paper files are exempt from the white check only: black there is red, white is green.
    rule: "kcvv/no-black-surface",
    file: "src/components/design-system/ClippedCard/ClippedCard.tsx",
    violations: ['const a = "bg-black/20";', 'const a = "hover:bg-black";'],
    allowed: ['const a = "bg-white";'],
  },
  {
    // Black is red in every file, the five paper files of the white check included.
    rule: "kcvv/no-black-surface",
    file: FILE,
    violations: [
      'const a = "bg-black/20";',
      'const a = "hover:bg-black";',
      "const a = `border bg-black/15`;",
    ],
    allowed: [
      'const a = "bg-ink/20";',
      'const a = "bg-white";',
      'const a = "bg-blackish";',
    ],
    outOfScope: [TEST_FILE],
  },
  {
    rule: "kcvv/no-colour-literal",
    file: FILE,
    violations: [
      'const a = "#fff";',
      'const a = { fill: "#007c46" };',
      'const a = "bg-[#f5f1e6]";',
      "const a = `#00000080`;",
      'const a = <rect fill="#f4c430" />;',
      'const a = "rgb(0 0 0 / 0.5)";',
      'const a = { backgroundColor: "rgba(20, 20, 20, 0.94)" };',
      'const a = "radial-gradient(circle, hsl(120 50% 50%), red)";',
      'const a = "oklch(66.7% 0.295 322.15)";',
      'const a = "hsla(120, 50%, 50%, 0.5)";',
      'const a = "hwb(120 0% 0%)";',
      'const a = "lab(50% 40 59.5)";',
      'const a = "lch(50% 80 30)";',
      'const a = "oklab(59% 0.1 0.1)";',
      'const a = "color(display-p3 1 0 0)";',
      // A 3- or 6-digit `#` word that is valid hex counts as a colour, even when it is a word: `#add`.
      'const a = "#add";',
      'const a = "#bed";',
    ],
    allowed: [
      'const a = "var(--color-ink)";',
      'const a = { backgroundColor: "color-mix(in srgb, var(--color-ink) 94%, transparent)" };',
      'const a = "white";',
      'const a = <a href="#main-content" />;',
      'const a = "see issue #2531";',
      // The 4-digit hex form is not read: a comment in a GROQ template writes an issue that way.
      'const a = "#abcd";',
      'const a = "color-scheme(x) colorful(1)";',
      'const a = "https://example.com/#fff";',
      'const a = "bg-cream text-ink";',
      "// a comment about #fff and rgb(0 0 0)\nconst a = 1;",
    ],
    exempt: [
      "src/components/design-system/DownloadButton/DownloadButton.tsx",
      "src/lib/constants.ts",
      "src/components/scheurkalender/ScheurkalenderPage.tsx",
      "src/components/design-system/storybook-mocks.tsx",
      "src/components/share/shared/ShareElements.tsx",
      "src/lib/og/share-card.tsx",
    ],
    outOfScope: [TEST_FILE, "src/components/fixture.stories.tsx"],
  },
  {
    rule: "kcvv/no-alpha-ink-text",
    file: FILE,
    violations: [
      'const a = "text-ink/40";',
      'const a = "text-ink-muted/40";',
      'const a = "placeholder:text-ink/40";',
      'const a = "[&>option]:text-ink/60";',
      'const a = "hover:text-ink/80 px-2";',
    ],
    allowed: [
      'const a = "text-ink";',
      'const a = "text-ink-muted";',
      'const a = "border-ink/30";',
      'const a = "bg-ink/20 hover:bg-ink/5";',
      'const a = "text-ink-muted-ish";',
    ],
    exempt: ["src/components/design-system/Input/Input.tsx"],
    outOfScope: [TEST_FILE],
  },
  {
    rule: "kcvv/hyphens-with-break-words",
    file: FILE,
    violations: [
      'const a = "hyphens-auto";',
      'const a = "line-clamp-3 hyphens-auto";',
      'const a = "md:hyphens-auto text-sm";',
      'const a = cn("mt-2", "hyphens-auto");',
      'const a = cn("hyphens-auto", "break-words");',
      "const a = `hyphens-auto ${x}`;",
    ],
    allowed: [
      'const a = "break-words hyphens-auto";',
      'const a = "hyphens-auto wrap-break-word";',
      'const a = "max-md:wrap-break-word max-md:hyphens-auto";',
      "const a = `${className} hyphens-auto break-words`;",
      // A template literal is one class string: the pair may sit on either side of a hole.
      "const a = `hyphens-auto ${x} break-words`;",
      "const a = `break-words ${x} hyphens-auto`;",
      'const a = "hyphens-manual";',
      'const a = "break-words";',
    ],
    outOfScope: [TEST_FILE],
  },
  {
    rule: "kcvv/no-inline-pattern",
    file: FILE,
    violations: [
      'const a = "repeating-linear-gradient(135deg, red 0 4px, blue 4px 8px)";',
      "const a = { backgroundImage: `repeating-linear-gradient(90deg, ${x} 0 8px, transparent 8px 16px)` };",
      'const a = "repeating-radial-gradient(circle, red, blue 10px)";',
      'const a = "repeating-conic-gradient(red 0 10deg, blue 10deg 20deg)";',
      'const a = { backgroundImage: "var(--pattern-paper-grain)" };',
    ],
    allowed: [
      'const a = { backgroundImage: "var(--pattern-hairlines)" };',
      'const a = "linear-gradient(135deg, red, blue)";',
      'const a = "radial-gradient(circle at 1px 1px, red 1px, transparent 1.6px)";',
      'const a = "var(--pattern-jersey-stripes)";',
    ],
    exempt: [
      "src/components/share/looks/AfficheLook.tsx",
      "src/lib/og/share-card.tsx",
    ],
    outOfScope: [TEST_FILE],
  },
  {
    rule: "kcvv/display-big-with-font-black",
    file: FILE,
    violations: [
      'const a = "font-display-big";',
      'const a = "font-display-big text-ink text-display-xl";',
      // The weight needs its own unprefixed `font-black`: a variant one leaves the base weight lighter.
      'const a = "font-display-big md:font-black";',
      'const a = "font-display-big hover:font-black";',
      'const a = "md:font-black font-display-big";',
      'const a = cn("font-display-big text-[28px]", cell.tone);',
      "const a = `font-display-big ${x}`;",
    ],
    allowed: [
      'const a = "font-display-big font-black";',
      'const a = "font-black font-display-big text-xl";',
      "const a = `font-display-big ${x} font-black`;",
      // Not read: a display-big that only a variant sets.
      'const a = "md:font-display-big text-xl";',
      'const a = "font-display text-xl";',
      'const a = "font-bold";',
    ],
    outOfScope: [TEST_FILE],
  },
  {
    rule: "kcvv/no-retired-youth-name",
    file: FILE,
    violations: [
      'const a = "Onze scholieren";',
      'const a = "duiveltjes";',
      'const a = "Van alle Duiveltjes tot de A-ploeg";',
      "const a = `de scholieren`;",
      "const a = <p>de scholieren</p>;",
    ],
    allowed: [
      'const a = "Onderbouw, Middenbouw en Bovenbouw";',
      // The two patterns of `match-youth-team.ts` recognise an incoming PSD team name: a regex, not copy.
      "const a = /\\bduiveltjes\\b/i;",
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

// The CSS half of R84 and R85: ESLint does not lint a stylesheet or a markdown file, so the token list
// is read here. Every `--shadow-paper-*` token has a blur radius of 0 in each of its shadows, and
// DESIGN.md and Colors.mdx name every one of them and state how many there are.
const splitShadowList = (value: string): string[] => {
  // Each character moves the paren depth and, at depth 0, a comma ends a part.
  const { parts, current } = [...value].reduce(
    (acc, char) => {
      const depth = acc.depth + Number(char === "(") - Number(char === ")");
      return char === "," && depth === 0
        ? { parts: [...acc.parts, acc.current.trim()], current: "", depth }
        : { ...acc, current: acc.current + char, depth };
    },
    { parts: [] as string[], current: "", depth: 0 },
  );
  return [...parts, current.trim()];
};

/** One shadow: `[inset] x y 0 0 colour` (a blur radius of 0, and a spread of 0). */
const isHardShadow = (shadow: string): boolean =>
  /^(?:inset )?(?:-?[\d.]+(?:px|mm)|0) (?:-?[\d.]+(?:px|mm)|0) 0 0 \S.*$/.test(
    shadow,
  );

const isHardShadowList = (value: string): boolean =>
  splitShadowList(value).every(isHardShadow);

describe("a shadow value of 0 blur (R84)", () => {
  it("accepts a hard shadow and a list of hard shadows", () => {
    expect(isHardShadowList("4px 4px 0 0 var(--color-ink)")).toBe(true);
    expect(isHardShadowList("inset 3px 0 0 0 red")).toBe(true);
    expect(
      isHardShadowList("4px 4px 0 0 rgb(0 0 0 / 0.5), 2px 2px 0 0 red"),
    ).toBe(true);
  });

  it("rejects a blur in any part of the list", () => {
    expect(isHardShadowList("0 0 8px red")).toBe(false);
    expect(isHardShadowList("4px 4px 0 0 x, 0 0 8px y")).toBe(false);
    expect(isHardShadowList("0 0 8px y, 4px 4px 0 0 x")).toBe(false);
  });
});

describe("globals.css shadow tokens (R84, R85)", () => {
  const css = readFileSync(join(webDir, "src", "app", "globals.css"), "utf8");
  const design = readFileSync(join(webDir, "DESIGN.md"), "utf8");
  const colors = readFileSync(
    join(webDir, "src", "stories", "foundation", "Colors.mdx"),
    "utf8",
  );
  const tokens = [
    ...css.matchAll(/^\s*(--shadow-paper-[a-z0-9-]+):\s*([^;]+);/gm),
  ].map(([, name, value]) => ({
    name,
    // A declaration may wrap over lines (`prettier` breaks a long `color-mix()`), so one space
    // separates the parts and none sits inside a parenthesis.
    value: value
      .replace(/\s+/g, " ")
      .replace(/\( /g, "(")
      .replace(/ \)/g, ")")
      .trim(),
  }));

  it("finds the declarations (the pattern is not blind)", () => {
    expect(tokens.length).toBeGreaterThan(0);
  });

  it("gives every shadow of every token a blur radius of 0", () => {
    expect(tokens.filter(({ value }) => !isHardShadowList(value))).toEqual([]);
  });

  it("is named in DESIGN.md and has a row in the Colors.mdx Paper Shadows table", () => {
    expect(
      tokens.filter(({ name }) => !design.includes(`\`${name}\``)),
    ).toEqual([]);
    expect(
      tokens.filter(({ name }) => !colors.includes(`<code>${name}</code>`)),
    ).toEqual([]);
  });

  it("keeps each result underline token on its OUTCOME_TINT colour (#4071)", () => {
    // A stylesheet cannot import `OUTCOME_TINT`, so the tint is restated in each token.
    const expected = (["light", "dark"] as const).flatMap((ground) =>
      (["win", "draw", "loss"] as const).map((outcome) => ({
        name: `--shadow-paper-underline-${outcome}${ground === "dark" ? "-dark" : ""}`,
        value: `inset 0 -9px 0 0 ${OUTCOME_TINT[ground][outcome]}`,
      })),
    );
    expect(
      expected.map(({ name }) => ({
        name,
        value: tokens.find((token) => token.name === name)?.value ?? "",
      })),
    ).toEqual(expected);
  });

  it("states the real count in all three places", () => {
    expect(design).toContain(`The ${tokens.length} tokens above`);
    expect(design).toContain(`exactly the ${tokens.length} documented tokens`);
    expect(colors).toContain(`The ${tokens.length} tokens above`);
  });
});
