#!/usr/bin/env node
// Holds the prose-rules ledger (#3969, check 5 of #3941): every row of `docs/agents/prose-rules-ledger.md`
// ends in one of four states, and a `check:` row names something that exists. The forms are written at
// the top of the ledger. Run from anywhere: `node scripts/check-prose-rules.mjs`. Reads tracked files only.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listTracked } from "./check-doc-paths.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

export const LEDGER = "docs/agents/prose-rules-ledger.md";

const STATE = /^(check|ticket|cannot check|dropped): (\S.*)$/;
const ROW = /^\| (R\d+) /;
const ESLINT_FILE = /(^|\/)eslint\.config\.mjs$|^apps\/web\/eslint-rules\//;

// A cell ends at a `|` that is not escaped (`\|` is a literal pipe inside a cell).
const cells = (line) =>
  line
    .trim()
    .split(/(?<!\\)\|/)
    .slice(1, -1)
    .map((cell) => cell.trim());

export const parseRows = (markdown) =>
  markdown
    .split("\n")
    .flatMap((line, index) =>
      ROW.test(line)
        ? [{ id: ROW.exec(line)[1], cells: cells(line), line: index + 1 }]
        : [],
    );

// `{ kind, payload }`, or null when the cell is not one of the four states.
export const parseState = (cell) => {
  const match = STATE.exec(cell ?? "");
  if (!match) return null;
  const [, kind, payload] = match;
  if (kind === "ticket" && !/^#\d+$/.test(payload)) return null;
  return { kind, payload };
};

// `<path>::<test name>` is a test; anything else is an ESLint rule id.
export const checkTargetError = (target, { tracked, readFile }) => {
  if (target.includes("::")) {
    const [file, ...rest] = target.split("::");
    const name = rest.join("::").trim();
    if (!tracked.includes(file.trim()))
      return `${file.trim()} is not a tracked file`;
    if (name === "" || !readFile(file.trim()).includes(name))
      return `${file.trim()} has no test named "${name}"`;
    return null;
  }
  // The repo registers its own rules under the `kcvv` plugin, so `kcvv/<name>` is defined as `"<name>"`.
  const quoted = [target, target.replace(/^kcvv\//, "")].map((id) => `"${id}"`);
  const defined = tracked
    .filter((file) => ESLINT_FILE.test(file))
    .some((file) => quoted.some((id) => readFile(file).includes(id)));
  return defined
    ? null
    : `no tracked ESLint config defines the rule id ${target}`;
};

export const validateLedger = (markdown, context) => {
  const rows = parseRows(markdown);
  const errors = [];
  const seen = new Set();
  rows.forEach(({ id, cells: row, line }) => {
    if (seen.has(id)) errors.push(`${id} (line ${line}): row appears twice`);
    seen.add(id);
    const state = row.length === 4 ? parseState(row[3]) : null;
    if (!state) {
      errors.push(
        `${id} (line ${line}): no valid state (want 4 cells, the last one \`check: …\`, \`ticket: #N\`, \`cannot check: …\` or \`dropped: …\`)`,
      );
    } else if (state.kind === "check") {
      const error = checkTargetError(state.payload, context);
      if (error) errors.push(`${id} (line ${line}): ${error}`);
    }
  });
  const max = Math.max(0, ...rows.map(({ id }) => Number(id.slice(1))));
  Array.from({ length: max }, (_, i) => `R${String(i + 1).padStart(2, "0")}`)
    .filter((id) => !seen.has(id))
    .forEach((id) =>
      errors.push(`${id}: row is missing (ids run R01 to R${max})`),
    );
  return errors;
};

const main = () => {
  const tracked = listTracked(repoRoot);
  const readFile = (file) => readFileSync(path.join(repoRoot, file), "utf8");
  if (!tracked.includes(LEDGER)) {
    console.error(`${LEDGER} is not a tracked file`);
    process.exit(1);
  }
  const markdown = readFile(LEDGER);
  const errors = validateLedger(markdown, { tracked, readFile });
  if (errors.length > 0) {
    console.error(errors.join("\n"));
    console.error(`\n${errors.length} problem(s) in ${LEDGER}.`);
    process.exit(1);
  }
  console.log(`prose rules ok (${parseRows(markdown).length} rows)`);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
