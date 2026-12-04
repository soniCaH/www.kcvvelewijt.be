// Run with `pnpm test:doc-paths` (node:test, no dependencies).
import assert from "node:assert/strict";
import { test } from "node:test";
import { locationBreaks, siblingBreaks } from "./check-modules.mjs";

const tree = { id: "t", dir: "apps/x/src", testOnlyModules: ["lint"] };
const mod = (source, ...imports) => ({
  source,
  dependencies: imports.map((resolved) => ({ resolved })),
});

test("a test outside tests/ is a location break, and says where it belongs", () => {
  const breaks = locationBreaks(tree, [
    "apps/x/src/a/a.test.ts",
    "apps/x/src/a/sub/deep.spec.tsx",
    "apps/x/src/root.test.ts",
  ]);
  assert.deepEqual(
    breaks.map(({ from, to }) => [from, to]),
    [
      ["apps/x/src/a/a.test.ts", "apps/x/src/a/tests/"],
      ["apps/x/src/a/sub/deep.spec.tsx", "apps/x/src/a/tests/"],
      ["apps/x/src/root.test.ts", "apps/x/src/tests/"],
    ],
  );
  assert.equal(breaks[0].rule.name, "t-test-location");
});

test("a test in <module>/tests/ or <tree>/tests/, and a file that is no test, are fine", () => {
  assert.deepEqual(
    locationBreaks(tree, [
      "apps/x/src/a/tests/a.test.ts",
      "apps/x/src/a/tests/sub/b.test.ts",
      "apps/x/src/tests/root.test.ts",
      "apps/x/src/a/a.ts",
      "apps/y/src/b/b.test.ts",
    ]),
    [],
  );
});

test("two modules that import each other are one sibling pair, the pair is sorted", () => {
  const breaks = siblingBreaks(tree, [
    mod("apps/x/src/b/b1.ts", "apps/x/src/a/a1.ts"),
    mod("apps/x/src/a/a2.ts", "apps/x/src/b/b2.ts"),
  ]);
  assert.deepEqual(
    breaks.map(({ from, to }) => [from, to]),
    [["apps/x/src/a", "apps/x/src/b"]],
  );
  assert.equal(breaks[0].rule.name, "t-sibling-modules");
});

test("a one-way import, the tree root, test code and a test-only module make no pair", () => {
  assert.deepEqual(
    siblingBreaks(tree, [
      mod("apps/x/src/a/a1.ts", "apps/x/src/b/b1.ts"),
      mod("apps/x/src/b/b1.ts", "apps/x/src/env.ts"),
      mod("apps/x/src/env.ts", "apps/x/src/a/a1.ts"),
      mod("apps/x/src/b/tests/b.test.ts", "apps/x/src/a/a1.ts"),
      mod("apps/x/src/b/b.test.ts", "apps/x/src/a/a1.ts"),
      mod("apps/x/src/lint/rule.ts", "apps/x/src/a/a1.ts"),
      mod("apps/x/src/a/a2.ts", "apps/x/src/lint/rule.ts"),
    ]),
    [],
  );
});
