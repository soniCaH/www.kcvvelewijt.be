/**
 * Regression fixture for the two husky hooks and the ESLint context one of them
 * runs in (#3013).
 *
 * The defect that actually shipped was in `apps/web/eslint.config.mjs`: its
 * `files` / `ignores` globs resolve against the **cwd**, not the config file,
 * and — at the time — `lint-staged` invoked ESLint from the repository root
 * for every workspace, where every path started `apps/web/`. So the Motion /
 * Colors block never matched at commit time, and ESLint then reported the
 * valid `eslint-disable` comments that reference it as unused directives and
 * `--fix` deleted them.
 *
 * #2418 changed half of that premise for `apps/web` specifically: its own
 * `lint-staged` entry in the root `package.json` now `cd`s into `apps/web`
 * before invoking ESLint (`sh -c 'cd apps/web && eslint --fix "$@"' --`),
 * because `apps/web/eslint-suppressions.json`'s keys are themselves
 * cwd-relative and never resolved correctly from the root. So
 * `lintStdinFromRepoRoot` below no longer describes what `lint-staged` does
 * for `apps/web` — it stayed as a harness for "what if some caller still
 * invokes ESLint from the repo root" (a manual `eslint .`, or any other
 * workspace's `lint-staged` entry, e.g. `apps/api`'s, which is unchanged and
 * has no suppressions file to need this). The wiring `lint-staged` itself now
 * uses has its own coverage below, in the "root package.json's lint-staged
 * wiring for apps/web (#2418)" describe block.
 *
 * The second defect is the belief that grew around it. Both hooks *read* as if
 * a failing command cannot stop them — no `set -e`, a trailing `echo`. In fact
 * husky runs them as `sh -e "$s"` (`.husky/_/h`), so errexit has always been
 * live. `.husky/commit-msg` is what that misreading cost: it captured `$?` on
 * the line after `commitlint`, which errexit never reached, leaving its entire
 * "COMMIT MESSAGE FORMAT" help block unreachable.
 *
 * So these cases run the hooks the way git does — `sh -e` — and one runs
 * `.husky/pre-commit` under a plain `bash` to pin down what its own `set -e`
 * is worth on its own.
 *
 * `.husky/` sits in no workspace, so nothing else in CI would ever exercise it.
 * This file is its home for the same reason `check-branch.test.ts` is — see
 * that file's header.
 */
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

import { Schema as S } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/** Worktree-safe: resolves the checkout we are running in, not a `../..` walk. */
const repoRoot = spawnSync("git", ["rev-parse", "--show-toplevel"], {
  encoding: "utf8",
}).stdout.trim();

const PRE_COMMIT = join(repoRoot, ".husky", "pre-commit");
const COMMIT_MSG = join(repoRoot, ".husky", "commit-msg");
const ESLINT_BIN = join(repoRoot, "node_modules", ".bin", "eslint");
const ESLINT_CONFIG = join("apps", "web", "eslint.config.mjs");

const SUCCESS_LINE = "Pre-commit checks passed";
const HELP_BLOCK = "COMMIT MESSAGE FORMAT";

/** How husky itself invokes a hook — see the `sh -e "$s"` line in `.husky/_/h`. */
const AS_HUSKY_DOES = ["sh", "-e"];

// Filled by `beforeAll`, so a run that selects no test here creates no directory.
const fixture = {} as {
  dir: string;
  stubBin: string;
  fakeNvmDir: string;
  messageFile: string;
};

/**
 * Run a hook against stub `npx` / `pnpm` / `branch-guard.sh` binaries whose exit
 * codes we control, from a scratch directory so nothing here can reach the real
 * repository.
 */
const runHook = (
  hook: string,
  exits: {
    branchGuard?: number;
    skipCiGuard?: number;
    npx?: number;
    pnpm?: number;
  },
  launcher: string[] = AS_HUSKY_DOES,
) =>
  spawnSync(launcher[0], [...launcher.slice(1), hook, fixture.messageFile], {
    cwd: fixture.dir,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${fixture.stubBin}:${process.env.PATH ?? ""}`,
      // A `versions/node` directory exists, so the hook enters its nvm block;
      // the version named by the fixture `.nvmrc` does not, so that block's
      // trailing `[ -d "$NODE_PATH" ] && export PATH=…` returns non-zero. Under
      // errexit that must not abort the hook — bash and sh both keep going on a
      // failing non-final command of an AND-list, and this pins it.
      NVM_DIR: fixture.fakeNvmDir,
      STUB_BRANCH_GUARD_EXIT: String(exits.branchGuard ?? 0),
      STUB_SKIP_CI_GUARD_EXIT: String(exits.skipCiGuard ?? 0),
      STUB_NPX_EXIT: String(exits.npx ?? 0),
      STUB_PNPM_EXIT: String(exits.pnpm ?? 0),
    },
  });

const writeStub = (path: string, exitVar: string) => {
  writeFileSync(path, `#!/usr/bin/env bash\nexit "\${${exitVar}:-0}"\n`);
  chmodSync(path, 0o755);
};

beforeAll(() => {
  fixture.dir = mkdtempSync(join(tmpdir(), "kcvv-husky-"));
  fixture.stubBin = join(fixture.dir, "stub-bin");
  fixture.fakeNvmDir = join(fixture.dir, "nvm");
  fixture.messageFile = join(fixture.dir, "COMMIT_EDITMSG");

  mkdirSync(fixture.stubBin);
  mkdirSync(join(fixture.dir, ".husky"));
  mkdirSync(join(fixture.fakeNvmDir, "versions", "node"), { recursive: true });
  writeFileSync(join(fixture.dir, ".nvmrc"), "99.99.99\n");
  writeFileSync(fixture.messageFile, "fix(config): a subject\n");

  writeStub(
    join(fixture.dir, ".husky", "branch-guard.sh"),
    "STUB_BRANCH_GUARD_EXIT",
  );
  // The real guard is tested in `scripts/check-pr-rules.test.mjs`; commit-msg only has to call it.
  writeStub(
    join(fixture.dir, ".husky", "skip-ci-guard.sh"),
    "STUB_SKIP_CI_GUARD_EXIT",
  );
  writeStub(join(fixture.stubBin, "npx"), "STUB_NPX_EXIT");
  writeStub(join(fixture.stubBin, "pnpm"), "STUB_PNPM_EXIT");
});

afterAll(() => {
  if (fixture.dir) rmSync(fixture.dir, { recursive: true, force: true });
});

describe(".husky/pre-commit", () => {
  it("succeeds, and says so, when every check passes", () => {
    const result = runHook(PRE_COMMIT, {});

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(SUCCESS_LINE);
  });

  it("fails the commit when lint-staged fails, without claiming success", () => {
    const result = runHook(PRE_COMMIT, { npx: 1 });

    expect(result.status).not.toBe(0);
    expect(result.stdout).not.toContain(SUCCESS_LINE);
  });

  it("fails the commit when type-check fails, without claiming success", () => {
    const result = runHook(PRE_COMMIT, { pnpm: 1 });

    expect(result.status).not.toBe(0);
    expect(result.stdout).not.toContain(SUCCESS_LINE);
  });

  it("fails the commit when the branch guard refuses", () => {
    const result = runHook(PRE_COMMIT, { branchGuard: 1 });

    expect(result.status).toBe(1);
    expect(result.stdout).not.toContain(SUCCESS_LINE);
  });

  it("carries its own errexit, so it fails even without husky's -e", () => {
    const result = runHook(PRE_COMMIT, { pnpm: 1 }, ["bash"]);

    expect(result.status).not.toBe(0);
    expect(result.stdout).not.toContain(SUCCESS_LINE);
  });
});

describe(".husky/commit-msg", () => {
  it("prints the format help when commitlint rejects the message", () => {
    const result = runHook(COMMIT_MSG, { npx: 1 });

    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain(HELP_BLOCK);
  });

  it("passes a missing-npx 127 through to husky, without the lecture", () => {
    const result = runHook(COMMIT_MSG, { npx: 127 });

    expect(result.status).toBe(127);
    expect(result.stdout).not.toContain(HELP_BLOCK);
  });

  it("stops on the skip-ci guard before commitlint runs, and prints no format help", () => {
    // npx would pass: only the guard's refusal can make this fail.
    const result = runHook(COMMIT_MSG, { skipCiGuard: 1 });

    expect(result.status).toBe(1);
    expect(result.stdout).not.toContain(HELP_BLOCK);
  });

  it("stays quiet when commitlint accepts the message", () => {
    const result = runHook(COMMIT_MSG, {});

    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain(HELP_BLOCK);
  });
});

describe("apps/web ESLint config invoked from the repository root", () => {
  const Report = S.Struct({
    messages: S.Array(
      S.Struct({ ruleId: S.NullOr(S.String), message: S.String }),
    ),
    output: S.optional(S.String),
  });
  type Report = S.Schema.Type<typeof Report>;

  const parse = (result: SpawnSyncReturns<string>): readonly Report[] => {
    if (result.error || result.status === null) {
      throw new Error(`ESLint could not be spawned: ${result.error?.message}`);
    }
    if (!result.stdout.trim()) {
      throw new Error(`ESLint produced no JSON. stderr: ${result.stderr}`);
    }
    return S.decodeUnknownSync(S.fromJsonString(S.Array(Report)))(
      result.stdout,
    );
  };

  /**
   * No longer what `lint-staged` runs for `apps/web` (see this file's header
   * — #2418 changed that to `cd apps/web` first). Kept as a harness for "ESLint
   * invoked from the repository root with `--config apps/web/eslint.config.mjs`"
   * generally — the shape `apps/api`'s `lint-staged` entry still uses today,
   * and what a manual `eslint .` at the repo root would do. Source is piped in
   * under an `apps/web/src` filename so nothing is written to the tree, and
   * `--fix-dry-run` reports what `--fix` would have written.
   */
  const lintStdinFromRepoRoot = (source: string) =>
    parse(
      spawnSync(
        ESLINT_BIN,
        [
          "--config",
          ESLINT_CONFIG,
          "--stdin",
          "--stdin-filename",
          join("apps", "web", "src", "motion-fixture.tsx"),
          "--fix-dry-run",
          "--format",
          "json",
        ],
        { cwd: repoRoot, encoding: "utf8", input: source },
      ),
    )[0];

  // `ruleId: null` alone also covers parse errors and unused directives, so
  // match the ignore notice itself.
  const isIgnored = (report: Report) =>
    report.messages.some((message) =>
      message.message.startsWith("File ignored"),
    );

  it("enforces the Motion rules on an apps/web/src file", () => {
    const report = lintStdinFromRepoRoot(
      `export const Bad = () => <div className="transition duration-700" />\n`,
    );

    expect(report.messages.map((message) => message.ruleId)).toContain(
      "no-restricted-syntax",
    );
  }, 60_000);

  it("does not let a disable comment silence a rule (noInlineConfig, #3999)", () => {
    const report = lintStdinFromRepoRoot(
      [
        "// eslint-disable-next-line no-restricted-syntax -- no longer honoured",
        `export const Bad = () => <div className="transition duration-700" />`,
        "",
      ].join("\n"),
    );

    // The comment is no directive, so the rule still reports from the repo root as well. (This was
    // the opposite case until #3999, when it proved that `--fix` kept a valid directive, #3013.)
    expect(report.messages.map((message) => message.ruleId)).toContain(
      "no-restricted-syntax",
    );
  }, 60_000);

  /**
   * A tracked file under `dir`, read from git rather than named literally, so a
   * rename there cannot surface as a baffling "ESLint produced no JSON".
   */
  const trackedFileIn = (dir: string) => {
    const [file] = spawnSync("git", ["ls-files", `${dir}/*.ts`], {
      cwd: repoRoot,
      encoding: "utf8",
    })
      .stdout.split("\n")
      .filter(Boolean);
    if (!file) {
      throw new Error(`No tracked .ts file under ${dir} to lint.`);
    }
    return file;
  };

  it("skips apps/web/scripts — and only it — from either cwd", () => {
    // The pair guards against "just prefix them all with `**/`": a blanket
    // `**/scripts/**` also swallows `test/scripts/*.test.ts`, which is linted.
    const appsWeb = join(repoRoot, "apps", "web");
    const files = [
      trackedFileIn("apps/web/scripts"),
      trackedFileIn("apps/web/test/scripts"),
    ];

    const fromRoot = parse(
      spawnSync(
        ESLINT_BIN,
        ["--config", ESLINT_CONFIG, "--format", "json", ...files],
        { cwd: repoRoot, encoding: "utf8" },
      ),
    );
    const fromAppsWeb = parse(
      spawnSync(
        ESLINT_BIN,
        [
          "--format",
          "json",
          ...files.map((file) => relative(appsWeb, join(repoRoot, file))),
        ],
        { cwd: appsWeb, encoding: "utf8" },
      ),
    );

    expect([...fromRoot, ...fromAppsWeb].map(isIgnored)).toEqual([
      true,
      false,
      true,
      false,
    ]);
  }, 60_000);
});

describe("root package.json's lint-staged wiring for apps/web (#2418)", () => {
  /**
   * Reads the real wiring out of the real `package.json` — not a copy of it —
   * so this fails loudly if the entry is ever reverted to the pre-#2418 form
   * (`"eslint --fix --config apps/web/eslint.config.mjs"`, no `cd`, no `"$@"`)
   * instead of quietly testing a string that no longer matches what ships.
   * `--fix-dry-run` stands in for `--fix` only so this can run against real
   * tracked files without ever writing to them — `no-restricted-syntax` has
   * no autofix, so nothing about what's under test (whether `cd apps/web` and
   * `"$@"` are still wired through) changes by swapping it in.
   */
  const readLintStagedFontSizeScript = (): string => {
    const pkg = S.decodeUnknownSync(
      S.fromJsonString(
        S.Struct({
          "lint-staged": S.Record(S.String, S.Array(S.String)),
        }),
      ),
    )(readFileSync(join(repoRoot, "package.json"), "utf8"));
    const [command] = pkg["lint-staged"]["apps/web/**/*.{js,jsx,ts,tsx}"] ?? [];
    const match = command?.match(/^sh -c '(.+)' --$/);
    if (!match) {
      throw new Error(
        `root package.json's lint-staged entry for apps/web JS/TS files is no ` +
          `longer the "cd apps/web && …" wrapper this test expects (#2418): ` +
          `${command}`,
      );
    }
    return match[1].replace(" --fix", " --fix-dry-run");
  };

  const runLintStagedFontSizeCommand = (files: string[]) =>
    spawnSync("sh", ["-c", readLintStagedFontSizeScript(), "--", ...files], {
      cwd: repoRoot,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${join(repoRoot, "node_modules", ".bin")}:${process.env.PATH ?? ""}`,
      },
    });

  // Must stay under web `src/` (the type-ramp rule only applies to
  // `**/src/**`), but in a folder the web tsconfig `exclude`s, the `lint`
  // script ignores and .gitignore lists — a parallel tsgo/next build/eslint
  // must never see a probe mid-test (#3723).
  const probeDir = join(repoRoot, "apps", "web", "src", "__wiring-probes__");

  beforeAll(() => {
    mkdirSync(probeDir, { recursive: true });
  });

  afterAll(() => {
    rmSync(probeDir, { recursive: true, force: true });
  });

  it("passes a real frozen violation, linted the way lint-staged lints it", () => {
    const suppressions = S.decodeUnknownSync(
      S.fromJsonString(S.Record(S.String, S.Unknown)),
    )(
      readFileSync(
        join(repoRoot, "apps", "web", "eslint-suppressions.json"),
        "utf8",
      ),
    );
    const [suppressedRelPath] = Object.keys(suppressions);
    const absolute = join(repoRoot, "apps", "web", suppressedRelPath);

    const result = runLintStagedFontSizeCommand([absolute]);

    // Fails before #2418's fix: cwd=repo root computes the wrong relative
    // key, the suppression never matches, and this exits non-zero instead.
    expect(result.status).toBe(0);
  }, 30_000);

  it("fails a brand-new off-ramp literal, linted the way lint-staged lints it", () => {
    const probe = join(
      probeDir,
      "__pre-commit-wiring-probe-new-violation__.tsx",
    );
    writeFileSync(probe, 'export const Probe = "text-[9px]";\n');
    try {
      const result = runLintStagedFontSizeCommand([probe]);

      expect(result.status).not.toBe(0);
    } finally {
      rmSync(probe, { force: true });
    }
  }, 30_000);

  it('only lints the file it was given — proves "$@" is threaded through, not dropped', () => {
    const target = join(probeDir, "__pre-commit-wiring-probe-target__.tsx");
    const other = join(probeDir, "__pre-commit-wiring-probe-other__.tsx");
    writeFileSync(target, "export const Target = 1;\n");
    writeFileSync(other, 'export const Other = "text-[9px]";\n');
    try {
      // If the script ever drops `"$@"`, `eslint --fix-dry-run` (no target)
      // falls back to its default of "." from `apps/web` and picks up
      // `other`'s violation too, even though only `target` was "staged".
      const result = runLintStagedFontSizeCommand([target]);

      expect(result.status).toBe(0);
    } finally {
      rmSync(target, { force: true });
      rmSync(other, { force: true });
    }
  }, 30_000);
});
