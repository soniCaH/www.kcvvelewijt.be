// Run with `pnpm test:doc-paths` (node:test, no dependencies beyond ESLint).
// Proves `kcvv/no-process-env-write` (R129) and `kcvv/no-test-timeout` (R16), both #4008: each fires on a
// known-bad sample, passes on the good one, and is wired in every workspace that runs Vitest. And
// `kcvv/no-mock-sanity-client` (#4126), wired in `apps/web` only.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  noMockSanityClient,
  noProcessEnvWrite,
  noTestTimeout,
} from "./test-rules.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const ENV_WRITES = [
  'process.env.X = "1";',
  'process.env["X"] = "1";',
  "process.env[name] = value;",
  "delete process.env.X;",
  'delete process.env["X"];',
  'process.env.X += "a";',
  'process.env.X ??= "a";',
  "process.env.N++;",
  "process.env = {};",
  'globalThis.process.env.X = "1";',
  'global.process.env.X = "1";',
  'process["env"].X = "1";',
  'process["env"]["X"] = "1";',
  'globalThis["process"].env.X = "1";',
  'delete process["env"].X;',
  'Reflect.set(process.env, "X", "1");',
  'Reflect.deleteProperty(process.env, "X");',
  'Reflect.defineProperty(process.env, "X", { value: "1" });',
  '({ TZ: process.env.TZ } = { TZ: "UTC" });',
  '({ X: process.env["X"] } = source);',
  '[process.env.A, process.env.B] = ["1", "2"];',
  "({ ...process.env.REST } = source);",
  '({ TZ: process.env.TZ = "UTC" } = source);',
  "[, ...process.env.TAIL] = list;",
  'Object.assign(process.env, { X: "1" });',
  'Object.defineProperty(process.env, "X", { value: "1" });',
  'beforeEach(() => { process.env.TZ = "UTC"; });',
  "if (saved === undefined) delete process.env.TZ;",
];

const ENV_GOOD = [
  'vi.stubEnv("X", "1");',
  'vi.stubEnv("X", undefined);',
  "afterEach(() => { vi.unstubAllEnvs(); });",
  "const a = process.env.X;",
  "const { PATH } = process.env;",
  'const env = { ...process.env, CI: "1" };',
  'spawnSync("ls", { env: { ...process.env, CI: "1" } });',
  'const env = { X: "1" }; env.X = "2"; delete env.X;',
  'const other = { env: {} }; other.env.X = "1";',
  'Object.assign(target, { X: "1" });',
  'Reflect.set(target, "X", "1");',
  "const { TZ } = process.env;",
  "const { TZ: zone = 'UTC', ...rest } = process.env;",
  "let a; ({ a } = process.env);",
  "[a, b] = [process.env.A, process.env.B];",
  "hasOwnProperty.call(process.env, 'X');",
  "Object.hasOwn(process.env, 'X');",
  "toString.call(Object, process.env);",
  "constructor.assign(process.env);",
  'const a = process["env"].X;',
  'const other = { process: { env: {} } }; other.process.env.X = "1";',
];

const TIMEOUTS = [
  'it("x", () => {}, 10_000);',
  'test("x", async () => {}, 60_000);',
  'it.skip("x", () => {}, 1000);',
  'it.each(rows)("x", () => {}, 1000);',
  'it.concurrent.each(rows)("x", () => {}, 1000);',
  'it("x", { timeout: 10_000 }, () => {});',
  'it("x", { "timeout": 10_000 }, () => {});',
  'describe("x", () => {}, 5000);',
  "beforeAll(async () => {}, 60_000);",
  "const TIMEOUT = 60_000; beforeEach(() => {}, TIMEOUT);",
  "const TIMEOUT = 60 * 1000; it('x', () => {}, TIMEOUT);",
  "const MS = 1000; const SLOW = MS * 5; it('x', () => {}, SLOW);",
  "it('x', runCase, 10_000);",
  "it('x', { timeout: 10_000 }, runCase);",
  "test.describe.configure({ timeout: 60_000 });",
  "it.each`a|b`('x', () => {}, 60_000);",
  "it.each`\n a | b\n ${1} | ${2}\n`('x', () => {}, 60_000);",
  "test['setTimeout'](60_000);",
  "test['slow']();",
  "testInfo['setTimeout'](60_000);",
  "test['describe']['configure']({ timeout: 60_000 });",
  "const options = { timeout: 10_000 }; it('x', options, () => {});",
  "const options = { timeout: 10_000 }; const same = options; it('x', same, () => {});",
  "const options = { 'timeout': 10_000 }; it('x', options, runCase);",
  "const options = { timeout: 10_000 }; test.describe.configure(options);",
  "const options = { timeout: 10_000 }; beforeAll(() => {}, options);",
  "testInfo.setTimeout(60_000);",
  "test.info().setTimeout(60_000);",
  "testInfo.slow();",
  "test.step('x', async () => {}, { timeout: 5000 });",
  "afterEach(() => {}, 1000);",
  "afterAll(() => {}, 1000);",
  "test.setTimeout(60_000);",
  "test.slow();",
  "vi.setConfig({ testTimeout: 1000 });",
  "jest.setTimeout(1000);",
  "export default { test: { testTimeout: 30_000 } };",
  "export default { test: { hookTimeout: 30_000 } };",
  'export default { test: { "teardownTimeout": 30_000 } };',
];

const TIMEOUT_GOOD = [
  'it("x", () => {});',
  'it("x", async () => {});',
  'it("x", { retry: 2 }, () => {});',
  'it("x", { retry: 2 }, runCase);',
  'it("x", runCase);',
  "it('x', () => {}, undefined);",
  "it.each(rows)('x', runCase);",
  "it.each`a|b`('x', () => {});",
  "test['describe']['configure']({ mode: 'serial' });",
  "const options = { retry: 2 }; it('x', options, () => {});",
  "const options = { ...base }; it('x', options, () => {});",
  "const options = make(); it('x', options, () => {});",
  "import { options } from './options'; it('x', options, () => {});",
  "const options = { timeout: 10_000 }; it('x', () => {}); options.timeout;",
  "test.step('x', async () => {}, { box: true });",
  "test.describe.configure({ mode: 'serial' });",
  "bench('x', () => {}, { iterations: 100 });",
  "const run = () => {}; it('x', run);",
  "const tag = 'slow'; it('x', { tag }, () => {});",
  'test("x", { tag: "@slow" }, async () => {});',
  'it.each(rows)("x", () => {});',
  'describe("x", () => {});',
  "beforeAll(async () => {});",
  "afterEach(() => { vi.useRealTimers(); });",
  // An assertion's own wait is not the test's timeout.
  "await expect(page).toHaveURL(/x/, { timeout: 15_000 });",
  "setTimeout(() => {}, 1000);",
  "window.setTimeout(() => {}, 1000);",
  "const options = { timeout: 5 };",
  "const timeoutMs = 1000;",
  "export default { test: { environment: 'node' } };",
];

const SANITY_CLIENT_MOCKS = [
  'vi.mock("@sanity/client");',
  'vi.mock("@sanity/client", () => ({ createClient: () => client }));',
  'vi.doMock("@sanity/client", () => ({}));',
  "vi.mock(`@sanity/client`);",
  'vi.mock(import("@sanity/client"));',
  'vi.mock("@sanity/client" as const);',
  'vi.mock("@sanity/client", async (importOriginal) => ({ ...(await importOriginal()) }));',
  'vi.mock(\n  "@sanity/client",\n  () => ({}),\n);',
];

const SANITY_CLIENT_GOOD = [
  'vi.mock("next/headers");',
  'vi.mock("next/cache", () => ({}));',
  'vi.mock("@sanity/image-url");',
  'vi.mock("@sanity/client-extra");',
  'import { createClient } from "@sanity/client";',
  'const mod = await import("@sanity/client");',
  "vi.mock(name);",
  'sb.mock("@sanity/client");',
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
const [workspace, file, ruleId, ...sources] = process.argv.slice(1);
const { ESLint } = createRequire(workspace + "/package.json")("eslint");
const eslint = new ESLint({ cwd: workspace, ruleFilter: (rule) => rule.ruleId === ruleId });
const filePath = workspace + "/" + file;
const results = await Promise.all(sources.map((source) => eslint.lintText(source, { filePath })));
console.log(JSON.stringify(results.map(([{ messages }]) => messages.map(({ ruleId, fatal, message }) => ({ ruleId, fatal, message })))));
`;

// The messages of each source, linted with the workspace's own `eslint.config.mjs` as `file` of it.
const lintInWorkspace = (workspace, file, ruleId, sources) =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        LINT_IN_WORKSPACE,
        path.join(repoRoot, workspace),
        file,
        ruleId,
        ...sources,
      ],
      { cwd: repoRoot, encoding: "utf8" },
    ),
  );

const proveRule = ({
  ruleId,
  file,
  bad,
  good,
  workspaces = vitestWorkspaces,
}) =>
  workspaces.forEach((workspace) => {
    describe(`${ruleId} in ${workspace}`, () => {
      test("fires on a known-bad sample", () => {
        const hits = lintInWorkspace(workspace, file, ruleId, bad);
        bad.forEach((source, index) =>
          assert.deepEqual(
            hits[index].map(({ ruleId: id }) => id),
            [ruleId],
            `${source} must be reported once: ${JSON.stringify(hits[index])}`,
          ),
        );
      });

      test("passes on the good sample", () => {
        const hits = lintInWorkspace(workspace, file, ruleId, good);
        good.forEach((source, index) =>
          assert.deepEqual(hits[index], [], `${source} must pass`),
        );
      });
    });
  });

describe("the Vitest workspaces", () => {
  test("are found", () => {
    assert.deepEqual(vitestWorkspaces.toSorted(), [
      "apps/api",
      "apps/web",
      "packages/api-contract",
      "packages/sanity-studio",
      "scripts/sanity-ops",
    ]);
  });
});

proveRule({
  ruleId: "kcvv/no-process-env-write",
  file: "src/test-rules-fixture.test.ts",
  bad: ENV_WRITES,
  good: ENV_GOOD,
});

// A file a test imports is a test file too: the `test/` and `tests/` folders are read like `*.test.ts`.
proveRule({
  ruleId: "kcvv/no-process-env-write",
  file: "tests/test-rules-fixture.ts",
  bad: ENV_WRITES.slice(0, 3),
  good: ENV_GOOD.slice(0, 3),
});

proveRule({
  ruleId: "kcvv/no-test-timeout",
  file: "src/test-rules-fixture.test.ts",
  bad: TIMEOUTS,
  good: TIMEOUT_GOOD,
});

// Only `apps/web` reads Sanity through `SanityService`, so only it carries the rule (#4126).
proveRule({
  ruleId: "kcvv/no-mock-sanity-client",
  file: "src/test-rules-fixture.test.ts",
  workspaces: ["apps/web"],
  bad: SANITY_CLIENT_MOCKS,
  good: SANITY_CLIENT_GOOD,
});

describe("kcvv/no-mock-sanity-client allow list", () => {
  test("the one test of the real layer is left alone, its neighbour is not", () => {
    const sample = ['vi.mock("@sanity/client", () => ({}));'];
    const [[listed], [unlisted]] = [
      "src/lib/sanity/tests/sanity-service.test.ts",
      "src/lib/sanity/tests/other.test.ts",
    ].map((file) =>
      lintInWorkspace("apps/web", file, "kcvv/no-mock-sanity-client", sample),
    );
    assert.deepEqual(listed, []);
    assert.equal(unlisted.length, 1);
  });
});

describe("kcvv/no-test-timeout allow list", () => {
  test("a file on the allow list is left alone, its neighbour is not", () => {
    const sample = ['it("x", () => {}, 10_000);'];
    const [[listed], [unlisted]] = [
      "test/hooks/pre-commit.test.ts",
      "test/hooks/other.test.ts",
    ].map((file) =>
      lintInWorkspace("apps/web", file, "kcvv/no-test-timeout", sample),
    );
    assert.deepEqual(listed, []);
    assert.equal(unlisted.length, 1);
  });
});

describe("the messages", () => {
  const { Linter } = createRequire(import.meta.url)("eslint");
  const messageOf = (id, rule, source) =>
    new Linter().verify(source, {
      plugins: { kcvv: { rules: { [id]: rule } } },
      rules: { [`kcvv/${id}`]: "error" },
    })[0].message;

  test("the env message names vi.stubEnv and the doc", () => {
    const message = messageOf(
      "no-process-env-write",
      noProcessEnvWrite,
      'process.env.X = "1";',
    );
    assert.match(message, /vi\.stubEnv/);
    assert.match(message, /vi\.unstubAllEnvs/);
    assert.match(message, /apps\/web\/CLAUDE\.md/);
  });

  test("the Sanity client message names the loader test and the doc", () => {
    const message = messageOf(
      "no-mock-sanity-client",
      noMockSanityClient,
      'vi.mock("@sanity/client");',
    );
    assert.match(message, /SanityService\.layerTest/);
    assert.match(message, /ManagedRuntime/);
    assert.match(message, /apps\/web\/CLAUDE\.md/);
  });

  test("the timeout message names the fix and the allow list", () => {
    const message = messageOf(
      "no-test-timeout",
      noTestTimeout,
      'it("x", () => {}, 10_000);',
    );
    assert.match(message, /Never raise a test's timeout/);
    assert.match(message, /allow list/);
  });
});
