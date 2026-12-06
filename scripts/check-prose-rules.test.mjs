// Run with `pnpm test:doc-paths` (node:test, no dependencies).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { listTracked } from "./check-doc-paths.mjs";
import {
  LEDGER,
  checkTargetError,
  parseLedger,
  parseState,
  validateLedger,
} from "./check-prose-rules.mjs";

const files = {
  "apps/web/eslint.config.mjs": `
    const kcvvPlugin = { rules: {
      "no-let": builtinRules.get("no-restricted-syntax"),
      "use-client-exports": useClientExports,
      "never-on": builtinRules.get("no-restricted-syntax"),
    } };
    const configs = [
      { rules: { "no-console": "error", "no-var": 0, "no-eval": "off" } },
      { rules: { "no-restricted-syntax": [
        "error",
        { selector: "x" },
      ] } },
      { rules: { "kcvv/no-let": ["error", { selector: "x" }], "kcvv/use-client-exports": "error" } },
      { rules: { "kcvv/unregistered": "error", "kcvv/never-off": "off" } },
    ];
  `,
  "apps/api/eslint.config.mjs": `
    import { EFFECT_PLUGIN_RULES, block } from "../../scripts/shared-rules.mjs";
    import { gone } from "../../scripts/not-tracked.mjs";
    const kcvvPlugin = { rules: { ...EFFECT_PLUGIN_RULES } };
    const configs = [block];
  `,
  "scripts/shared-rules.mjs": `
    export const EFFECT_PLUGIN_RULES = { "no-shared": sharedRule };
    export const block = { rules: { "kcvv/no-shared": ["error"] } };
  `,
  ".dependency-cruiser.cjs": "module.exports = {}",
  "apps/web/test/a.test.ts": `
    describe("the suite", () => {
      it("every story carries vr", () => {});
      it(
        "a name on its own line",
        () => {},
      );
      it.skip("a skipped one", () => {});
      it.todo("a todo one");
      test('single quoted', () => {});
    });
    const note = "it(\\"only in a string\\") is not a test";
  `,
};
const context = {
  tracked: Object.keys(files),
  readFile: (file) => files[file],
  loadDepcruiseRules: () => [
    { name: "no-circular", severity: "error" },
    { name: "app-not-to-app", severity: "warn" },
    { name: "package-through-exports-api-contract", severity: "error" },
    { name: "switched-off", severity: "ignore" },
  ],
};
const ledger = (...rows) =>
  [
    "## Rows",
    "",
    "<!-- prettier-ignore -->",
    "| # | Rule | Source | State |",
    "| --- | --- | --- | --- |",
    ...rows,
  ].join("\n");

test("parseState accepts the four states and nothing else", () => {
  assert.deepEqual(parseState("check: kcvv/no-let"), {
    kind: "check",
    payload: "kcvv/no-let",
  });
  assert.deepEqual(parseState("ticket: #3969"), {
    kind: "ticket",
    payload: "#3969",
  });
  assert.equal(
    parseState("cannot check: needs data flow").kind,
    "cannot check",
  );
  assert.equal(parseState("dropped: #3959 R40").kind, "dropped");
  for (const bad of [
    "",
    "check:",
    "check: ",
    "ticket: 3969",
    "ticket: #abc",
    "todo",
    "ticket #3969",
  ]) {
    assert.equal(parseState(bad), null, bad);
  }
});

const errorsOf = (...rows) => validateLedger(ledger(...rows), context).errors;

test("parseLedger keeps an escaped pipe inside its cell", () => {
  const { rows, errors } = parseLedger(
    ledger("| R01 | bg-(white\\|black) | `a.md:1` | ticket: #1 |"),
  );
  assert.deepEqual(errors, []);
  assert.equal(rows[0].cells.length, 4);
  assert.equal(rows[0].cells[1], "bg-(white\\|black)");
});

test("parseLedger reads a row with loose spacing and reports a line it cannot read", () => {
  const { rows, errors } = parseLedger(
    ledger(
      "|R01 | a | `x` | ticket: #1 |",
      "|  R02 | b | `x` | ticket: #1 |",
      "  | R03 | c | `x` | ticket: #1 |",
      "| R04 | d | `x` | ticket: #1 | extra |",
      "| R05 | e | `x` |",
      "| not-an-id | f | `x` | ticket: #1 |",
      "R06 | g | `x` | ticket: #1 |",
    ),
  );
  assert.deepEqual(
    rows.map((row) => row.id),
    ["R01", "R02", "R03"],
  );
  assert.equal(errors.length, 4);
  assert.match(errors[0], /^R04 \(line \d+\): wrong cell count \(5, want 4/);
  assert.match(errors[1], /^R05 .*wrong cell count \(3, want 4/);
  assert.match(errors[2], /first cell "not-an-id" is not a row id/);
  assert.match(errors[3], /not a table row/);
});

test("a one-line HTML comment under Rows is skipped and an unclosed one is an error", () => {
  const { rows, errors } = parseLedger(
    ledger(
      "| R01 | a | `x` | ticket: #1 |",
      "<!-- a note -->",
      "<!-- unclosed",
    ),
  );
  assert.equal(rows.length, 1);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /not a table row: <!-- unclosed/);
});

test("a ledger with no Rows section fails", () => {
  assert.match(validateLedger("# x", context).errors[0], /## Rows/);
});

test("checkTargetError resolves an ESLint rule id that is switched on", () => {
  for (const id of [
    "no-console",
    "no-restricted-syntax",
    "kcvv/no-let",
    "kcvv/use-client-exports",
  ]) {
    assert.equal(checkTargetError(id, context), null, id);
  }
});

test("checkTargetError rejects a string that is not a rule id that is switched on", () => {
  for (const id of [
    "error",
    "off",
    "kcvv/error",
    "kcvv/no-restricted-syntax",
    "kcvv/never-on",
    "kcvv/never-off",
    "kcvv/unregistered",
    "no-var",
    "no-eval",
    "ghost",
  ]) {
    assert.match(checkTargetError(id, context), /ESLint/, id);
  }
});

test("checkTargetError resolves a test that is not skipped", () => {
  for (const name of [
    "every story carries vr",
    "a name on its own line",
    "single quoted",
    "the suite",
  ]) {
    assert.equal(
      checkTargetError(`apps/web/test/a.test.ts::${name}`, context),
      null,
      name,
    );
  }
});

test("checkTargetError rejects a test that does not exist", () => {
  for (const name of [
    "no such test",
    "a skipped one",
    "a todo one",
    "only in a string",
    "",
  ]) {
    assert.match(
      checkTargetError(`apps/web/test/a.test.ts::${name}`, context),
      /no test named/,
      name,
    );
  }
  assert.match(
    checkTargetError("apps/web/test/gone.test.ts::x", context),
    /not a tracked file/,
  );
  assert.match(
    checkTargetError("apps/web/eslint.config.mjs::no-console", context),
    /not a test file/,
  );
});

test("checkTargetError reads the tracked modules a config imports", () => {
  assert.equal(checkTargetError("kcvv/no-shared", context), null);
  // The module is not a config: a rule that only a module holds, with no config importing it, is not defined.
  assert.match(
    checkTargetError("kcvv/no-shared", {
      ...context,
      tracked: context.tracked.filter(
        (file) => file !== "apps/api/eslint.config.mjs",
      ),
    }),
    /no tracked ESLint config/,
  );
  // An export the config never names is not switched on by it: the plugin registers the rule, nothing enables it.
  assert.match(
    checkTargetError("kcvv/no-shared", {
      ...context,
      readFile: (file) =>
        file === "apps/api/eslint.config.mjs"
          ? files[file].replace(", block }", " }").replace("[block]", "[]")
          : files[file],
    }),
    /no tracked ESLint config/,
  );
});

test("checkTargetError resolves a dependency-cruiser rule the root config names", () => {
  assert.equal(checkTargetError("depcruise/no-circular", context), null);
  assert.equal(checkTargetError("depcruise/app-not-to-app", context), null);
  assert.equal(
    checkTargetError("depcruise/package-through-exports-api-contract", context),
    null,
  );
  assert.match(
    checkTargetError("depcruise/switched-off", context),
    /switched off/,
  );
  assert.match(
    checkTargetError("depcruise/ghost", context),
    /no rule named "ghost"/,
  );
  assert.match(
    checkTargetError("depcruise/no-circular", {
      ...context,
      tracked: ["apps/web/test/a.test.ts"],
    }),
    /not a tracked file/,
  );
});

test("a ledger with a state on every row passes", () => {
  const md = ledger(
    "| R01 | a | `x` | check: kcvv/no-let |",
    "| R02 | b | `x` | ticket: #4000 |",
    "| R03 | c | `x` | cannot check: needs types |",
    "| R04 | d | `x` | dropped: #3959 R40 |",
    "| R05 | e | `x` | check: depcruise/no-circular |",
  );
  assert.deepEqual(validateLedger(md, context), { errors: [], rowCount: 5 });
});

test("a missing or malformed state fails", () => {
  const errors = errorsOf(
    "| R01 | a | `x` | |",
    "| R02 | b | `x` | soon |",
    "| R03 | c | `x` | ticket: #4000 |",
  );
  assert.equal(errors.length, 2);
  assert.match(errors[0], /^R01 .*no valid state/);
});

test("a check: that points at nothing fails", () => {
  const errors = errorsOf(
    "| R01 | a | `x` | check: kcvv/ghost |",
    "| R02 | b | `x` | check: apps/web/test/a.test.ts::ghost test |",
  );
  assert.equal(errors.length, 2);
});

test("a duplicate or missing row id fails", () => {
  const errors = errorsOf(
    "| R01 | a | `x` | ticket: #1 |",
    "| R01 | a | `x` | ticket: #1 |",
    "| R03 | c | `x` | ticket: #1 |",
  );
  assert.deepEqual(
    errors.map((e) => e.split(" ")[0]),
    ["R01", "R02:"],
  );
});

test("a row id that is not zero-padded fails", () => {
  const errors = errorsOf(
    "| R01 | a | `x` | ticket: #1 |",
    "| R2 | b | `x` | ticket: #1 |",
    "| R003 | c | `x` | ticket: #1 |",
  );
  assert.match(errors[0], /^R2 \(line \d+\): .*R01, not R1/);
  assert.match(errors[1], /^R003 /);
});

test("the tracked ledger has a valid state on every row", () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const tracked = listTracked(root);
  const readFile = (file) => readFileSync(path.join(root, file), "utf8");
  assert.deepEqual(
    validateLedger(readFile(LEDGER), {
      tracked,
      readFile,
      loadDepcruiseRules: () =>
        createRequire(import.meta.url)(
          path.join(root, ".dependency-cruiser.cjs"),
        ).forbidden,
    }).errors,
    [],
  );
});
