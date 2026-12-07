#!/usr/bin/env node
// The pull request job (#3973): what the `commit-msg` hook cannot see, because a squash merge
// takes its commit message from the pull request, not from a commit.
//
//   R67  the title is a conventional commit with a scope from `commitlint.config.js`
//   R68  the body closes its issue (`Closes #N`), or says `Part of #N` when it is one part of an issue
//   R179 the head ref is `feat/issue-<N>`, or a bot prefix (`renovate/`, `imgbot`, `dependabot/`)
//   R66  no commit of the pull request has a `Co-Authored-By` or "Generated with Claude Code" line
//   R70  no baseline commit of the pull request has a `[skip ci]` marker
//   R166 the pull request touches no frozen research document
//   R69  a pull request that changes VR baselines has a `## VR baselines` section in its body
//   R151 a pull request that touches the fixture pool lists every changed image (shape, slug, source `_id`)
//
// A bot's pull request is exempt from the title and body rules (Renovate writes an emoji before the
// type, ImgBot writes no scope). Only the commits of this pull request are read (the head commit and
// what it has that `origin/<base>` has not), so the old history is never a break; the base is read by
// name, not by the `base.sha` of the event, which goes stale when main moves. The workflow passes
// everything through `env:`, never through `${{ }}` inside `run:`; `.github/workflows/pr-rules.yml` is
// the only caller, and it is not a required check (`docs/agents/branch-protection.md`).
//
// Gaps, one line each: a fork pull request is read like any other; the title check runs commitlint
// and then asks for a scope itself, because the commit-msg hook allows a scope-less commit; R66 also
// fails a commit made with GitHub's "Commit suggestion" button (it adds a `Co-authored-by:` trailer),
// on purpose, since the rule bans the line and this job is not required; R70 here reads older commits
// only: GitHub skips every workflow when the head commit says `[skip ci]`, so that one is held by
// `.husky/skip-ci-guard.sh`, and a head commit made outside the hooks stays a gap; R151 asks for the three
// values of each image in the body, not that they sit on one line, and a deleted image needs no entry.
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
// documents, the code audit and the content question). `check-pr-rules.test.mjs` fails when a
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

// What commitlint printed: its `✖` lines, without the summary line ("found 2 problems, 0 warnings").
// On GitHub Actions the output is coloured whatever the child's environment says (the colour library
// switches on for `CI`), so the escape codes come off first.
const ANSI = /\u001b\[[0-9;]*m/gu;
export const parseCommitlint = (output) =>
  output
    .replace(ANSI, "")
    .split("\n")
    .filter((line) => /^✖\s+(?!\s|found \d+ problems)/u.test(line))
    .map((line) => line.replace(/^✖\s+/u, "").trim());

// The real commitlint (the `commit-msg` hook's rules), fed the title on stdin. Returns the problems
// it printed, or nothing when the title passes.
export const commitlint = (message) => {
  try {
    execFileSync(path.join(repoRoot, "node_modules/.bin/commitlint"), [], {
      cwd: repoRoot,
      input: message,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" },
    });
    return [];
  } catch (error) {
    const problems = parseCommitlint(
      `${error.stdout ?? ""}${error.stderr ?? ""}`,
    );
    // A crash (no binary, no config) has no ✖ line and must not read as a pass.
    return problems.length > 0
      ? problems
      : [
          `commitlint failed: ${`${error.message}\n${error.stderr ?? ""}`.trim().replace(/\s+/gu, " ").slice(0, 300)}`,
        ];
  }
};

// A squash merge makes the title the commit on main and appends ` (#<number>)`, so the title is
// linted as that commit will be: a 95-character title passes alone and breaks the 100-character
// header on main. The scope is asked for here, since the hook allows a commit with none; a scope that
// is present but unknown or malformed is commitlint's to report.
export const titleBreaks = (title, number, lint = commitlint) => {
  const problems = lint(`${title} (#${number})`);
  // Commitlint ignores `Merge pull request ...` and `Revert ...` headers, so the shape is read here too.
  const scope = /^[^(:\s]*\(\s*\)/u.test(title)
    ? ["empty scope: the title is `type(scope): subject`"]
    : /^[^(:\s]*!?:/u.test(title)
      ? ["no scope: the title is `type(scope): subject`"]
      : /^[^\s(:]+\([^)\s]+\)!?:/u.test(title)
        ? []
        : ["not a `type(scope): subject` header"];
  return [...problems, ...scope].map((problem) => `title: ${problem}`);
};

// --- R68: the body --------------------------------------------------------------------------------

// GitHub closes the issue on any of its closing keywords; `Closes #N` is the house form. It reads
// the issue as `#N`, `owner/repo#N` or the issue URL, and it ignores a keyword in an HTML comment, a
// code fence or an inline code span, so this does too. `Part of #N` is the line of a pull request
// that is one part of an issue (`docs/agents/issue-tracker.md`): it must not close it.
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
const issueRef = (repo) =>
  `(?:#\\d+|${escapeRegExp(repo)}#\\d+|https://github\\.com/${escapeRegExp(repo)}/issues/\\d+)`;

const FENCE = /^[ \t]*((`|~)\2{2,})[^\n]*\n[\s\S]*?^[ \t]*\1\2*[ \t]*$/gmu;

// What a reader of the body sees outside HTML comments. A scan with `indexOf`, not a replace: the
// first `<!--` opens a comment, the first `-->` after it closes it (a second `<!--` inside does not),
// and an unclosed one hides the rest of the body, as on GitHub. The text is scanned again after a
// comment is cut out, since the pieces around it can join into a new one (`<!<!-- a -->-- x -->`).
const stripHtmlComments = (text) => {
  const start = text.indexOf("<!--");
  if (start < 0) return text;
  const end = text.indexOf("-->", start + 4);
  return stripHtmlComments(
    end < 0 ? text.slice(0, start) : text.slice(0, start) + text.slice(end + 3),
  );
};

// A code span is a backtick run closed by a run of the same length.
const CODE_SPAN = /(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/gu;

export const bodyBreaks = (body, repo = "soniCaH/www.kcvvelewijt.be") => {
  const text = stripHtmlComments(body)
    .replace(FENCE, "")
    .replace(CODE_SPAN, "");
  const ref = issueRef(repo);
  const closes = new RegExp(
    `\\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?|part of):?\\s+${ref}(?![\\w/])`,
    "iu",
  );
  return closes.test(text)
    ? []
    : [
        "body: no `Closes #N` line (or `Part of #N` when this is one part of an issue): a pull request names its issue",
      ];
};

// --- R69: the VR baselines section -----------------------------------------------------------------

const BASELINES_DIR = "apps/web/test/vr/__snapshots__/";
const BASELINES_SECTION = /^##[ \t]+VR baselines[ \t]*$/imu;

// The reviewer sees the intentional visual scope at a glance (`docs/agents/testing-ops.md`). A heading
// in an HTML comment or a fenced example is not seen, so it does not count (`visibleBody`).
// What a reader of the body sees as text: the lines outside a code fence and outside an HTML comment. A
// fence opens at three backticks or tildes and closes at a line of the same character at least as long;
// one that never closes runs to the end, as on GitHub. A `<!--` inside a fence is code, not a comment, and
// a fence inside a comment is not a fence.
// A line without its HTML comments, and whether one is still open at its end. A scan with `indexOf`, not a
// replace: the first `<!--` opens a comment and the first `-->` after it closes it, and the line is scanned
// again after a cut, since the pieces around it can join into a new opener (`<!<!-- a -->-- x -->`).
const cutComments = (line, inComment) => {
  if (inComment) {
    const end = line.indexOf("-->");
    return end < 0
      ? { text: "", comment: true }
      : cutComments(line.slice(end + 3), false);
  }
  const start = line.indexOf("<!--");
  if (start < 0) return { text: line, comment: false };
  const end = line.indexOf("-->", start + 4);
  return end < 0
    ? { text: line.slice(0, start), comment: true }
    : cutComments(line.slice(0, start) + line.slice(end + 3), false);
};

export const visibleBody = (body) => {
  const state = body.split("\n").reduce(
    (acc, line) => {
      if (acc.comment) {
        const cut = cutComments(line, true);
        return {
          ...acc,
          comment: cut.comment,
          lines: [...acc.lines, cut.text],
        };
      }
      const fence = /^ {0,3}(`{3,}|~{3,})/u.exec(line);
      if (acc.fence) {
        const closes =
          fence !== null &&
          fence[1][0] === acc.fence[0] &&
          fence[1].length >= acc.fence.length &&
          /^ {0,3}(`+|~+)\s*$/u.test(line);
        return closes ? { ...acc, fence: null } : acc;
      }
      if (fence) return { ...acc, fence: fence[1] };
      // Comments that open and close on this line go; one that stays open hides the lines after it.
      const cut = cutComments(line, false);
      return { ...acc, comment: cut.comment, lines: [...acc.lines, cut.text] };
    },
    { lines: [], fence: null, comment: false },
  );
  return state.lines.join("\n");
};

export const baselineSectionBreaks = (changedFiles, body) =>
  changedFiles.some((file) => file.startsWith(BASELINES_DIR)) &&
  !BASELINES_SECTION.test(visibleBody(body))
    ? [
        "body: the pull request changes VR baselines and has no `## VR baselines` section listing them and why",
      ]
    : [];

// --- R151: the fixture pool -------------------------------------------------------------------------

const POOL_DIR = "apps/web/test/fixtures/images/";
export const POOL_MANIFEST = `${POOL_DIR}manifest.json`;

// The club owner signs off the pictures before merge, so each image the pull request adds or changes is
// in the body with its shape, its slug and its source `_id`. `manifest` is the head's manifest.
// A value stands alone in the body: `ab` is not found in `about`, nor `shape` in `shape-x`.
const hasValue = (text, value) =>
  new RegExp(`(?<![\\w-])${escapeRegExp(value)}(?![\\w-])`, "u").test(text);

export const fixtureBodyBreaks = (changedFiles, manifest, body) => {
  const seen = stripHtmlComments(body);
  return changedFiles
    .filter((file) => file.startsWith(POOL_DIR) && file.endsWith(".webp"))
    .map((file) =>
      manifest.fixtures.find(
        (entry) => entry.filename === file.slice(POOL_DIR.length),
      ),
    )
    .filter(Boolean)
    .flatMap((entry) => {
      const missing = [
        ["shape", entry.shape],
        ["slug", entry.slug],
        ["source _id", entry.sourceId],
      ].filter(([, value]) => !hasValue(seen, value));
      return missing.length === 0
        ? []
        : [
            `body: the pull request touches the fixture ${entry.filename} and does not list its ${missing.map(([label]) => label).join(", ")}`,
          ];
    });
};

// --- R66, R70: the commits of the pull request ----------------------------------------------------

const CO_AUTHORED = /^co-authored-by:/imu;
const GENERATED_WITH = /^[^\w\n]*generated with \[?claude code/imu;
const SKIP_CI =
  /\[(?:skip ci|ci skip|no ci|skip actions|actions skip)\]|^skip-checks:\s*true/imu;
const BASELINES = "apps/web/test/vr/__snapshots__/";

// A baseline commit is one that changes a file under the VR baselines: GitHub CI has to run on it, to
// verify the new baselines. A subject that says "baselines" proves nothing, and a message that quotes
// the marker to describe the rule is no baseline commit.
const isBaselineCommit = ({ files }) =>
  files.some((file) => file.startsWith(BASELINES));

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

// One `git log` call: each commit is `\x1e<sha>\x1f<message>\x1f`, then its file names. A record
// separator and a unit separator cannot be in a commit message that git accepted.
const COMMITS = ["--format=%x1e%H%x1f%B%x1f", "--name-only"];

export const parseCommits = (log) =>
  log
    .split("\x1e")
    .filter((record) => record.trim() !== "")
    .map((record) => {
      const [sha, message, files = ""] = record.split("\x1f");
      return {
        sha: sha.trim(),
        message,
        files: files.split("\n").filter(Boolean),
      };
    });

// `git` is injected: it takes the arguments and returns stdout. The range is the head commit and
// whatever `origin/<baseRef>` does not have, never the `base.sha` of the event.
export const prBreaks = (
  { title, number, body, repo, headRef, baseRef, author, headSha },
  { git, lint = commitlint },
) => {
  const bot = isBot(author);
  const commits = parseCommits(
    git(["log", headSha, "--not", `origin/${baseRef}`, ...COMMITS]),
  );
  const changed = git([
    "diff",
    "--name-only",
    "--no-renames",
    `origin/${baseRef}...${headSha}`,
  ])
    .split("\n")
    .filter(Boolean);
  const poolTouched = changed.some(
    (file) => file.startsWith(POOL_DIR) && file.endsWith(".webp"),
  );
  return [
    ...(bot ? [] : titleBreaks(title, number, lint)),
    ...(bot ? [] : bodyBreaks(body, repo)),
    ...(bot ? [] : baselineSectionBreaks(changed, body)),
    ...(bot || !poolTouched
      ? []
      : fixtureBodyBreaks(
          changed,
          JSON.parse(git(["show", `${headSha}:${POOL_MANIFEST}`])),
          body,
        )),
    ...headRefBreaks(headRef),
    ...commitBreaks(commits),
    ...frozenResearchBreaks(changed),
  ];
};

const main = () => {
  const { TITLE, PR_NUMBER, BODY, HEAD_REF, BASE_REF, AUTHOR, HEAD_SHA } =
    process.env;
  if (
    [TITLE, PR_NUMBER, HEAD_REF, BASE_REF, AUTHOR, HEAD_SHA].some((v) => !v)
  ) {
    console.error(
      "TITLE, PR_NUMBER, HEAD_REF, BASE_REF, AUTHOR and HEAD_SHA must all be set (BODY may be empty).",
    );
    process.exit(2);
  }
  const git = (args) =>
    execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" });
  const breaks = prBreaks(
    {
      title: TITLE,
      number: PR_NUMBER,
      body: BODY ?? "",
      repo: process.env.GITHUB_REPOSITORY || undefined,
      headRef: HEAD_REF,
      baseRef: BASE_REF,
      author: AUTHOR,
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
