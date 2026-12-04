// Run with `pnpm test:doc-paths` (node:test, no dependencies beyond ESLint).
// Proves `kcvv/no-mock-own-module` (#3968) fires on a module this repo owns, passes on a third
// party, and is wired in every workspace that runs Vitest.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { noMockOwnModule } from "./no-mock-own-module.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const RULE_ID = "kcvv/no-mock-own-module";

const OWN = [
  'vi.mock("@/lib/analytics/track-event");',
  'vi.mock("@/lib/analytics/track-event", () => ({ trackEvent: vi.fn() }));',
  'vi.mock("./helper");',
  'vi.mock("../sanity/client");',
  'vi.mock("..");',
  'vi.mock("@kcvv/api-contract");',
  'vi.mock("@test-fixtures/match");',
  'vi.mock("/abs/path");',
  "vi.mock(`./helper`);",
  'vi.mock(import("./helper"));',
  'vi.doMock("@/lib/effect/runtime", () => ({}));',
  "vi.mock(`@/lib/repositories/${repo}.repository`);",
  "vi.mock(`./${name}`);",
  'vi.mock("./helper" as const);',
  'vi.mock("./helper" satisfies string);',
  'sb.mock(import("../src/lib/env/client.ts"), { spy: true });',
  'sb.mock("@/lib/env/client");',
  'vi.mock(\n  "@/lib/repositories/team.repository",\n  () => ({}),\n);',
];

const THIRD_PARTY = [
  'vi.mock("next/navigation");',
  'vi.mock("next/image", () => ({ default: () => null }));',
  'vi.mock("react");',
  'vi.mock("@sanity/client");',
  'vi.mock("@sanity/ui", () => ({}));',
  'vi.mock("@effect/platform");',
  'vi.mock("@phosphor-icons/react");',
  'vi.mock("yet-another-react-lightbox/plugins/zoom");',
  'vi.mock("node:fs");',
  'vi.mock(import("next/headers"));',
  "vi.mock(`next/${name}`);",
  'vi.mock("next/navigation" as const);',
  'sb.mock("next/navigation", { spy: true });',
  "vi.mock(`${base}/helper`);",
  'vi.doMock("server-only", () => ({}));',
  "vi.mock(variable);",
  'vi.fn("./helper");',
  'vi.importActual("./helper");',
  'other.mock("./helper");',
  'const message = "vi.mock(./helper)";',
];

// `apps/*`, `packages/*` and `scripts/sanity-ops` that have a Vitest `test` script.
const vitestWorkspaces = ["apps", "packages"]
  .flatMap((group) =>
    readdirSync(path.join(repoRoot, group)).map((name) =>
      path.join(group, name),
    ),
  )
  .concat("scripts/sanity-ops")
  .filter((workspace) => {
    try {
      const { scripts = {} } = JSON.parse(
        readFileSync(path.join(repoRoot, workspace, "package.json"), "utf8"),
      );
      return /\bvitest\b/.test(scripts.test ?? "");
    } catch {
      return false;
    }
  });

// One child process per workspace: the TypeScript parser keeps its `tsconfigRootDir` per process, and
// two workspace configs in one process fail to parse ("multiple candidate TSConfigRootDirs").
const LINT_IN_WORKSPACE = `
import { createRequire } from "node:module";
const [workspace, ruleId, ...sources] = process.argv.slice(1);
const { ESLint } = createRequire(workspace + "/package.json")("eslint");
const eslint = new ESLint({ cwd: workspace, ruleFilter: (rule) => rule.ruleId === ruleId });
const filePath = workspace + "/no-mock-own-module-fixture.test.ts";
const results = await Promise.all(sources.map((source) => eslint.lintText(source, { filePath })));
console.log(JSON.stringify(results.map(([{ messages }]) => messages.map(({ ruleId, fatal, message }) => ({ ruleId, fatal, message })))));
`;

// The messages of each source, linted with the workspace's own `eslint.config.mjs`.
const lintInWorkspace = (workspace, sources) =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        LINT_IN_WORKSPACE,
        path.join(repoRoot, workspace),
        RULE_ID,
        ...sources,
      ],
      { cwd: repoRoot, encoding: "utf8" },
    ),
  );

describe("kcvv/no-mock-own-module", () => {
  test("the Vitest workspaces are found", () => {
    assert.deepEqual(vitestWorkspaces.toSorted(), [
      "apps/api",
      "apps/web",
      "packages/api-contract",
      "packages/sanity-studio",
      "scripts/sanity-ops",
    ]);
  });

  vitestWorkspaces.forEach((workspace) => {
    describe(`in ${workspace}`, () => {
      test("fires on a module this repo owns", () => {
        const hits = lintInWorkspace(workspace, OWN);
        OWN.forEach((source, index) =>
          assert.deepEqual(
            hits[index].map(({ ruleId }) => ruleId),
            [RULE_ID],
            `${source} must be reported once: ${JSON.stringify(hits[index])}`,
          ),
        );
      });

      test("passes on a third party", () => {
        const hits = lintInWorkspace(workspace, THIRD_PARTY);
        THIRD_PARTY.forEach((source, index) =>
          assert.deepEqual(hits[index], [], `${source} must pass`),
        );
      });
    });
  });

  test("the message names the module, the call and the doc", async () => {
    const { Linter } = createRequire(import.meta.url)("eslint");
    const [message] = new Linter().verify('vi.doMock("./helper");', {
      plugins: { kcvv: { rules: { "no-mock-own-module": noMockOwnModule } } },
      rules: { [RULE_ID]: "error" },
    });
    assert.match(message.message, /vi\.doMock.*\.\/helper/);
    assert.match(message.message, /docs\/agents\/testing-ops\.md/);
  });
});
