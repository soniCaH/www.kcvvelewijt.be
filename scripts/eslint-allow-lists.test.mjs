// Run with `pnpm test:doc-paths` (node:test, no dependencies).
//
// The allow lists kept as `ignores` arrays in the ESLint configs are held (#4053): the configs are loaded,
// their lists are found and compared with the pin `scripts/eslint-allow-lists.json`, and the ratchet reads the
// pin, so a path added to a list is red in this test and in `pnpm lint:ratchet`.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { gains, LISTS } from "./check-ratchet.mjs";
import {
  allowListsOf,
  configsOf,
  PIN,
  readAllowLists,
  SCOPE,
} from "./eslint-allow-lists.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const readJson = (file) =>
  JSON.parse(readFileSync(path.join(repoRoot, file), "utf8"));

const TESTS = ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}", "**/tests/**"];
const block = (rules, ignores) => ({
  files: ["src/**"],
  ignores,
  rules: Object.fromEntries(rules.map((rule) => [rule, "error"])),
});

// The workspaces of `pnpm-workspace.yaml` that have a `lint` script: `apps/*`, `packages/*`, a folder.
const lintedWorkspaces = () => {
  const globs = [
    ...readFileSync(path.join(repoRoot, "pnpm-workspace.yaml"), "utf8")
      .split("\n\n")[0]
      .matchAll(/^\s+- "(.+)"$/gmu),
  ].map(([, glob]) => glob);
  return globs
    .flatMap((glob) =>
      glob.endsWith("/*")
        ? readdirSync(path.join(repoRoot, glob.slice(0, -2))).map(
            (name) => `${glob.slice(0, -2)}/${name}`,
          )
        : [glob],
    )
    .filter((dir) => readJson(`${dir}/package.json`).scripts?.lint);
};

describe("an allow list in a config `ignores` is found", () => {
  it("lists the paths of every rule of a block, scope globs left out", () => {
    assert.deepEqual(
      allowListsOf("apps/web", [
        block(
          ["kcvv/b", "kcvv/a"],
          [...TESTS, "src/lib/one.ts", "**/src/two/**"],
        ),
      ]),
      {
        "apps/web: kcvv/a": ["**/src/two/**", "src/lib/one.ts"],
        "apps/web: kcvv/b": ["**/src/two/**", "src/lib/one.ts"],
      },
    );
  });

  it("joins the blocks of one rule and reads nested config arrays", () => {
    assert.deepEqual(
      allowListsOf("w", [
        [block(["kcvv/b", "kcvv/a"], ["x.ts"])],
        block(["kcvv/a"], ["y.ts", "x.ts"]),
      ]),
      { "w: kcvv/a": ["x.ts", "y.ts"], "w: kcvv/b": ["x.ts"] },
    );
  });

  it("holds an exempt story and a folder glob that is not a test scope", () => {
    assert.deepEqual(
      allowListsOf("w", [
        block(
          ["kcvv/a"],
          ["**/privacy/Privacy.stories.tsx", "**/src/tests/**", "**/lint/**"],
        ),
      ]),
      { "w: kcvv/a": ["**/privacy/Privacy.stories.tsx", "**/src/tests/**"] },
    );
    assert.equal(SCOPE.test("**/*.stories.{ts,tsx}"), true);
    assert.equal(SCOPE.test("src/tests/x.ts"), false);
    assert.equal(SCOPE.test("**/test/**"), true);
    assert.equal(SCOPE.test("**/test/e2e/**"), false);
  });

  it("gives an own rule a group with no path, and a rule of an ignores block, and no other rule", () => {
    assert.deepEqual(
      allowListsOf("w", [
        {
          files: ["a.ts"],
          rules: { "kcvv/own": "error", "core-rule": "error" },
        },
        block(["restricted"], TESTS),
      ]),
      { "w: kcvv/own": [], "w: restricted": [] },
    );
  });

  it("leaves a global ignore out, and a rule a block turns off", () => {
    assert.deepEqual(
      allowListsOf("w", [
        { ignores: ["dist/**", "src/generated.ts"] },
        {
          ignores: ["x.ts"],
          rules: { "kcvv/a": "off", "kcvv/b": 0, "kcvv/c": ["off"] },
        },
        { rules: { "kcvv/d": ["warn", {}] } },
      ]),
      { "w: kcvv/d": [] },
    );
  });

  it("refuses a negated ignore", () => {
    assert.throws(
      () => allowListsOf("w", [block(["kcvv/a"], ["!src/keep.ts"])]),
      /negated ignore "!src\/keep\.ts"/u,
    );
  });
});

describe("a path added to an allow list is red, a path removed is green", () => {
  // The ratchet reads the pin of a base config and of a head config.
  const ratchet = (baseConfig, headConfig) =>
    gains({
      format: "eslint-allow-list",
      baseText: JSON.stringify(allowListsOf("w", baseConfig)),
      headText: JSON.stringify(allowListsOf("w", headConfig)),
      baseGroups: {},
      headGroups: {},
    });
  const base = [
    block(["kcvv/a"], [...TESTS, "one.ts", "two.ts"]),
    block(["kcvv/b"], TESTS),
    { files: ["src/**"], rules: { "kcvv/c": "error" } },
  ];

  it("the same config and a shorter list pass", () => {
    assert.deepEqual(ratchet(base, base), []);
    assert.deepEqual(
      ratchet(base, [block(["kcvv/a"], ["one.ts"]), ...base.slice(1)]),
      [],
    );
    assert.deepEqual(ratchet(base, base.slice(1)), []);
  });

  it("a path added to a list fails, naming the group and the path", () => {
    assert.deepEqual(
      ratchet(base, [
        block(["kcvv/a"], ["one.ts", "two.ts", "new.ts"]),
        ...base.slice(1),
      ]),
      ["[w: kcvv/a] new.ts"],
    );
  });

  it("the first path of a rule that had none fails, in a block with a list and in a block with none", () => {
    assert.deepEqual(
      ratchet(base, [
        base[0],
        block(["kcvv/b"], [...TESTS, "first.ts"]),
        base[2],
      ]),
      ["[w: kcvv/b] first.ts"],
    );
    assert.deepEqual(
      ratchet(base, [base[0], base[1], block(["kcvv/c"], ["first.ts"])]),
      ["[w: kcvv/c] first.ts"],
    );
  });

  it("a rule that joins a block with a list does not hide a path added to it", () => {
    assert.deepEqual(
      ratchet(base, [
        block(["kcvv/a", "kcvv/new"], ["one.ts", "two.ts", "new.ts"]),
        ...base.slice(1),
      ]),
      ["[w: kcvv/a] new.ts"],
    );
  });

  it("the first path of a rule the config names and a package sets is red, a rule only a package sets is not pinned", () => {
    const external = [
      { files: ["src/**"], rules: { "no-unused-vars": "error" } },
    ];
    const named = `rules: { "no-unused-vars": "error" }`;
    const pin = (config, source) =>
      JSON.stringify(allowListsOf("w", config, source));
    const run = (baseConfig, headConfig, source) =>
      gains({
        format: "eslint-allow-list",
        baseText: pin(baseConfig, source),
        headText: pin(headConfig, source),
        baseGroups: {},
        headGroups: {},
      });
    const withPath = [
      {
        files: ["src/**"],
        ignores: ["src/x.ts"],
        rules: { "no-unused-vars": "error" },
      },
    ];
    assert.deepEqual(run(external, withPath, named), [
      "[w: no-unused-vars] src/x.ts",
    ]);
    assert.deepEqual(run(external, external, named), []);
    assert.deepEqual(allowListsOf("w", external, ""), {});
  });

  it("a rule the base did not have may start its list, split from a block or not", () => {
    assert.deepEqual(
      ratchet(base, [...base, block(["kcvv/new"], ["seed.ts"])]),
      [],
    );
  });
});

describe("the allow lists of the repo", () => {
  it("finds the config of every linted workspace", () => {
    const workspaces = lintedWorkspaces();
    assert.ok(workspaces.length >= 8);
    assert.deepEqual(
      workspaces.filter(
        (dir) => !configsOf().some((file) => path.dirname(file) === dir),
      ),
      [],
    );
  });

  it("the pin holds exactly what the configs list: a path added or removed in a config is a change of the pin", async () => {
    assert.deepEqual(
      await readAllowLists(),
      readJson(PIN),
      `Run \`node scripts/eslint-allow-lists.mjs --write\` after removing a path. A path that was added is red in the ratchet: ${LISTS} (docs/agents/module-borders.md → "Allow lists in a config").`,
    );
  });

  it("the ratchet reads the pin and lets the pin name its groups", () => {
    const list = readJson(LISTS).lists.find(({ file }) => file === PIN);
    assert.equal(list?.format, "eslint-allow-list");
    assert.deepEqual(list.groups, {});
  });

  it("the pin names groups", () => {
    assert.ok(Object.keys(readJson(PIN)).length > 0);
  });
});
