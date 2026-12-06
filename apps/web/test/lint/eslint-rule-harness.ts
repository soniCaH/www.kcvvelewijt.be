/**
 * Shared harness for the `test/lint/*.test.ts` files: each proves one
 * `no-restricted-syntax`-family selector in `eslint.config.mjs` actually
 * fires, by running ESLint's Node API against fixture source strings rather
 * than a manual "ran it once" note. An esquery selector that fails to parse
 * fails *silently* — the rule loads, `lint` exits 0, and nothing is checked —
 * so every one of these needs a violation that must be reported, and a
 * correct form that must not be.
 */
import { join } from "node:path";

import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

export const webDir = join(import.meta.dirname, "..", "..");

/** An ESLint instance scoped to exactly one rule ID, to keep each fixture run fast. */
export const eslintForRule = (ruleId: string) =>
  new ESLint({ cwd: webDir, ruleFilter: (rule) => rule.ruleId === ruleId });

/**
 * Lints every source once — call this from `beforeAll`, since loading the
 * Next ESLint config takes seconds and should be paid outside any one test's
 * timeout — and returns a `source -> messages` lookup for `it.each` blocks.
 */
export const lintFixtures = async (
  eslint: ESLint,
  sources: string[],
  filePath: string,
): Promise<Map<string, string[]>> => {
  const results = await Promise.all(
    sources.map((source) => eslint.lintText(source, { filePath })),
  );
  const messages = new Map<string, string[]>();
  sources.forEach((source, i) =>
    messages.set(
      source,
      results[i][0].messages.map((message) => message.message),
    ),
  );
  return messages;
};

// One engine per workspace and test file: it loads the config once (the Next config takes seconds), and runs the
// rules that `proveRuleCases` was given. The filter reads the set when a file is linted, so every case of the
// file is in it by then.
const provenRules = new Set<string>();
const engines = new Map<string, ESLint>();
const engineFor = (cwd: string) => {
  const known = engines.get(cwd);
  if (known) return known;
  const engine = new ESLint({
    cwd,
    ruleFilter: ({ ruleId }) => provenRules.has(ruleId),
  });
  engines.set(cwd, engine);
  return engine;
};

/**
 * One rule, proven on bad and good samples at one file path. `exempt` lists the allow-list files
 * of the rule (the first violation must pass there), `outOfScope` lists files the rule does not
 * cover (the first violation must pass there too): both prove the `files` / `ignores` of the
 * config block, not only the selector.
 */
export type RuleCase = {
  rule: string;
  /** Path of the fixture, relative to `cwd` (a `.tsx` path lets the samples hold JSX). */
  file: string;
  violations: string[];
  allowed: string[];
  exempt?: string[];
  outOfScope?: string[];
  /** The workspace whose ESLint config holds the rule; `apps/web` by default. */
  cwd?: string;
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
  const broken = result.messages.filter((message) => message.ruleId === null);
  if (result.fatalErrorCount > 0 || broken.length > 0) {
    throw new Error(
      `${file} was not linted cleanly (${broken.map(({ message }) => message).join("; ")}) for: ${source}`,
    );
  }
  return result.messages.filter((message) => message.ruleId === rule).length;
};

/**
 * Registers a `describe` per case. ESLint loads once, in `beforeAll` (the Next config takes
 * seconds and must not be charged to a test's timeout); each source is linted there too.
 */
export const proveRuleCases = (cases: RuleCase[]) => {
  const reported = new Map<string, number>();
  // Allow-list and out-of-scope files that ESLint holds a config for: the rule was left out of
  // their block on purpose, not because the path is ignored altogether.
  const linted = new Map<string, boolean>();
  // `cwd` is part of the key: two workspaces can hold the same rule id at the same relative path.
  const key = (cwd: string, rule: string, file: string, source: string) =>
    `${cwd}|${rule}|${file}|${source}`;
  cases.forEach(({ rule }) => provenRules.add(rule));

  beforeAll(async () => {
    await Promise.all(
      cases.flatMap(
        ({
          rule,
          file,
          violations,
          allowed,
          exempt = [],
          outOfScope = [],
          cwd = webDir,
        }) => {
          const engine = engineFor(cwd);
          const run = (source: string, at: string) =>
            count(engine, rule, source, join(cwd, at)).then((n) =>
              reported.set(key(cwd, rule, at, source), n),
            );
          return [
            ...violations.map((source) => run(source, file)),
            ...allowed.map((source) => run(source, file)),
            ...[...exempt, ...outOfScope].flatMap((at) => [
              run(violations[0], at),
              engine
                .calculateConfigForFile(join(cwd, at))
                .then((config) => linted.set(key(cwd, rule, at, ""), !!config)),
            ]),
          ];
        },
      ),
    );
  }, 120_000);

  describe.each(cases)(
    "$rule",
    ({
      rule,
      file,
      violations,
      allowed,
      exempt = [],
      outOfScope = [],
      cwd = webDir,
    }) => {
      it.each(violations)("forbids %s", (source) => {
        expect(reported.get(key(cwd, rule, file, source))).toBeGreaterThan(0);
      });
      it.each(allowed)("allows %s", (source) => {
        expect(reported.get(key(cwd, rule, file, source))).toBe(0);
      });
      it.each(exempt)("leaves its allow-list file %s alone", (at) => {
        expect(linted.get(key(cwd, rule, at, ""))).toBe(true);
        expect(reported.get(key(cwd, rule, at, violations[0]))).toBe(0);
      });
      it.each(outOfScope)("does not cover %s", (at) => {
        expect(linted.get(key(cwd, rule, at, ""))).toBe(true);
        expect(reported.get(key(cwd, rule, at, violations[0]))).toBe(0);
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
        const [result] = await engineFor(webDir).lintText(source, {
          filePath: join(webDir, file),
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
