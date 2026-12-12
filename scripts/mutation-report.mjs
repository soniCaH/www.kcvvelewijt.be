#!/usr/bin/env node
// The weekly mutation report (#4013): Stryker's JSON reports (mutation-testing-report-schema) in, one
// issue body out. It lists the mutants that SURVIVED, per file, because a survivor names a line a test
// does not hold. It prints no score: a score is a weak signal (45 % or 83 % for one package, depending on
// one flag, #3947) and must never become a target. `.github/workflows/mutation-report.yml` is the only
// caller, and it is not a required check (`docs/agents/branch-protection.md`).
//
//   node scripts/mutation-report.mjs <body-file> <prefix>:<report.json> ...
//
// `<prefix>` is the workspace the report was made in (`apps/api`): Stryker writes file names relative to
// it. SHA and RUN_URL come from the environment. The survivor count goes to stdout, so the workflow can
// close the issue on a clean run. Only `Survived` counts: `NoCoverage` is code no test reaches, a
// different finding that this report leaves to coverage.
//
// Gap: a mutant Stryker could not run (`RuntimeError`, `CompileError`) is not listed; the run's own log
// shows it.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// GitHub's issue body limit is 65536 characters. Stay well under it.
export const BODY_LIMIT = 60_000;
const REPLACEMENT_LIMIT = 120;

// A Markdown code span that holds any text, backticks and newlines included.
export const codeSpan = (text) => {
  const flat = text.replace(/\s+/gu, " ").trim();
  const cut =
    flat.length > REPLACEMENT_LIMIT
      ? `${flat.slice(0, REPLACEMENT_LIMIT)}…`
      : flat;
  const longest = Math.max(
    0,
    ...(cut.match(/`+/gu) ?? []).map((run) => run.length),
  );
  if (longest === 0) return `\`${cut}\``;
  const fence = "`".repeat(longest + 1);
  return `${fence} ${cut} ${fence}`;
};

const survivorsOf = ({ prefix, report }) =>
  Object.entries(report.files ?? {})
    .map(([file, { mutants }]) => ({
      file: `${prefix}/${file}`,
      survivors: mutants
        .filter(({ status }) => status === "Survived")
        .map((m) => ({
          line: m.location.start.line,
          mutator: m.mutatorName,
          replacement: m.replacement ?? "",
        }))
        .sort((a, b) => a.line - b.line),
    }))
    .filter(({ survivors }) => survivors.length > 0);

const row = ({ line, mutator, replacement }) =>
  `- line ${line}: \`${mutator}\`, ${
    replacement === "" ? "code removed" : `replaced by ${codeSpan(replacement)}`
  }`;

export const buildReport = ({ reports, sha, runUrl }) => {
  const files = reports
    .flatMap(survivorsOf)
    .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  const survivors = files.reduce((n, f) => n + f.survivors.length, 0);
  const scopes = [...new Set(reports.map(({ prefix }) => prefix))]
    .sort()
    .map((prefix) => {
      const mutated = reports
        .filter((r) => r.prefix === prefix)
        .reduce(
          (n, { report }) => n + Object.keys(report.files ?? {}).length,
          0,
        );
      return `\`${prefix}\` (${mutated} files)`;
    })
    .join(", ");

  const head = [
    `The weekly Stryker run on \`main\` at \`${sha}\` ([run](${runUrl})) mutated ${scopes}.`,
    "",
    survivors === 0
      ? "It found no surviving mutants."
      : `${survivors} surviving mutants in ${files.length} files. A survivor is a change to the code that no test noticed: a test that does not bite.`,
    "",
  ];
  const foot = [
    "",
    "Report only: never a required check or a gate, and there is no target score. This issue updates every week and closes itself on a clean run.",
    "",
    "To fix a survivor, write the test that fails on that change. Stryker never edits the code.",
  ];
  const lines = files.flatMap(({ file, survivors: rows }) => [
    `### \`${file}\``,
    "",
    ...rows.map(row),
    "",
  ]);

  const size = (parts) => parts.join("\n").length;
  const notice = [
    "",
    `This report is truncated: the full JSON reports are the \`mutation-reports\` artifact of the [run](${runUrl}).`,
  ];
  if (size([...head, ...lines, ...foot]) <= BODY_LIMIT) {
    return { body: [...head, ...lines, ...foot].join("\n"), survivors };
  }
  // Cut at a line boundary, then drop a heading left with no row under it.
  const budget = BODY_LIMIT - size([...head, ...notice, ...foot]);
  const fits = lines.reduce(
    (n, line) =>
      n.total + line.length + 1 <= budget
        ? { total: n.total + line.length + 1, count: n.count + 1 }
        : { ...n, total: Infinity },
    { total: 0, count: 0 },
  );
  const kept = lines.slice(0, fits.count);
  const end = kept.findLastIndex((line) => line.startsWith("- "));
  return {
    body: [...head, ...kept.slice(0, end + 1), ...notice, ...foot].join("\n"),
    survivors,
  };
};

const main = () => {
  const [bodyFile, ...args] = process.argv.slice(2);
  const { SHA, RUN_URL } = process.env;
  if (!bodyFile || args.length === 0 || !SHA || !RUN_URL) {
    console.error(
      "usage: SHA=… RUN_URL=… mutation-report.mjs <body-file> <prefix>:<report.json> ...",
    );
    process.exit(2);
  }
  const reports = args.map((arg) => {
    const at = arg.indexOf(":");
    return {
      prefix: arg.slice(0, at),
      report: JSON.parse(readFileSync(arg.slice(at + 1), "utf8")),
    };
  });
  const { body, survivors } = buildReport({
    reports,
    sha: SHA,
    runUrl: RUN_URL,
  });
  writeFileSync(bodyFile, `${body}\n`);
  console.log(survivors);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
