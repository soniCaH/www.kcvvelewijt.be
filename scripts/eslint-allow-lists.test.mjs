// Run with `pnpm test:doc-paths` (node:test, no dependencies).
//
// The allow lists kept as `ignores` arrays in the ESLint configs are held (#4053): the configs are loaded,
// their lists are found and compared with the pin `scripts/eslint-allow-lists.json`, and the ratchet reads the
// pin, so a path added to a list is red in this test and in `pnpm lint:ratchet`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

describe("an allow list in a config `ignores` is found", () => {
  it("lists the paths of a rule block, scope globs left out", () => {
    assert.deepEqual(
      allowListsOf("apps/web", [
        block(["kcvv/a"], [...TESTS, "src/lib/one.ts", "**/src/two/**"]),
      ]),
      { "apps/web: kcvv/a": ["**/src/two/**", "src/lib/one.ts"] },
    );
  });

  it("joins the rules of a block, and the blocks of the same rules, and reads nested config arrays", () => {
    assert.deepEqual(
      allowListsOf("w", [
        [block(["kcvv/b", "kcvv/a"], ["x.ts"])],
        block(["kcvv/a", "kcvv/b"], ["y.ts", "x.ts"]),
      ]),
      { "w: kcvv/a, kcvv/b": ["x.ts", "y.ts"] },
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
  });

  it("leaves a global ignore and a block with only scope globs out", () => {
    assert.deepEqual(
      allowListsOf("w", [
        { ignores: ["dist/**", "src/generated.ts"] },
        { ignores: ["dist/**"], settings: {} },
        block(["kcvv/a"], TESTS),
        block(["kcvv/a"], undefined),
        { files: ["a.ts"], rules: { "kcvv/a": "error" } },
      ]),
      {},
    );
  });
});

describe("a path added to an allow list is red, a path removed is green", () => {
  const pin = { "apps/web: kcvv/a": ["one.ts", "two.ts"] };
  const compare = (base, head, baseGroups = { "apps/web: kcvv/a": "allow" }) =>
    gains({
      format: "eslint-allow-list",
      baseText: JSON.stringify(base),
      headText: JSON.stringify(head),
      baseGroups,
      headGroups: { "apps/web: kcvv/a": "allow", "apps/web: kcvv/b": "allow" },
    });

  it("the same list and a shorter list pass", () => {
    assert.deepEqual(compare(pin, pin), []);
    assert.deepEqual(compare(pin, { "apps/web: kcvv/a": ["one.ts"] }), []);
    assert.deepEqual(compare(pin, {}), []);
  });

  it("a path added to a list fails, naming the group and the path", () => {
    assert.deepEqual(
      compare(pin, { "apps/web: kcvv/a": ["one.ts", "two.ts", "three.ts"] }),
      ["[apps/web: kcvv/a] three.ts"],
    );
  });

  it("a rule the base did not declare may start its list, one it declared may not grow", () => {
    assert.deepEqual(
      compare(pin, { ...pin, "apps/web: kcvv/b": ["new.ts"] }),
      [],
    );
    assert.deepEqual(
      compare(
        pin,
        { ...pin, "apps/web: kcvv/b": ["new.ts"] },
        { "apps/web: kcvv/a": "allow", "apps/web: kcvv/b": "allow" },
      ),
      ["[apps/web: kcvv/b] new.ts"],
    );
  });

  it("a group the ratchet does not declare fails", () => {
    const [error, ...rest] = gains({
      format: "eslint-allow-list",
      baseText: JSON.stringify(pin),
      headText: JSON.stringify({ "apps/web: kcvv/c": ["x.ts"] }),
      baseGroups: {},
      headGroups: {},
    });
    assert.match(error, /the group is not declared/u);
    assert.deepEqual(rest, []);
  });
});

describe("the allow lists of the repo", () => {
  it("finds the configs of every workspace", () => {
    assert.equal(configsOf().length, 8);
  });

  it("the pin holds exactly what the configs list: a path added or removed in a config is a change of the pin", async () => {
    assert.deepEqual(
      await readAllowLists(),
      readJson(PIN),
      `Run \`node scripts/eslint-allow-lists.mjs --write\` after removing a path. A path that was added is red in the ratchet: ${LISTS} (docs/agents/module-borders.md → "Allow lists in a config").`,
    );
  });

  it("every group of the pin is declared as an allow list in the ratchet", () => {
    const list = readJson(LISTS).lists.find(({ file }) => file === PIN);
    assert.equal(list?.format, "eslint-allow-list");
    assert.deepEqual(
      Object.keys(readJson(PIN)).filter(
        (group) => list.groups[group] !== "allow",
      ),
      [],
    );
  });

  it("the pin is not empty", () => {
    assert.ok(Object.values(readJson(PIN)).flat().length > 40);
  });
});
