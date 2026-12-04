/**
 * Proves the code rules of `eslint.config.mjs` (#3970, ledger rows R12, R14, R74, R97, R99, R105
 * and R112): the strict PSD id, the E2E skip, the server action, the table skin, the jersey seed,
 * the raw PSD shape and the staff "role". A selector that fails to parse fails silently, so each
 * bad sample must be reported and each good form must not be.
 */
import { join } from "node:path";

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
      'test.skip("no data", async () => {});',
      "test.fixme(true);",
      'test.describe.skip("x", () => {});',
    ],
    allowed: [
      'test.skip(viewport.width < 1024, "desktop-only");',
      'test("x", async () => {});',
    ],
    outOfScope: ["src/lib/fixture.ts"],
  },
  {
    rule: "kcvv/use-server-decodes-first",
    file: ACTION_FILE,
    violations: [
      '"use server";\nexport const a = async (p: P) => {\n  const x = p.offset;\n  return x;\n};',
      '"use server";\nexport async function a(p: P) {\n  return p;\n}',
    ],
    allowed: [
      '"use server";\nexport const a = async (p: P) => {\n  const d = decodeParams(p);\n  return d;\n};',
      '"use server";\nexport const a = async (p: P) => {\n  const { offset } = clamp(decodeParams(p));\n  return offset;\n};',
      '"use server";\nexport async function a(p: P) {\n  const d = S.decodeUnknownSync(Params)(p);\n  return d;\n}',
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
    ],
    allowed: [
      "const a: PsdId = 1;",
      "type B = PsdApi;",
      "const a = parsePsdId(x);",
    ],
  },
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

proveRuleCases(cases);
