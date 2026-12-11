/**
 * Proves the code rules of `eslint.config.mjs` (#3970, ledger rows R12, R14, R74, R97, R99, R105
 * and R112; R15 from #4008): the strict PSD id, the E2E skip, the E2E geometry, the server action,
 * the table skin, the jersey seed, the raw PSD shape and the staff "role". A selector that fails to parse fails silently, so each
 * bad sample must be reported and each good form must not be.
 */
import { join } from "node:path";

import { noDomainWordCases } from "../../../../scripts/no-game-identifier-rule.mjs";
import { noLegacyNameCases } from "../../../../scripts/no-legacy-name-rule.mjs";
import { proveRuleCases, webDir, type RuleCase } from "./eslint-rule-harness";

const FILE = "src/components/fixture.tsx";
const ACTION_FILE = "src/app/fixture/actions.ts";

const cases: RuleCase[] = [
  {
    rule: "kcvv/no-parse-int",
    file: "src/app/fixture/page.tsx",
    violations: [
      "const a = parseInt(id, 10);",
      "const a = Number.parseInt(id, 10);",
    ],
    allowed: ["const a = parsePsdId(id);", "const a = Number(id);"],
    outOfScope: ["src/lib/fixture.ts", "src/app/fixture/page.test.tsx"],
  },
  {
    rule: "kcvv/no-e2e-data-skip",
    file: "test/e2e/fixture.spec.ts",
    violations: [
      'test.skip(articles.length === 0, "no articles");',
      'test.skip(!viewportWidth, "no width");',
      'test.skip(browserVersion < 120, "old browser");',
      'test.skip("no data", async () => {});',
      "test.fixme(true);",
      'test.describe.skip("x", () => {});',
    ],
    allowed: [
      'test.skip(viewport.width < 1024, "desktop-only");',
      'test.skip(viewport!.width < 1024, "desktop-only");',
      'test.skip(isMobile, "desktop-only");',
      'test.skip(!isMobile, "mobile-only");',
      'test.skip(browserName === "webkit", "no hover");',
      'test("x", async () => {});',
    ],
    outOfScope: ["src/lib/fixture.ts"],
  },
  {
    rule: "kcvv/no-e2e-geometry",
    file: "test/e2e/fixture.spec.ts",
    violations: [
      "const box = await locator.boundingBox();",
      "const box = await page.locator('h1').boundingBox();",
      "const r = el.getBoundingClientRect();",
      "const y = await page.evaluate(() => window.scrollY);",
      "const x = window.scrollX;",
      "const y = document.documentElement.scrollTop;",
      "const w = document.documentElement.scrollWidth;",
      "const h = el.scrollHeight;",
      "const top = el.offsetTop;",
      "const w = el.offsetWidth;",
      "const w = el.clientWidth;",
      "const w = window.innerWidth;",
      "const h = window.innerHeight;",
      "const y = window.pageYOffset;",
      "const at = document.elementFromPoint(10, 10);",
      "const y = await page.evaluate(() => scrollY);",
      "const x = await page.evaluate(() => scrollX);",
      "const w = await page.evaluate(() => innerWidth);",
      "const { innerWidth } = window;",
      'await expect(row).toHaveCSS("padding-inline-start", "0px");',
      'await expect(row).toHaveCSS("padding-block", "0px");',
      'await expect(row).toHaveCSS("margin-inline-end", "0px");',
      'await expect(row).toHaveCSS("column-gap", "8px");',
      'await expect(row).toHaveCSS("row-gap", "8px");',
      'await expect(row).toHaveCSS("inline-size", "8px");',
      'await expect(row).toHaveCSS("scroll-margin-top", "8px");',
      "const h = await el.evaluate((node) => getComputedStyle(node).height);",
      "const h = window.getComputedStyle(node).height;",
      "const w = getComputedStyle(node).minWidth;",
      "const p = getComputedStyle(node).paddingInlineStart;",
      "const g = getComputedStyle(node).columnGap;",
      "const g = getComputedStyle(node).gap;",
      'const t = getComputedStyle(node)["top"];',
      'const h = getComputedStyle(node).getPropertyValue("height");',
      'const h = window.getComputedStyle(node).getPropertyValue("padding-inline-start");',
      "const { scrollY: y } = window;",
      "const { innerWidth, innerHeight } = await page.evaluate(() => window);",
      "const y = pageYOffset;",
      'await expect(prev).toHaveCSS("height", "44px");',
      'await expect(prev).toHaveCSS("min-width", "44px");',
      'await expect(header).toHaveCSS("top", "0px");',
      "await expect(header).toHaveCSS(`margin-left`, '0px');",
    ],
    allowed: [
      "await expect(row).toBeVisible();",
      "await expect(row).toBeInViewport();",
      "await expect(html).toHaveClass(/show--preferences/);",
      'await expect(el).toHaveCSS("overflow-x", "clip");',
      'await expect(el).toHaveCSS("position", "sticky");',
      "const filter = await el.evaluate((node) => getComputedStyle(node).filter);",
      "const size = page.viewportSize();",
      "await page.setViewportSize({ width: 400, height: 900 });",
      "const box = { height: 1 }; const h = box.height;",
      "const point = { scrollY: 1, innerWidth: 2 };",
      'await expect(row).toHaveCSS("column-count", "2");',
      "const p = getComputedStyle(node).position;",
      "const p = getComputedStyle(node).overflowX;",
      "const p = getComputedStyle(node).display;",
      'const p = getComputedStyle(node).getPropertyValue("--ink");',
      'const p = getComputedStyle(node).getPropertyValue("overflow-x");',
      "const h = obj.height;",
      "const h = style.height;",
      "const h = getStyle(node).height;",
      "const h = getComputedStyles(node).height;",
      "const innerWidthLabel = 'x';",
      "const a = img.naturalWidth;",
      "const ok = el.checkVisibility({ visibilityProperty: true });",
    ],
    outOfScope: ["src/lib/fixture.ts"],
  },
  {
    rule: "kcvv/use-server-decodes-first",
    file: ACTION_FILE,
    violations: [
      '"use server";\nexport const a = async (p: P) => {\n  const x = p.offset;\n  return x;\n};',
      '"use server";\nexport async function a(p: P) {\n  return p;\n}',
      // A decoder inside a nested function never runs.
      '"use server";\nexport const a = async (p: P) => {\n  const later = () => decodeParams(p);\n  return later;\n};',
      '"use server";\nexport const a = async (p: P) => {\n  const d = [p].map(() => decodeParams(p));\n  return d;\n};',
      // `decodeURIComponent` decodes a URL, not the argument.
      '"use server";\nexport const a = async (p: P) => {\n  decodeURIComponent("x");\n  return p;\n};',
      // A concise body is its own first line.
      '"use server";\nexport const a = async (p: P) => repo.delete(p.id);',
      '"use server";\nexport const a = async function (p: P) {\n  return repo.delete(p.id);\n};',
      // Wrapped in one call, or two.
      '"use server";\nexport const a = withAuth(async (p: P) => {\n  return repo.delete(p.id);\n});',
      '"use server";\nexport const a = withAuth(async (p: P) => repo.delete(p.id));',
      '"use server";\nexport const a = withLog(withAuth(async (p: P) => {\n  return repo.delete(p.id);\n}));',
    ],
    allowed: [
      '"use server";\nexport const a = async (p: P) => {\n  const d = decodeParams(p);\n  return d;\n};',
      '"use server";\nexport const a = async (p: P) => {\n  const { offset } = clamp(decodeParams(p));\n  return offset;\n};',
      '"use server";\nexport async function a(p: P) {\n  const d = S.decodeUnknownSync(Params)(p);\n  return d;\n}',
      '"use server";\nexport const a = async (p: P) => repo.delete(decodeParams(p).id);',
      '"use server";\nexport const a = withAuth(async (p: P) => {\n  const d = decodeParams(p);\n  return d;\n});',
      '"use server";\nexport const a = async function (p: P) {\n  const d = decodeParams(p);\n  return d;\n};',
      // No parameter, nothing to decode.
      '"use server";\nexport const a = async () => {\n  return repo.list();\n};',
      '"use server";\nexport async function a() {\n  return repo.list();\n}',
      '"use server";\nexport const a = withAuth(async () => repo.list());',
      "export const a = async (p: P) => {\n  return p;\n};",
      '"use client";\nexport const a = (p: P) => {\n  return p;\n};',
    ],
    outOfScope: ["src/app/fixture/actions.test.ts"],
  },
  {
    rule: "kcvv/no-table-element",
    file: FILE,
    violations: ["const a = <table><tbody /></table>;"],
    allowed: ['const a = <div role="table" />;'],
    exempt: [
      "src/components/team/StandingsTable/StandingsTable.tsx",
      "src/components/article/blocks/HtmlTableBlock/HtmlTableBlock.tsx",
    ],
  },
  {
    rule: "kcvv/no-free-jersey-seed",
    file: FILE,
    violations: [
      'const a = <JerseyIllustration seed="abc" />;',
      "const a = <JerseyIllustration seed={id} />;",
      "const a = <JerseyIllustration seed={`x-${id}`} />;",
      "const a = <JerseyIllustration seed={makeSeed({ id })} />;",
    ],
    allowed: [
      "const a = <JerseyIllustration seed={playerFigureSeed({ id })} />;",
      'const a = <Other seed="x" />;',
    ],
    exempt: [
      "src/components/design-system/JerseyIllustration/JerseyIllustration.vocabulary.stories.tsx",
    ],
  },
  {
    rule: "kcvv/no-raw-psd-shape",
    file: "src/lib/fixture.ts",
    violations: [
      "type A = PsdMatch;",
      "const a: PsdMember[] = [];",
      'import type { PsdTeam } from "x";',
      "type A = PsdIdentity;",
      "type A = PsdIdList;",
    ],
    allowed: [
      "const a: PsdId = 1;",
      "type B = PsdApi;",
      "const a = parsePsdId(x);",
    ],
  },
  {
    rule: "kcvv/no-function-expression",
    file: "src/lib/fixture.ts",
    violations: [
      "const a = cache(async function () { return 1; });",
      "const a = cache(async function load(slug) { return slug; });",
      "const A = forwardRef(function A(props, ref) { return props; });",
      "const f = function () { return 1; };",
      "const o = { a: function () { return 1; } };",
      "class A { b = function () { return 1; }; }",
      "const f = function () { return () => 1; };",
      // A property or a key named `arguments` is not the `arguments` object.
      "const f = function () { return call.arguments.length; };",
      "const f = function () { return { arguments: 1 }; };",
      "const f = function () { return call?.arguments; };",
    ],
    allowed: [
      "const a = cache(async () => 1);",
      "const f = function () { return this.x; };",
      "const f = function () { return () => this.x; };",
      "const f = function () { return arguments.length; };",
      "const f = function () { return [...arguments]; };",
      "const f = function () { return call(arguments); };",
      "const f = function* () { yield 1; };",
      "const o = { a() { return 1; } };",
      "const o = { get a() { return 1; }, set a(v) {} };",
      "class A { b() { return 1; } static c() { return 2; } get d() { return 3; } }",
      "const f = () => 1;",
    ],
    counts: [
      [
        "const f = function () { return 1; };\nconst g = function () { return arguments.length; };\nconst h = function () { return 2; };",
        2,
      ],
    ],
  },
  // Tests, stories and the Storybook config are read too.
  ...[
    "src/lib/fixture.test.ts",
    "src/components/fixture.stories.tsx",
    ".storybook/fixture.ts",
  ].map((file) => ({
    rule: "kcvv/no-function-expression",
    file,
    violations: ["const f = function () { return 1; };"],
    allowed: ["const f = function () { return this.x; };"],
  })),
  {
    // The rule lives in `packages/sanity-schemas`: the staff schemas are there, and no other
    // workspace lints them. The fixture is run here, with that workspace's own config.
    rule: "kcvv/no-staff-position-field",
    cwd: join(webDir, "..", "..", "packages", "sanity-schemas"),
    file: "src/staffMember.ts",
    violations: [
      'const f = defineField({ name: "positionTitle", type: "string" });',
      'const f = defineField({ name: "position", type: "string" });',
    ],
    allowed: [
      'const f = defineField({ name: "role", type: "string" });',
      'const f = defineField({ title: "position", type: "string" });',
    ],
    outOfScope: ["src/player.ts"],
  },
];

// R109 (#4005): no identifier holds "footbalisto"; a test is read too.
proveRuleCases([
  ...cases,
  ...noLegacyNameCases({ cwd: webDir, file: "src/lib/fixture.ts", jsx: true }),
  // R106 (#4006): the domain word is Match; a test is read too.
  ...noDomainWordCases({
    cwd: webDir,
    file: "src/lib/fixture.ts",
    jsx: true,
  }),
]);
