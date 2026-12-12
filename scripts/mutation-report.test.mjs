// Run with `pnpm test:doc-paths` (node:test, no dependencies).
//
// The weekly mutation report (#4013, `.github/workflows/mutation-report.yml` calls `mutation-report.mjs`):
// Stryker's JSON reports go in, one issue body comes out. The body lists SURVIVING mutants per file, never
// a score. The reports here are small hand-written samples of the mutation-testing-report-schema; no Stryker
// run is needed.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { BODY_LIMIT, buildReport, codeSpan } from "./mutation-report.mjs";

const mutant = (line, mutatorName, replacement, status = "Survived") => ({
  id: `${line}-${mutatorName}`,
  mutatorName,
  replacement,
  status,
  location: {
    start: { line, column: 1 },
    end: { line, column: 9 },
  },
});

const report = (files) => ({
  schemaVersion: "2",
  thresholds: { high: 80, low: 60 },
  files: Object.fromEntries(
    Object.entries(files).map(([name, mutants]) => [
      name,
      { language: "typescript", source: "", mutants },
    ]),
  ),
});

const context = { sha: "abc1234", runUrl: "https://example.test/runs/1" };

describe("buildReport", () => {
  it("groups survivors per file, sorted by path then line, with the workspace prefix", () => {
    const { body, survivors } = buildReport({
      ...context,
      reports: [
        {
          prefix: "packages/api-contract",
          report: report({
            "src/schemas/forms.ts": [
              mutant(32, "ConditionalExpression", "true"),
            ],
          }),
        },
        {
          prefix: "apps/api",
          report: report({
            "src/psd/transforms.ts": [
              mutant(914, "EqualityOperator", "a >= b"),
              mutant(877, "ArithmeticOperator", "a + b"),
            ],
          }),
        },
      ],
    });
    assert.equal(survivors, 3);
    const order = [
      body.indexOf("### `apps/api/src/psd/transforms.ts`"),
      body.indexOf("### `packages/api-contract/src/schemas/forms.ts`"),
    ];
    assert.ok(order[0] > -1 && order[1] > order[0], body);
    assert.ok(
      body.indexOf("line 877") < body.indexOf("line 914"),
      "lines sorted",
    );
    assert.match(
      body,
      /- line 877: `ArithmeticOperator`, replaced by `a \+ b`/u,
    );
  });

  it("leaves a file with no survivor out, and counts only Survived mutants", () => {
    const { body, survivors } = buildReport({
      ...context,
      reports: [
        {
          prefix: "apps/web",
          report: report({
            "src/lib/utils/clean.ts": [
              mutant(1, "StringLiteral", '""', "Killed"),
              mutant(2, "StringLiteral", '""', "Timeout"),
              mutant(3, "StringLiteral", '""', "NoCoverage"),
              mutant(4, "StringLiteral", '""', "Ignored"),
            ],
            "src/lib/utils/reading-time.ts": [
              mutant(96, "EqualityOperator", "words <= 20"),
            ],
          }),
        },
      ],
    });
    assert.equal(survivors, 1);
    assert.ok(!body.includes("clean.ts"), body);
    assert.ok(body.includes("apps/web/src/lib/utils/reading-time.ts"));
  });

  it("an empty result says so and lists no file", () => {
    const { body, survivors } = buildReport({
      ...context,
      reports: [
        {
          prefix: "apps/api",
          report: report({ "src/psd/venue.ts": [] }),
        },
      ],
    });
    assert.equal(survivors, 0);
    assert.match(body, /no surviving mutants/iu);
    assert.ok(!body.includes("###"), body);
  });

  it("names the commit, the run and the scopes, shows no score and says it is never a gate", () => {
    const { body } = buildReport({
      ...context,
      reports: [
        {
          prefix: "apps/api",
          report: report({ "src/psd/venue.ts": [mutant(5, "X", "y")] }),
        },
        {
          prefix: "apps/web",
          report: report({ "src/lib/utils/a.ts": [mutant(5, "X", "y")] }),
        },
      ],
    });
    assert.ok(body.includes("`abc1234`"));
    assert.match(body, /\[run\]\(https:\/\/example\.test\/runs\/1\)/u);
    assert.ok(body.includes("`apps/api`") && body.includes("`apps/web`"));
    assert.doesNotMatch(body, /\d\s?%/u);
    assert.match(body, /never a (required check|gate)/iu);
  });

  it("collapses a multi-line replacement and survives a backtick in it", () => {
    const { body } = buildReport({
      ...context,
      reports: [
        {
          prefix: "apps/api",
          report: report({
            "src/a.ts": [
              mutant(1, "BlockStatement", "{\n    return `x`;\n  }"),
            ],
          }),
        },
      ],
    });
    const line = body.split("\n").find((l) => l.startsWith("- line 1:"));
    assert.ok(line, body);
    assert.ok(!line.includes("\n"));
    assert.ok(line.includes("{ return `x`; }"), line);
  });

  it("a report that was never written is named, and the other scopes still count", () => {
    const { body, survivors, missing } = buildReport({
      ...context,
      reports: [
        {
          prefix: "apps/api",
          file: "apps/api/reports/mutation/workers.json",
          report: null,
        },
        {
          prefix: "apps/web",
          report: report({ "src/a.ts": [mutant(3, "X", "y")] }),
        },
      ],
    });
    assert.equal(survivors, 1);
    assert.equal(missing, 1);
    assert.ok(
      body.includes(
        "No report (the step failed): `apps/api/reports/mutation/workers.json`.",
      ),
      body,
    );
    assert.ok(body.includes("apps/web/src/a.ts"));
  });

  it("a partial run with no survivor does not claim the whole run was clean", () => {
    const { body, survivors, missing } = buildReport({
      ...context,
      reports: [
        { prefix: "apps/api", file: "x.json", report: null },
        { prefix: "apps/web", report: report({ "src/a.ts": [] }) },
      ],
    });
    assert.equal(survivors, 0);
    assert.equal(missing, 1);
    assert.match(body, /no surviving mutants in the scopes that finished/iu);
  });

  it("a replacement of only whitespace reads as removed code", () => {
    const { body } = buildReport({
      ...context,
      reports: [
        {
          prefix: "apps/api",
          report: report({ "src/a.ts": [mutant(2, "BlockStatement", " \n ")] }),
        },
      ],
    });
    assert.match(body, /- line 2: `BlockStatement`, code removed/u);
    assert.ok(!body.includes("``"), body);
  });

  it("uses the singular for one survivor in one file", () => {
    const { body } = buildReport({
      ...context,
      reports: [
        {
          prefix: "apps/api",
          report: report({ "src/a.ts": [mutant(2, "X", "y")] }),
        },
      ],
    });
    assert.match(body, /1 surviving mutant in 1 file\./u);
    assert.match(body, /\(1 file\)/u);
  });

  it("cuts the body under the limit at a line boundary and says it is cut", () => {
    const many = Array.from({ length: 2000 }, (_, i) =>
      mutant(i + 1, "StringLiteral", "x".repeat(40)),
    );
    const { body, survivors } = buildReport({
      ...context,
      reports: [{ prefix: "apps/api", report: report({ "src/big.ts": many }) }],
    });
    assert.equal(survivors, 2000);
    assert.ok(body.length <= BODY_LIMIT, `${body.length}`);
    assert.match(body, /truncated/iu);
    assert.match(body, /2000 surviving mutants/u);
    // the last kept survivor line is whole, not cut mid-line
    const kept = body.split("\n").filter((l) => l.startsWith("- line "));
    assert.ok(kept.length > 100 && kept.length < 2000);
    assert.ok(
      kept.every((l) => l.endsWith("`")),
      "every kept line is whole",
    );
  });
});

describe("codeSpan", () => {
  it("wraps in a longer fence than any backtick run it holds", () => {
    assert.equal(codeSpan("a"), "`a`");
    assert.equal(codeSpan("a`b"), "`` a`b ``");
    assert.equal(codeSpan("a``b"), "``` a``b ```");
  });

  it("collapses whitespace and cuts a long replacement", () => {
    assert.equal(codeSpan("a\n   b"), "`a b`");
    const cut = codeSpan("y".repeat(500));
    assert.ok(cut.length < 200 && cut.includes("…"), cut);
  });
});

const script = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "mutation-report.mjs",
);
const run = (args) =>
  spawnSync(process.execPath, [script, ...args], {
    encoding: "utf8",
    env: { ...process.env, SHA: "deadbee", RUN_URL: "https://x.test/1" },
  });

describe("the command line", () => {
  it("writes the body file and prints the survivor count", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "mutation-report-"));
    try {
      const file = path.join(dir, "mutation.json");
      writeFileSync(
        file,
        JSON.stringify(
          report({ "src/psd/venue.ts": [mutant(7, "StringLiteral", '""')] }),
        ),
      );
      const out = path.join(dir, "body.md");
      const result = spawnSync(
        process.execPath,
        [
          path.join(
            path.dirname(fileURLToPath(import.meta.url)),
            "mutation-report.mjs",
          ),
          out,
          `apps/api:${file}`,
        ],
        {
          encoding: "utf8",
          env: { ...process.env, SHA: "deadbee", RUN_URL: "https://x.test/1" },
        },
      );
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout.trim(), "1 0");
      assert.match(
        readFileSync(out, "utf8"),
        /apps\/api\/src\/psd\/venue\.ts/u,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a report file that does not exist is named as a failed step, not an error", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "mutation-report-"));
    try {
      const out = path.join(dir, "body.md");
      const result = run([out, `apps/api:${path.join(dir, "gone.json")}`]);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout.trim(), "0 1");
      assert.match(
        readFileSync(out, "utf8"),
        /No report \(the step failed\): `.*gone\.json`/u,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails loud on a report that exists but is not JSON", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "mutation-report-"));
    try {
      const file = path.join(dir, "mutation.json");
      writeFileSync(file, "not json");
      assert.notEqual(
        run([path.join(dir, "body.md"), `apps/api:${file}`]).status,
        0,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("an argument with no prefix prints the usage and exits 2", () => {
    for (const arg of ["no-colon.json", ":/x/mutation.json"]) {
      const result = run(["/dev/null", arg]);
      assert.equal(result.status, 2, arg);
      assert.match(result.stderr, /expected <prefix>:<report\.json>/u);
    }
  });
});
