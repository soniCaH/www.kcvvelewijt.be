// Run with `pnpm test:doc-paths` (node:test, no dependencies).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { listTracked } from "./check-doc-paths.mjs";
import {
  LEDGER,
  checkTargetError,
  parseRows,
  parseState,
  validateLedger,
} from "./check-prose-rules.mjs";

const files = {
  "apps/web/eslint.config.mjs":
    'plugins: { kcvv: { rules: { "no-let": x } } }, "no-console": "error"',
  "apps/web/test/a.test.ts": 'it("every story carries vr", () => {})',
};
const context = {
  tracked: Object.keys(files),
  readFile: (file) => files[file],
};
const ledger = (...rows) =>
  ["| # | Rule | Source | State |", "| --- | --- | --- | --- |", ...rows].join(
    "\n",
  );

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

test("parseRows keeps an escaped pipe inside its cell", () => {
  const [row] = parseRows(
    ledger("| R01 | bg-(white\\|black) | `a.md:1` | ticket: #1 |"),
  );
  assert.equal(row.cells.length, 4);
  assert.equal(row.cells[1], "bg-(white\\|black)");
});

test("checkTargetError resolves an ESLint rule id and a test name", () => {
  assert.equal(checkTargetError("kcvv/no-let", context), null);
  assert.equal(checkTargetError("no-console", context), null);
  assert.match(
    checkTargetError("kcvv/no-such-rule", context),
    /no tracked ESLint config/,
  );
  assert.equal(
    checkTargetError(
      "apps/web/test/a.test.ts::every story carries vr",
      context,
    ),
    null,
  );
  assert.match(
    checkTargetError("apps/web/test/a.test.ts::no such test", context),
    /no test named/,
  );
  assert.match(
    checkTargetError("apps/web/test/gone.test.ts::x", context),
    /not a tracked file/,
  );
});

test("a ledger with a state on every row passes", () => {
  const md = ledger(
    "| R01 | a | `x` | check: kcvv/no-let |",
    "| R02 | b | `x` | ticket: #4000 |",
    "| R03 | c | `x` | cannot check: needs types |",
    "| R04 | d | `x` | dropped: #3959 R40 |",
  );
  assert.deepEqual(validateLedger(md, context), []);
});

test("a missing or malformed state fails", () => {
  const errors = validateLedger(
    ledger(
      "| R01 | a | `x` |",
      "| R02 | b | `x` | |",
      "| R03 | c | `x` | soon |",
      "| R04 | d | `x` | ticket: #4000 |",
    ),
    context,
  );
  assert.equal(errors.length, 3);
  assert.match(errors[0], /^R01 .*no valid state/);
});

test("a check: that points at nothing fails", () => {
  const errors = validateLedger(
    ledger(
      "| R01 | a | `x` | check: kcvv/ghost |",
      "| R02 | b | `x` | check: apps/web/test/a.test.ts::ghost test |",
    ),
    context,
  );
  assert.equal(errors.length, 2);
});

test("a duplicate or missing row id fails", () => {
  const errors = validateLedger(
    ledger(
      "| R01 | a | `x` | ticket: #1 |",
      "| R01 | a | `x` | ticket: #1 |",
      "| R03 | c | `x` | ticket: #1 |",
    ),
    context,
  );
  assert.deepEqual(
    errors.map((e) => e.split(" ")[0]),
    ["R01", "R02:"],
  );
});

test("the tracked ledger holds 225 rows with a valid state each", () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const tracked = listTracked(root);
  const readFile = (file) => readFileSync(path.join(root, file), "utf8");
  assert.equal(parseRows(readFile(LEDGER)).length, 225);
  assert.deepEqual(validateLedger(readFile(LEDGER), { tracked, readFile }), []);
});
