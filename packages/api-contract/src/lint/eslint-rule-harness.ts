/**
 * Shared harness for the `src/lint/*.test.ts` files: each proves one
 * `no-restricted-syntax`-family selector in `eslint.config.mjs` actually
 * fires, by running ESLint's Node API against fixture source strings. An
 * esquery selector that fails to parse fails *silently* — the rule loads,
 * `lint` exits 0, and nothing is checked — so every one of these needs a
 * violation that must be reported, and a correct form that must not be.
 * Mirrors `apps/api/src/lint/eslint-rule-harness.ts`: the contract proves its own rules, so a
 * `--filter=@kcvv/api-contract` run and its turbo cache cover them.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

const contractDir = join(import.meta.dirname, "..", "..");

// One engine per test file: it loads the config once, and runs the rules that `proveRuleCases` was given. The
// filter reads the set when a file is linted, so the cases of the file are all in it by then.
const provenRules = new Set<string>();
const engines: ESLint[] = [];
const sharedEngine = () => {
  const [known] = engines;
  if (known) return known;
  const created = new ESLint({
    cwd: contractDir,
    ruleFilter: ({ ruleId }) => provenRules.has(ruleId),
  });
  engines.push(created);
  return created;
};

/**
 * One rule, proven on bad and good samples at one file path. `exempt` lists the allow-list files
 * of the rule (the first violation must pass there), `outOfScope` lists files the rule does not
 * cover (the first violation must pass there too): both prove the `files` / `ignores` of the
 * config block, not only the selector. Mirrors `proveRuleCases` of apps/web.
 */
export type RuleCase = {
  rule: string;
  /** Path of the fixture, relative to `packages/api-contract`. */
  file: string;
  violations: string[];
  allowed: string[];
  exempt?: string[];
  outOfScope?: string[];
};

const count = async (
  eslint: ESLint,
  rule: string,
  source: string,
  file: string,
) => {
  const [result] = await eslint.lintText(source, { filePath: file });
  // A parse error or an ignored path reports no rule: counted as 0 it would let every allowed,
  // allow-list and out-of-scope sample pass without the rule ever running.
  const broken = (result?.messages ?? []).filter(
    (message) => message.ruleId === null,
  );
  if (!result || result.fatalErrorCount > 0 || broken.length > 0) {
    throw new Error(
      `${file} was not linted cleanly (${broken.map(({ message }) => message).join("; ")}) for: ${source}`,
    );
  }
  return result.messages.filter((message) => message.ruleId === rule).length;
};

/**
 * Registers a `describe` per case. ESLint loads once, in `beforeAll`, and every source is linted
 * there too, so no test body is charged for the config load.
 */
export const proveRuleCases = (cases: RuleCase[]) => {
  const reported = new Map<string, number>();
  // Allow-list and out-of-scope files that ESLint holds a config for: the rule was left out of
  // their block on purpose, not because the path is ignored altogether.
  const linted = new Map<string, boolean>();
  const key = (rule: string, file: string, source: string) =>
    `${rule}|${file}|${source}`;
  cases.forEach(({ rule }) => provenRules.add(rule));

  beforeAll(async () => {
    const eslint = sharedEngine();
    await Promise.all(
      cases.flatMap(
        ({ rule, file, violations, allowed, exempt = [], outOfScope = [] }) => {
          const run = (source: string, at: string) =>
            count(eslint, rule, source, join(contractDir, at)).then((n) =>
              reported.set(key(rule, at, source), n),
            );
          return [
            ...[...violations, ...allowed].map((source) => run(source, file)),
            ...[...exempt, ...outOfScope].flatMap((at) => [
              run(violations[0] as string, at),
              eslint
                .calculateConfigForFile(join(contractDir, at))
                .then((config) => linted.set(key(rule, at, ""), !!config)),
            ]),
          ];
        },
      ),
    );
  }, 120_000);

  describe.each(cases)(
    "$rule",
    ({ rule, file, violations, allowed, exempt = [], outOfScope = [] }) => {
      it.each(violations)("forbids %s", (source) => {
        expect(reported.get(key(rule, file, source))).toBeGreaterThan(0);
      });
      it.each(allowed)("allows %s", (source) => {
        expect(reported.get(key(rule, file, source))).toBe(0);
      });
      it.each(exempt)("leaves its allow-list file %s alone", (at) => {
        expect(linted.get(key(rule, at, ""))).toBe(true);
        expect(reported.get(key(rule, at, violations[0] as string))).toBe(0);
      });
      it.each(outOfScope)("does not cover %s", (at) => {
        expect(linted.get(key(rule, at, ""))).toBe(true);
        expect(reported.get(key(rule, at, violations[0] as string))).toBe(0);
      });
    },
  );
};

/**
 * Lints each `[file, source]` with every rule `proveRuleCases` was given and expects no message at all: the
 * target shape of a decision must pass every ban at once. Call it after `proveRuleCases`.
 */
export const proveCleanTarget = (
  title: string,
  samples: ReadonlyArray<readonly [file: string, source: string]>,
) => {
  const messages = new Map<string, string[]>();

  beforeAll(async () => {
    await Promise.all(
      samples.map(async ([file, source]) => {
        const [result] = await sharedEngine().lintText(source, {
          filePath: join(contractDir, file),
        });
        messages.set(
          file,
          (result?.messages ?? []).map(
            ({ ruleId, message }) => `${ruleId}: ${message}`,
          ),
        );
      }),
    );
  }, 120_000);

  describe(title, () => {
    it.each(samples.map(([file]) => file))("%s passes every ban", (file) => {
      expect(messages.get(file)).toEqual([]);
    });
  });
};

/**
 * A guarded list (`eslint-suppressions.json`, written by `eslint --suppress-rule <id>`) holds the old sites of one
 * rule. A listed file reports nothing, one more site in it is red, and the same site in a file the list does not
 * name is red. `newBreak` is one source line that breaks the rule; `offFile` is a path the list does not name.
 * `applySuppressions` is what `eslint --suppress-rule` and the lint script turn on.
 */
export const proveGuardedList = (
  rule: string,
  newBreak: string,
  offFile: string,
  cwd: string = contractDir,
) => {
  const lint = {} as {
    /** Absent once the last site is fixed and pruned: the listed-file probes are skipped. */
    listed?: {
      count: number;
      asIs: ESLint.LintResult;
      plusOne: ESLint.LintResult;
    };
    off: ESLint.LintResult;
  };

  beforeAll(async () => {
    const eslint = new ESLint({
      cwd,
      applySuppressions: true,
      ruleFilter: ({ ruleId }) => ruleId === rule,
    });
    const suppressions = Object.entries<Record<string, { count: number }>>(
      JSON.parse(readFileSync(join(cwd, "eslint-suppressions.json"), "utf8")),
    );
    const entry = suppressions.find(([, rules]) => rules[rule]);
    const [off] = await eslint.lintText(`${newBreak}\n`, {
      filePath: join(cwd, offFile),
    });
    lint.off = off as ESLint.LintResult;
    if (!entry) return;
    const [file, rules] = entry;
    const filePath = join(cwd, file);
    const source = readFileSync(filePath, "utf8");
    const [asIs] = await eslint.lintText(source, { filePath });
    const [plusOne] = await eslint.lintText(`${source}\n${newBreak}\n`, {
      filePath,
    });
    lint.listed = {
      count: rules[rule].count,
      asIs: asIs as ESLint.LintResult,
      plusOne: plusOne as ESLint.LintResult,
    };
  }, 120_000);

  describe(`${rule}: the guarded list`, () => {
    // With an empty list (the cleanup is finished) there is no listed file to probe.
    it("holds the old sites: a listed file reports nothing", ({ skip }) => {
      if (!lint.listed) skip();
      expect(lint.listed?.asIs.errorCount).toBe(0);
      expect(lint.listed?.asIs.suppressedMessages).toHaveLength(
        lint.listed?.count ?? 0,
      );
    });

    it("is red for one more site in a listed file", ({ skip }) => {
      if (!lint.listed) skip();
      expect(lint.listed?.plusOne.errorCount).toBeGreaterThan(0);
    });

    it("is red for the same site in a file the list does not name", () => {
      expect(lint.off.errorCount).toBe(1);
    });
  });
};
