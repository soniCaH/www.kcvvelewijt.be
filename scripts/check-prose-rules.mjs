#!/usr/bin/env node
// Holds the prose-rules ledger (#3969, check 5 of #3941): every row of `docs/agents/prose-rules-ledger.md`
// ends in one of four states, and a `check:` row names something that exists. The forms are written at
// the top of the ledger. Run from anywhere: `node scripts/check-prose-rules.mjs`. Reads tracked files only.
import { readFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { listTracked } from "./check-doc-paths.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

export const LEDGER = "docs/agents/prose-rules-ledger.md";

const STATE = /^(check|ticket|cannot check|dropped): (\S.*)$/;
const ROW_ID = /^R\d+$/;
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
const ESLINT_FILE = /(^|\/)eslint\.config\.mjs$/;
const DEPCRUISE_CONFIG = ".dependency-cruiser.cjs";
const DEPCRUISE_RULE = /^depcruise\/([a-z0-9-]+)$/;
const ROWS_HEADING = "## Rows";
const COLUMNS = 4;

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// A cell ends at a `|` that is not escaped (`\|` is a literal pipe inside a cell).
const cells = (line) =>
  line
    .trim()
    .split(/(?<!\\)\|/)
    .slice(1, -1)
    .map((cell) => cell.trim());

const canonicalId = (id) => `R${String(Number(id.slice(1))).padStart(2, "0")}`;

// The rows are the table lines under `## Rows`. A line there that is not a 4-cell row with a row id
// is an error, never skipped: a skipped line is a rule with no state that nobody notices.
export const parseLedger = (markdown) => {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => line.trim() === ROWS_HEADING);
  if (start === -1) {
    return { rows: [], errors: [`${LEDGER}: no "${ROWS_HEADING}" section`] };
  }
  const rows = [];
  const errors = [];
  lines.slice(start + 1).forEach((line, offset) => {
    const number = start + offset + 2;
    const text = line.trim();
    if (text === "" || (text.startsWith("<!--") && text.endsWith("-->")))
      return;
    if (!text.startsWith("|")) {
      errors.push(`line ${number}: not a table row: ${text.slice(0, 40)}`);
      return;
    }
    if (/^\|[\s:|-]+\|$/.test(text)) return;
    const row = cells(text);
    if (row[0] === "#") return;
    if (!ROW_ID.test(row[0])) {
      errors.push(
        `line ${number}: first cell "${row[0]}" is not a row id (R01, R02, ...)`,
      );
    } else if (row.length !== COLUMNS) {
      errors.push(
        `${row[0]} (line ${number}): wrong cell count (${row.length}, want ${COLUMNS}: id, rule, source, state)`,
      );
    } else {
      rows.push({ id: row[0], cells: row, line: number });
    }
  });
  return { rows, errors };
};

// `{ kind, payload }`, or null when the cell is not one of the four states.
// A `ticket:` is checked for shape only; the script does not look the issue up.
export const parseState = (cell) => {
  const match = STATE.exec(cell ?? "");
  if (!match) return null;
  const [, kind, payload] = match;
  if (kind === "ticket" && !/^#\d+$/.test(payload)) return null;
  return { kind, payload };
};

// A config's text is its own file plus, from the tracked `.mjs` files it imports with a relative path, the
// top-level exports it uses by name: a rule shared by several workspaces (`scripts/effect-rules.mjs`) registers
// itself and switches itself on there, once. An export the config never names is not part of its text.
const RELATIVE_MJS_IMPORT = /\bfrom\s+"(\.{1,2}\/[^"]+\.mjs)"/g;
const EXPORT_START = /^(?=[ \t]*export\s)/m;
const exportName = (chunk) =>
  /^\s*export\s+(?:async\s+)?(?:const|let|var|function\*?|class)\s+([\w$]+)/.exec(
    chunk,
  )?.[1];
const usedExports = (module, config) =>
  module
    .split(EXPORT_START)
    .filter((chunk) => {
      const name = exportName(chunk);
      return (
        name !== undefined &&
        new RegExp(`\\b${escapeRegExp(name)}\\b`).test(config)
      );
    })
    .join("\n");
const configText = (file, { tracked, readFile }) => {
  const own = readFile(file);
  const imported = [...own.matchAll(RELATIVE_MJS_IMPORT)]
    .map(([, specifier]) =>
      path.posix.normalize(
        path.posix.join(path.posix.dirname(file), specifier),
      ),
    )
    .filter((target) => tracked.includes(target));
  return [own, ...imported.map((target) => usedExports(readFile(target), own))].join(
    "\n",
  );
};

const eslintConfigTexts = (context) =>
  context.tracked
    .filter((file) => ESLINT_FILE.test(file))
    .map((file) => configText(file, context));

// A rule id is switched on when a config has it as a rules key with a level that is not off.
const LEVEL = String.raw`(?:\[\s*)?(?:"(error|warn|off)"|([012]))`;
const switchedOn = (config, key) =>
  [
    ...config.matchAll(
      new RegExp(`"${escapeRegExp(key)}"\\s*:\\s*${LEVEL}`, "g"),
    ),
  ].some(([, word, digit]) => (word ?? digit) !== "off" && digit !== "0");
// The repo registers its own rules in a plugin object: `"<name>": <rule>`, a value that is no level.
const registered = (config, name) =>
  new RegExp(`"${escapeRegExp(name)}"\\s*:\\s*(?!["'\\[\\d])\\S`).test(config);

const eslintRuleError = (id, configs) => {
  const name = id.replace(/^kcvv\//, "");
  const defined = configs.some(
    (config) =>
      switchedOn(config, id) && (name === id || registered(config, name)),
  );
  return defined
    ? null
    : `no tracked ESLint config switches on the rule id ${id} (a kcvv/ id must also be registered in the kcvv plugin)`;
};

// `<path>::<test name>` is a test: a test file with a `test(`, `it(` or `describe(` call whose first
// argument is the name. `it.skip(` and `it.todo(` are other calls and do not count.
const testError = (target, { tracked, readFile }) => {
  const [file, ...rest] = target.split("::").map((part) => part.trim());
  const name = rest.join("::").trim();
  if (!tracked.includes(file)) return `${file} is not a tracked file`;
  if (!TEST_FILE.test(file))
    return `${file} is not a test file (*.test.* or *.spec.*)`;
  const call = new RegExp(
    `\\b(?:test|it|describe)\\(\\s*(["'\`])${escapeRegExp(name)}\\1`,
  );
  return name !== "" && call.test(readFile(file))
    ? null
    : `${file} has no test named "${name}" (a skipped or todo test does not count)`;
};

// `depcruise/<rule name>` is a dependency-cruiser rule: the root config's `forbidden` list must hold a
// rule of that name that is switched on. `loadDepcruiseRules` evaluates the config (a templated name
// such as `package-through-exports-api-contract` is a real rule there, not a string).
const depcruiseRuleError = (name, { tracked, loadDepcruiseRules }) => {
  if (!tracked.includes(DEPCRUISE_CONFIG))
    return `${DEPCRUISE_CONFIG} is not a tracked file`;
  const rule = loadDepcruiseRules().find((entry) => entry.name === name);
  if (!rule) return `${DEPCRUISE_CONFIG} has no rule named "${name}"`;
  return ["ignore", "off"].includes(rule.severity)
    ? `${DEPCRUISE_CONFIG}: the rule "${name}" is switched off (severity ${rule.severity})`
    : null;
};

// `eslintConfigs` lets a caller that checks many rows read the config files once.
export const checkTargetError = (target, context) => {
  const trimmed = target.trim();
  if (trimmed.includes("::")) return testError(trimmed, context);
  const depcruise = DEPCRUISE_RULE.exec(trimmed);
  if (depcruise) return depcruiseRuleError(depcruise[1], context);
  return eslintRuleError(
    trimmed,
    context.eslintConfigs ?? eslintConfigTexts(context),
  );
};

export const validateLedger = (markdown, context) => {
  const { rows, errors } = parseLedger(markdown);
  const checkContext = {
    ...context,
    eslintConfigs: eslintConfigTexts(context),
  };
  const seen = new Set();
  rows.forEach(({ id, cells: row, line }) => {
    if (id !== canonicalId(id)) {
      errors.push(
        `${id} (line ${line}): row ids are zero-padded to two digits (R01, not R1)`,
      );
      return;
    }
    if (seen.has(id)) errors.push(`${id} (line ${line}): row appears twice`);
    seen.add(id);
    const state = parseState(row[3]);
    if (!state) {
      errors.push(
        `${id} (line ${line}): no valid state (the last cell is \`check: …\`, \`ticket: #N\`, \`cannot check: …\` or \`dropped: …\`)`,
      );
    } else if (state.kind === "check") {
      const error = checkTargetError(state.payload, checkContext);
      if (error) errors.push(`${id} (line ${line}): ${error}`);
    }
  });
  const max = Math.max(0, ...[...seen].map((id) => Number(id.slice(1))));
  Array.from({ length: max }, (_, i) => `R${String(i + 1).padStart(2, "0")}`)
    .filter((id) => !seen.has(id))
    .forEach((id) =>
      errors.push(`${id}: row is missing (ids run R01 to R${max})`),
    );
  return { errors, rowCount: rows.length };
};

const main = () => {
  const tracked = listTracked(repoRoot);
  const readFile = (file) => readFileSync(path.join(repoRoot, file), "utf8");
  if (!tracked.includes(LEDGER)) {
    console.error(`${LEDGER} is not a tracked file`);
    process.exit(1);
  }
  const { errors, rowCount } = validateLedger(readFile(LEDGER), {
    tracked,
    readFile,
    loadDepcruiseRules: () =>
      createRequire(import.meta.url)(path.join(repoRoot, DEPCRUISE_CONFIG))
        .forbidden,
  });
  if (errors.length > 0) {
    console.error(errors.join("\n"));
    console.error(`\n${errors.length} problem(s) in ${LEDGER}.`);
    process.exit(1);
  }
  console.log(`prose rules ok (${rowCount} rows)`);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
