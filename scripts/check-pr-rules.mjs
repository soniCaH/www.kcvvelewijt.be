#!/usr/bin/env node
// The pull request job (#3973): what the `commit-msg` hook cannot see, because a squash merge
// takes its commit message from the pull request, not from a commit.
//
//   R67  the title is a conventional commit with a scope from `commitlint.config.js`
//   R68  the body closes its issue (`Closes #N`)
//   R179 the head ref is `feat/issue-<N>`, or a bot prefix (`renovate/`, `imgbot`)
//   R66  no commit of the pull request has a `Co-Authored-By` or "Generated with Claude Code" line
//   R70  no baseline commit of the pull request has a `[skip ci]` marker
//   R166 the pull request touches no frozen research document
//
// A bot's pull request is exempt from the title and body rules (Renovate writes an emoji before the
// type, ImgBot writes no scope). Only the commits of this pull request are read (`base..head`), so
// the old history is never a break. The workflow passes everything through `env:`, never through
// `${{ }}` inside `run:`; `.github/workflows/pr-rules.yml` is the only caller, and it is not a
// required check (`docs/agents/branch-protection.md`).
//
// Gaps, one line each: a fork pull request is read like any other; the title check runs commitlint
// and then asks for a scope itself, because the commit-msg hook allows a scope-less commit.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

// --- R166: the frozen research documents ----------------------------------------------------------

// A named constant, not a read of `docs/research/README.md`: that file names the frozen documents in
// prose and links, and parsing prose is the check that breaks. The list holds every document the
// README calls frozen (the nine frozen test-suite documents, the coverage audit, the five old-stack
// documents, the code audit and the content question). `check-repo-rules.test.mjs` fails when a
// document the README links in those sections is missing here. The flake ledger is the one live file
// and is not on the list; the README is the index, also live. The earlier website corpus (club
// research, `decision-sheet.md`, `handoff.md`) is not called frozen by the README and is not listed.
// There is no label escape: a correction is a new dated document, and adding one is no break.
export const FROZEN_RESEARCH = [
  "docs/research/agent-layer-suite-command-sweep.md",
  "docs/research/ci-for-a-turborepo-monorepo.md",
  "docs/research/e2e-determinism.md",
  "docs/research/jeugd-grid-twelfth-tile.md",
  "docs/research/old-stack/aws-account-inventory.md",
  "docs/research/old-stack/calendar-feed-redirects.md",
  "docs/research/old-stack/drupal-kcvv-data-api.md",
  "docs/research/old-stack/netlify-old-site.md",
  "docs/research/old-stack/old-api-callers.md",
  "docs/research/parse-dont-validate.md",
  "docs/research/test-layer-balance.md",
  "docs/research/test-layer-coverage-audit.md",
  "docs/research/test-suite-inventory.md",
  "docs/research/testmode-spike.md",
  "docs/research/vitest-runner-and-environment.md",
  "docs/research/vr-diff-story-map.md",
  "docs/research/vr-tooling-and-determinism.md",
];

export const frozenResearchBreaks = (changedFiles, frozen = FROZEN_RESEARCH) =>
  changedFiles
    .filter((file) => frozen.includes(file))
    .map(
      (file) =>
        `${file} is a frozen research document: a correction is a new dated document, not an edit`,
    );

// --- R179: the head ref ---------------------------------------------------------------------------

const ISSUE_BRANCH = /^feat\/issue-\d+$/u;
export const BOT_BRANCH_PREFIXES = ["renovate/", "imgbot", "dependabot/"];

export const headRefBreaks = (headRef) =>
  ISSUE_BRANCH.test(headRef) ||
  BOT_BRANCH_PREFIXES.some((prefix) => headRef.startsWith(prefix))
    ? []
    : [
        `branch "${headRef}": an issue branch is feat/issue-<N> (a bot uses its own prefix: ${BOT_BRANCH_PREFIXES.join(", ")})`,
      ];

// --- R67: the title -------------------------------------------------------------------------------

const SCOPED_HEADER = /^[a-z]+\([a-z][a-z-]*\)!?: \S/u;

// The real commitlint (the `commit-msg` hook's rules), fed the title on stdin. Returns the problems
// it printed, or nothing when the title passes.
export const commitlint = (message) => {
  try {
    execFileSync(path.join(repoRoot, "node_modules/.bin/commitlint"), [], {
      cwd: repoRoot,
      input: message,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    });
    return [];
  } catch (error) {
    const problems = `${error.stdout ?? ""}`
      .split("\n")
      .filter((line) => /^✖\s+(?!found \d+ problems)/u.test(line))
      .map((line) => line.replace(/^✖\s+/u, "").trim());
    // A crash (no binary, no config) has no ✖ line and must not read as a pass.
    return problems.length > 0
      ? problems
      : [`commitlint failed: ${error.message.split("\n")[0]}`];
  }
};

export const titleBreaks = (title, lint = commitlint) => {
  const problems = lint(title);
  const scope = SCOPED_HEADER.test(title)
    ? []
    : ["no scope: the title is `type(scope): subject`"];
  return [...problems, ...scope].map((problem) => `title: ${problem}`);
};

// --- R68: the body --------------------------------------------------------------------------------

// GitHub closes the issue on any of its closing keywords; `Closes #N` is the house form. An HTML
// comment is not read by GitHub, so it is not read here either.
const CLOSES = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+#\d+\b/iu;

export const bodyBreaks = (body) =>
  CLOSES.test(body.replace(/<!--[\s\S]*?-->/gu, ""))
    ? []
    : ["body: no `Closes #N` line: a pull request closes its issue"];

// --- R66, R70: the commits of the pull request ----------------------------------------------------

const CO_AUTHORED = /^co-authored-by:/imu;
const GENERATED_WITH = /generated with \[?claude code/iu;
const SKIP_CI =
  /\[(?:skip ci|ci skip|no ci|skip actions|actions skip)\]|^skip-checks:\s*true/imu;
const BASELINES = "apps/web/test/vr/__snapshots__/";

// A baseline commit touches the VR baselines or says "baseline" in its subject: GitHub CI has to run
// on it, to verify the new baselines.
const isBaselineCommit = ({ message, files }) =>
  files.some((file) => file.startsWith(BASELINES)) ||
  /\bbaselines?\b/iu.test(message.split("\n")[0]);

export const commitBreaks = (commits) =>
  commits.flatMap((commit) => {
    const where = `commit ${commit.sha.slice(0, 9)}`;
    return [
      ...(CO_AUTHORED.test(commit.message) ||
      GENERATED_WITH.test(commit.message)
        ? [
            `${where}: a Co-Authored-By or "Generated with Claude Code" line (R66)`,
          ]
        : []),
      ...(SKIP_CI.test(commit.message) && isBaselineCommit(commit)
        ? [`${where}: a baseline commit says [skip ci] (R70)`]
        : []),
    ];
  });

// --- the job --------------------------------------------------------------------------------------

export const isBot = (author) => /\[bot\]$/iu.test(author);

// `git` is injected: it takes the arguments and returns stdout.
export const prBreaks = (
  { title, body, headRef, author, baseSha, headSha },
  { git, lint = commitlint },
) => {
  const bot = isBot(author);
  const shas = git(["rev-list", `${baseSha}..${headSha}`])
    .split("\n")
    .filter(Boolean);
  const commits = shas.map((sha) => ({
    sha,
    message: git(["show", "-s", "--format=%B", sha]),
    files: git(["diff-tree", "--no-commit-id", "--name-only", "-r", sha])
      .split("\n")
      .filter(Boolean),
  }));
  const changed = git([
    "diff",
    "--name-only",
    "--no-renames",
    `${baseSha}...${headSha}`,
  ])
    .split("\n")
    .filter(Boolean);
  return [
    ...(bot ? [] : titleBreaks(title, lint)),
    ...(bot ? [] : bodyBreaks(body)),
    ...headRefBreaks(headRef),
    ...commitBreaks(commits),
    ...frozenResearchBreaks(changed),
  ];
};

const main = () => {
  const { TITLE, BODY, HEAD_REF, AUTHOR, BASE_SHA, HEAD_SHA } = process.env;
  if ([TITLE, HEAD_REF, AUTHOR, BASE_SHA, HEAD_SHA].some((v) => !v)) {
    console.error(
      "TITLE, HEAD_REF, AUTHOR, BASE_SHA and HEAD_SHA must all be set (BODY may be empty).",
    );
    process.exit(2);
  }
  const git = (args) =>
    execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" });
  const breaks = prBreaks(
    {
      title: TITLE,
      body: BODY ?? "",
      headRef: HEAD_REF,
      author: AUTHOR,
      baseSha: BASE_SHA,
      headSha: HEAD_SHA,
    },
    { git },
  );
  if (breaks.length > 0) {
    console.error(breaks.join("\n"));
    console.error(`\n${breaks.length} pull request rule(s) broken.`);
    process.exit(1);
  }
  console.log("pull request rules ok");
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
