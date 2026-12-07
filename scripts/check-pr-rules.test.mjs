// Run with `pnpm test:doc-paths` (node:test, no dependencies).
//
// The pull request job of #3973 (`.github/workflows/pr-rules.yml` calls `check-pr-rules.mjs`): R67 the
// title, R68 the body, R179 the head ref, R66 and R70 the commits, R166 the frozen research documents; and
// of #4009: R69 the `## VR baselines` section and R151 the fixture images listed in the body.
// Each rule is a pure function, proven on a bad and a good sample, then the job is run as a whole on
// a bad pull request (red) and on a Renovate pull request (green). Live pull requests are not used.
//
// Gaps, one line each: R66 and R70 read the commits of the pull request, not the squash message that
// GitHub builds from the title and body (the title and body rules hold that one); the real-repo scan of
// R166 reads the list against the README, since only a pull request has a diff; R70 on the head commit
// is the commit-msg hook's (`.husky/skip-ci-guard.sh`, tested below), and a head commit made outside
// the hooks is the gap.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { listTracked } from "./check-doc-paths.mjs";
import {
  bodyBreaks,
  commitBreaks,
  FROZEN_RESEARCH,
  frozenResearchBreaks,
  headRefBreaks,
  baselineSectionBreaks,
  visibleBody,
  fixtureBodyBreaks,
  isBot,
  parseCommitlint,
  parseCommits,
  prBreaks,
  titleBreaks,
} from "./check-pr-rules.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const tracked = listTracked(repoRoot);
const readme = readFileSync(
  path.join(repoRoot, "docs/research/README.md"),
  "utf8",
);

const GOOD = {
  title: "feat(config): repo rules become checks (#3973)",
  body: "Closes #3973\n\n## Changes\n- a check",
  number: "4047",
  headRef: "feat/issue-3973",
  baseRef: "main",
  author: "soniCaH",
  headSha: "head",
};
// What Renovate opens: an emoji before the type, a body with no closing line, its own branch.
const RENOVATE = {
  title: "⬆️ chore(deps): update storybook to v10.6.9",
  body: "This PR contains the following updates.",
  number: "4001",
  headRef: "renovate/storybook-monorepo",
  baseRef: "main",
  author: "kcvv-elewijt-ci-bot[bot]",
  headSha: "head",
};

// A fake `git`: the log of the range (the format `check-pr-rules.mjs` asks for) and the changed files.
const logOf = (commits) =>
  commits
    .map((c) => `\x1e${c.sha}\x1f${c.message}\x1f\n\n${c.files.join("\n")}\n`)
    .join("");
const fakeGit =
  ({ commits = [], changed = [], manifest = { fixtures: [] } } = {}) =>
  (args) => {
    if (args[0] === "log") return logOf(commits);
    if (args[0] === "diff") return changed.join("\n");
    if (args[0] === "show") return JSON.stringify(manifest);
    throw new Error(`unexpected git ${args.join(" ")}`);
  };

describe("R67 a pull request title is a conventional commit with a scope from commitlint.config.js", () => {
  const cases = [
    ["feat: no scope", /no scope/u],
    ["feat(nope): an unknown scope", /scope must be one of/u],
    ["wibble(config): an unknown type", /type must be one of/u],
    ["feat(config): Sentence case subject", /sentence-case/u],
    ["Update the thing", /./u],
    ["⬆️ chore(deps): update x", /./u],
  ];

  // One test per title: a real commitlint run is about a third of a second.
  cases.forEach(([title, pattern]) =>
    it(`reports the title "${title}"`, () => {
      const breaks = titleBreaks(title, "12");
      assert.ok(
        breaks.some((b) => pattern.test(b)),
        `${breaks.join(" / ") || "no break"}`,
      );
    }),
  );

  it("reads the shape of a title that commitlint ignores, such as a merge or a revert header", () => {
    const quiet = () => [];
    assert.equal(
      titleBreaks("Merge pull request #12 from owner/topic", "13", quiet)
        .length,
      1,
    );
    assert.equal(titleBreaks('Revert "feat(x): y"', "13", quiet).length, 1);
    assert.equal(titleBreaks("Update the thing", "13", quiet).length, 1);
    assert.deepEqual(titleBreaks("feat(Foo): x", "13", quiet), []);
  });

  it("passes a title with a type, a scope and a subject", () => {
    assert.deepEqual(titleBreaks(GOOD.title, "12"), []);
    assert.deepEqual(titleBreaks("fix(deps-dev): bump a thing", "12"), []);
  });

  it("lints the title as the squash commit will read it, with the pull request number appended", () => {
    const asked = [];
    titleBreaks("feat(config): a thing", "4047", (message) => {
      asked.push(message);
      return [];
    });
    assert.deepEqual(asked, ["feat(config): a thing (#4047)"]);
    // A 95-character header fits alone and breaks the 100-character limit on main.
    const header = `feat(config): ${"a".repeat(81)}`;
    assert.equal(header.length, 95);
    assert.ok(
      titleBreaks(header, "4047").some((b) => /100 characters/u.test(b)),
    );
    assert.deepEqual(
      titleBreaks(`feat(config): ${"a".repeat(70)}`, "4047"),
      [],
    );
  });

  it("gives a missing scope, an empty scope and an unknown scope each their own message", () => {
    const quiet = () => [];
    assert.deepEqual(titleBreaks("feat: x", "1", quiet), [
      "title: no scope: the title is `type(scope): subject`",
    ]);
    assert.deepEqual(titleBreaks("feat!: x", "1", quiet).length, 1);
    assert.deepEqual(titleBreaks("feat(): x", "1", quiet), [
      "title: empty scope: the title is `type(scope): subject`",
    ]);
    // A scope that is there but unknown is commitlint's to report, not a "no scope".
    assert.deepEqual(titleBreaks("feat(nope): x", "1", quiet), []);
    assert.ok(
      !titleBreaks("feat(nope): x", "1", () => [
        "scope must be one of [news]",
      ]).some((b) => /no scope/u.test(b)),
    );
  });

  it("reads commitlint's coloured output, as it prints on GitHub Actions", () => {
    const stdout =
      "\u001b[90m⧗\u001b[39m   input: feat(nope): x\n\u001b[31m✖\u001b[39m   scope must be one of [news] \u001b[90m[scope-enum]\u001b[39m\n\u001b[31m✖\u001b[39m   found 1 problems, 0 warnings\n";
    assert.deepEqual(parseCommitlint(stdout), [
      "scope must be one of [news] [scope-enum]",
    ]);
    // Colour on the line the summary sits on does not turn it into a break either.
    assert.deepEqual(
      parseCommitlint("\u001b[31m✖\u001b[39m   found 2 problems, 0 warnings"),
      [],
    );
  });

  it("reads a crashing commitlint as a break, never as a pass", () => {
    const crashed = titleBreaks("feat(config): fine", "1", () => [
      "commitlint failed: not found",
    ]);
    assert.equal(crashed.length, 1);
  });

  it("keeps commitlint's problem lines and drops its summary line", () => {
    const stdout =
      "⧗   --- input ---\nfeat(nope): x\n✖   scope must be one of [news] [scope-enum]\n✖   subject may not end with full stop [subject-full-stop]\n\n✖   found 2 problems, 0 warnings\nⓘ   Get help\n";
    assert.deepEqual(parseCommitlint(stdout), [
      "scope must be one of [news] [scope-enum]",
      "subject may not end with full stop [subject-full-stop]",
    ]);
  });
});

describe("R68 a pull request body closes its issue with Closes #N", () => {
  it("reads a comment that only appears once another is removed, and a multi-backtick code span", () => {
    // Removing the inner comment joins `<!` and `-- ...-->` into a new one: strip until stable.
    assert.equal(bodyBreaks("<!<!-- a -->-- Closes #12 -->").length, 1);
    // An unclosed comment hides the rest of the body on GitHub, so a line after it does not count.
    assert.equal(bodyBreaks("<!-- Closes #12").length, 1);
    assert.equal(bodyBreaks("Text\n<!-- note\nCloses #12").length, 1);
    // A second opening inside a comment does not end it; the first closing does.
    assert.equal(bodyBreaks("<!-- a <!-- Closes #12 -->").length, 1);
    assert.deepEqual(bodyBreaks("<!-- a <!-- b -->\nCloses #12"), []);
    // A real line after a closed comment, or between two, counts.
    assert.deepEqual(bodyBreaks("<!-- note -->\nCloses #12"), []);
    assert.deepEqual(bodyBreaks("<!-- a -->\nCloses #12\n<!-- b -->"), []);
    assert.equal(bodyBreaks("``Closes #12``").length, 1);
    assert.equal(bodyBreaks("``` Closes #12 ```").length, 1);
    assert.equal(bodyBreaks("`` a ` b Closes #12 ``").length, 1);
    // Prose around a span still counts, and so does a real line after one.
    assert.deepEqual(bodyBreaks("`x` and `y`\n\nCloses #12"), []);
    assert.deepEqual(bodyBreaks("A ` lonely tick\nCloses #12"), []);
  });

  it("reports a body with no closing line, a bare number and a commented-out line", () => {
    assert.equal(bodyBreaks("").length, 1);
    assert.equal(bodyBreaks("## Changes\n- a thing\n\nSee #12").length, 1);
    assert.equal(bodyBreaks("Closes 12").length, 1);
    assert.equal(bodyBreaks("<!-- Closes #12 -->").length, 1);
  });

  it("does not read a keyword that GitHub ignores: in a code fence or an inline code span", () => {
    assert.equal(bodyBreaks("Text\n\n```text\nCloses #12\n```\n").length, 1);
    assert.equal(bodyBreaks("~~~\nCloses #12\n~~~").length, 1);
    assert.equal(bodyBreaks("Write `Closes #12` in the body.").length, 1);
    // The real line after a fence still counts.
    assert.deepEqual(bodyBreaks("```\nx\n```\n\nCloses #12"), []);
  });

  it("reads an issue of another repository as no closing of this one", () => {
    assert.equal(bodyBreaks("Closes other/repo#12").length, 1);
    assert.equal(
      bodyBreaks("Closes https://github.com/other/repo/issues/12").length,
      1,
    );
  });

  it("passes Closes #N and GitHub's other closing keywords, anywhere in the body", () => {
    assert.deepEqual(bodyBreaks("Closes #12"), []);
    assert.deepEqual(bodyBreaks("## Changes\n- x\n\ncloses #12\n"), []);
    assert.deepEqual(bodyBreaks("Fixes #7"), []);
  });

  it("passes the forms GitHub reads: owner/repo#N and a full issue URL of this repository", () => {
    assert.deepEqual(bodyBreaks("Closes soniCaH/www.kcvvelewijt.be#12"), []);
    assert.deepEqual(
      bodyBreaks(
        "Closes https://github.com/soniCaH/www.kcvvelewijt.be/issues/12",
      ),
      [],
    );
    assert.deepEqual(bodyBreaks("Closes other/repo#12", "other/repo"), []);
  });

  it("passes Part of #N: one part of a multi-pull-request issue must not close it", () => {
    assert.deepEqual(bodyBreaks("## Changes\n- x\n\nPart of #12"), []);
    assert.deepEqual(bodyBreaks("part of soniCaH/www.kcvvelewijt.be#12"), []);
    assert.equal(bodyBreaks("This is a part of the plan #12").length, 1);
  });
});

describe("R179 an issue branch is feat/issue-N, and a bot uses its own prefix", () => {
  it("reports proto/x, a research branch and an issue branch with a suffix or no number", () => {
    ["proto/x", "research/prose-rules-ledger", "prototype/x", "main"].forEach(
      (ref) => assert.equal(headRefBreaks(ref).length, 1, ref),
    );
    ["feat/issue-12-more", "feat/issue-", "fix/issue-12", "feat/x"].forEach(
      (ref) => assert.equal(headRefBreaks(ref).length, 1, ref),
    );
  });

  it("passes feat/issue-N and the bot prefixes", () => {
    ["feat/issue-3973", "renovate/storybook-monorepo", "imgbot"].forEach(
      (ref) => assert.deepEqual(headRefBreaks(ref), [], ref),
    );
  });
});

describe("R66 no commit carries a Co-Authored-By or Generated with Claude Code line", () => {
  const commit = (message, files = ["a.ts"]) => ({
    sha: "0123456789abcdef",
    message,
    files,
  });

  it("reports both lines, in any letter case", () => {
    assert.equal(
      commitBreaks([commit("feat(x): y\n\nCo-Authored-By: A <a@b.c>")]).length,
      1,
    );
    assert.equal(
      commitBreaks([commit("feat(x): y\n\nco-authored-by: A <a@b.c>")]).length,
      1,
    );
    assert.equal(
      commitBreaks([
        commit("feat(x): y\n\n🤖 Generated with [Claude Code](https://x)"),
      ]).length,
      1,
    );
    assert.equal(
      commitBreaks([commit("feat(x): y\n\nGenerated with Claude Code")]).length,
      1,
    );
    // GitHub's "Commit suggestion" button adds this trailer; the rule bans the line, so it is red too.
    assert.equal(
      commitBreaks([commit("fix(x): y\n\nCo-authored-by: Reviewer <r@x.y>")])
        .length,
      1,
    );
  });

  it("passes a plain commit and one that only mentions co-authoring in a sentence", () => {
    assert.deepEqual(commitBreaks([commit("feat(x): y\n\nBody text.")]), []);
    assert.deepEqual(
      commitBreaks([
        commit(
          "feat(x): y\n\nThe hook no longer adds a line saying it was Generated with Claude Code.",
        ),
      ]),
      [],
    );
    assert.deepEqual(
      commitBreaks([commit("feat(x): drop the Co-Authored-By trailer rule")]),
      [],
    );
  });
});

describe("R70 no baseline commit says skip ci", () => {
  const commit = (message, files) => ({
    sha: "fedcba9876543210",
    message,
    files,
  });

  it("reports a skip marker on a commit that changes a baseline, wherever the marker sits in the message", () => {
    assert.equal(
      commitBreaks([
        commit("chore(vr): update baselines [skip ci]", [
          "apps/web/test/vr/__snapshots__/a.png",
        ]),
      ]).length,
      1,
    );
    assert.equal(
      commitBreaks([
        commit("test(ui): a story\n\n[ci skip]", [
          "apps/web/test/vr/__snapshots__/x.png",
        ]),
      ]).length,
      1,
    );
    assert.equal(
      commitBreaks([
        commit("chore: x\n\nskip-checks: true", [
          "apps/web/test/vr/__snapshots__/x.png",
        ]),
      ]).length,
      1,
    );
  });

  it("passes a commit that names baselines and quotes the marker but changes no baseline file", () => {
    // The shape of the commit that adds the hook: its subject says baselines, its body quotes the marker.
    assert.deepEqual(
      commitBreaks([
        commit(
          "feat(config): the hook refuses a skip marker on a commit that stages baselines\n\nGitHub skips every workflow when the newest commit says [skip ci].",
          [".husky/commit-msg", ".husky/skip-ci-guard.sh"],
        ),
      ]),
      [],
    );
    assert.deepEqual(
      commitBreaks([commit("chore(vr): update baselines [skip ci]", ["a.ts"])]),
      [],
    );
  });

  it("passes a baseline commit with no marker, and a marker on a commit that is no baseline", () => {
    assert.deepEqual(
      commitBreaks([
        commit("chore(vr): update baselines", [
          "apps/web/test/vr/__snapshots__/x.png",
        ]),
      ]),
      [],
    );
    assert.deepEqual(
      commitBreaks([commit("docs(config): a note [skip ci]", ["README.md"])]),
      [],
    );
  });
});

describe("R70 the commit-msg hook refuses a skip marker on a commit that changes baselines", () => {
  const guard = path.join(repoRoot, ".husky/skip-ci-guard.sh");
  const repo = mkdtempSync(path.join(tmpdir(), "skip-ci-guard-"));
  execFileSync("git", ["init", "-q"], { cwd: repo });
  const stage = (file) => {
    execFileSync("git", ["reset", "-q"], { cwd: repo });
    execFileSync("mkdir", ["-p", path.dirname(path.join(repo, file))]);
    writeFileSync(path.join(repo, file), `${file}\n`);
    execFileSync("git", ["add", file], { cwd: repo });
  };
  const run = (message) => {
    const file = path.join(repo, "MSG");
    writeFileSync(file, message);
    return spawnSync("bash", [guard, file], { cwd: repo, encoding: "utf8" });
  };

  it("refuses every marker form while a baseline is staged", () => {
    stage("apps/web/test/vr/__snapshots__/a/x.png");
    [
      "[skip ci]",
      "[CI SKIP]",
      "[no ci]",
      "[skip actions]",
      "skip-checks: true",
    ].forEach((marker) => {
      const result = run(`chore(vr): update baselines\n\n${marker}\n`);
      assert.equal(result.status, 1, marker);
      assert.match(result.stderr, /skips CI/u);
    });
  });

  it("refuses when the baseline is staged among a very long file list (no broken pipe reads as no match)", () => {
    stage("apps/web/test/vr/__snapshots__/a/x.png");
    const dir = path.join(
      repo,
      "zz-very-long-folder-name-to-fill-the-pipe-buffer",
    );
    execFileSync("mkdir", ["-p", dir]);
    Array.from({ length: 2500 }, (_, i) => i).forEach((i) =>
      writeFileSync(
        path.join(
          dir,
          `file-with-a-long-name-${i}-abcdefghijklmnopqrstuvwxyz.txt`,
        ),
        "",
      ),
    );
    execFileSync(
      "git",
      ["add", "zz-very-long-folder-name-to-fill-the-pipe-buffer"],
      { cwd: repo },
    );
    assert.equal(run("chore(vr): update baselines [skip ci]\n").status, 1);
  });

  it("passes a message with no marker, and a marker when no baseline is staged", () => {
    stage("apps/web/test/vr/__snapshots__/a/x.png");
    assert.equal(run("chore(vr): update baselines\n").status, 0);
    stage("README.md");
    assert.equal(run("docs(config): a note [skip ci]\n").status, 0);
    // A folder that only looks like the baselines.
    stage("apps/web/test/vr/__snapshots__-notes/a.md");
    assert.equal(run("docs(config): a note [skip ci]\n").status, 0);
  });

  it("is called by .husky/commit-msg before commitlint", () => {
    const hook = readFileSync(path.join(repoRoot, ".husky/commit-msg"), "utf8");
    assert.ok(hook.indexOf("skip-ci-guard.sh") > 0);
    assert.ok(hook.indexOf("skip-ci-guard.sh") < hook.indexOf("commitlint"));
    rmSync(repo, { recursive: true, force: true });
  });
});

describe("R166 a pull request touches no frozen research document", () => {
  it("reports an edit of a frozen document, in a sub-folder too, and no label lifts it", () => {
    assert.equal(
      frozenResearchBreaks(["docs/research/test-suite-inventory.md"]).length,
      1,
    );
    assert.equal(
      frozenResearchBreaks([
        "README.md",
        "docs/research/old-stack/netlify-old-site.md",
      ]).length,
      1,
    );
  });

  it("passes the live flake ledger, the README, a new dated document and other folders", () => {
    assert.deepEqual(
      frozenResearchBreaks([
        "docs/research/test-suite-flake-ledger.md",
        "docs/research/README.md",
        "docs/research/a-new-dated-note.md",
        "docs/agents/testing-ops.md",
      ]),
      [],
    );
  });

  it("holds every document the research README calls frozen, and no live one", () => {
    // The README names the frozen documents from its test-suite section on.
    const frozenSections = readme.slice(readme.indexOf("## Test-suite corpus"));
    const linked = Array.from(
      frozenSections.matchAll(/\]\(\.\/([^)#]+\.md)\)/gu),
      (m) => `docs/research/${m[1]}`,
    ).filter((file) => file !== "docs/research/test-suite-flake-ledger.md");
    assert.ok(linked.length >= 17, `read ${linked.length} frozen links`);
    assert.deepEqual(
      linked.filter((file) => !FROZEN_RESEARCH.includes(file)),
      [],
    );
    assert.deepEqual(
      FROZEN_RESEARCH.filter((file) => !linked.includes(file)),
      [],
    );
    assert.deepEqual(
      FROZEN_RESEARCH.filter((file) => !tracked.includes(file)),
      [],
    );
    assert.ok(!FROZEN_RESEARCH.includes("docs/research/README.md"));
  });
});

describe("R69 a pull request that changes VR baselines has a ## VR baselines section", () => {
  const png = "apps/web/test/vr/__snapshots__/ui-button--default--mobile.png";

  it("reports a pull request that changes, adds or deletes a baseline and has no such section", () => {
    const message =
      "body: the pull request changes VR baselines and has no `## VR baselines` section listing them and why";
    assert.deepEqual(baselineSectionBreaks([png], "Closes #1\n\n## Changes"), [
      message,
    ]);
    // A heading in a comment is not seen, a level-3 heading is another heading, and a mention is not one.
    assert.deepEqual(
      baselineSectionBreaks([png], "<!--\n## VR baselines\n-->"),
      [message],
    );
    assert.deepEqual(baselineSectionBreaks([png], "### VR baselines"), [
      message,
    ]);
    assert.deepEqual(
      baselineSectionBreaks([png], "```markdown\n## VR baselines\n- x\n```"),
      [message],
    );
    // A fence that never closes hides the rest of the body, as on GitHub.
    assert.deepEqual(
      baselineSectionBreaks([png], "```markdown\n## VR baselines\n- x"),
      [message],
    );
    // A comment that opens on one line and closes on a later one hides what is between.
    assert.deepEqual(
      baselineSectionBreaks([png], "<!--\nnote\n## VR baselines\n-->"),
      [message],
    );
    assert.deepEqual(
      baselineSectionBreaks([png], "See the VR baselines below."),
      [message],
    );
  });

  it("keeps a real heading after a fence that holds a comment opener, and after an ordinary comment", () => {
    assert.deepEqual(
      baselineSectionBreaks(
        [png],
        "```html\n<!-- not a comment\n```\n\n## VR baselines\n- x",
      ),
      [],
    );
    assert.deepEqual(
      baselineSectionBreaks([png], "<!-- note -->\n## VR baselines\n- x"),
      [],
    );
    assert.deepEqual(
      baselineSectionBreaks([png], "```text\nx\n```\n## VR baselines"),
      [],
    );
  });

  it("reads a comment that only appears once another is cut out, and keeps the heading below it", () => {
    // `<!<!-- a -->-- x -->` is one comment once the inner one is cut: nothing is left open.
    assert.deepEqual(
      baselineSectionBreaks(
        [png],
        "<!<!-- a -->-- x -->\n## VR baselines\n- x",
      ),
      [],
    );
    assert.equal(
      visibleBody("<!<!-- a -->-- x -->\n## VR baselines"),
      "\n## VR baselines",
    );
    // A comment closed and another opened on one line hides the next lines.
    assert.deepEqual(
      baselineSectionBreaks([png], "<!-- a --> <!-- b\n## VR baselines\n-->"),
      [
        "body: the pull request changes VR baselines and has no `## VR baselines` section listing them and why",
      ],
    );
  });

  it("passes a pull request with the section, and one that changes no baseline", () => {
    assert.deepEqual(
      baselineSectionBreaks(
        [png],
        "Closes #1\n\n## VR baselines\n- ui-button: x",
      ),
      [],
    );
    assert.deepEqual(baselineSectionBreaks([png], "## vr baselines \n- x"), []);
    assert.deepEqual(
      baselineSectionBreaks(
        ["apps/web/test/vr/README.md", "a.ts"],
        "no section",
      ),
      [],
    );
  });

  it("fails the job on a baseline change with no section, and not on a bot's pull request", () => {
    const git = fakeGit({ changed: [png] });
    const lint = () => [];
    assert.equal(prBreaks(GOOD, { git, lint }).length, 1);
    assert.deepEqual(
      prBreaks(
        { ...GOOD, body: `${GOOD.body}\n\n## VR baselines\n- x` },
        { git, lint },
      ),
      [],
    );
    assert.deepEqual(prBreaks(RENOVATE, { git, lint }), []);
  });
});

describe("R151 a pull request that touches the fixture pool lists every chosen image", () => {
  const entry = {
    shape: "player-portrait",
    filename: "player-portrait-ab-1a2b3c.webp",
    sourceId: "player-psd-123",
    slug: "ab",
  };
  const manifest = { fixtures: [entry] };
  const changed = [
    "apps/web/test/fixtures/images/player-portrait-ab-1a2b3c.webp",
  ];

  it("reports an image whose shape, slug or source id the body leaves out, each by name", () => {
    assert.deepEqual(fixtureBodyBreaks(changed, manifest, "Closes #1"), [
      "body: the pull request touches the fixture player-portrait-ab-1a2b3c.webp and does not list its shape, slug, source _id",
    ]);
    assert.deepEqual(
      fixtureBodyBreaks(
        changed,
        manifest,
        "player-portrait / ab / <!-- player-psd-123 -->",
      ),
      [
        "body: the pull request touches the fixture player-portrait-ab-1a2b3c.webp and does not list its source _id",
      ],
    );
  });

  it("reads each value as a whole token, not as a part of a longer word", () => {
    // `ab` is in "about", `player-portrait` in "player-portrait-extra", `player-psd-123` in "player-psd-1234".
    assert.equal(
      fixtureBodyBreaks(
        changed,
        manifest,
        "about player-portrait-extra player-psd-1234",
      ).length,
      1,
    );
    assert.deepEqual(
      fixtureBodyBreaks(
        changed,
        manifest,
        "`player-portrait`, `ab`, `player-psd-123`.",
      ),
      [],
    );
  });

  it("passes a body that lists the three values, and a change that needs no entry", () => {
    assert.deepEqual(
      fixtureBodyBreaks(
        changed,
        manifest,
        "| player-portrait | ab | player-psd-123 |",
      ),
      [],
    );
    // A deleted image has no manifest entry, the README and the manifest are not images.
    assert.deepEqual(
      fixtureBodyBreaks(
        [
          "apps/web/test/fixtures/images/gone.webp",
          "apps/web/test/fixtures/images/README.md",
          "apps/web/test/fixtures/images/manifest.json",
          "apps/web/src/a.ts",
        ],
        manifest,
        "nothing",
      ),
      [],
    );
  });

  it("fails the job on a touched pool with no listing, reads the manifest at the head, and reads it only then", () => {
    const asked = [];
    const git = (args) => {
      asked.push(args.join(" "));
      return fakeGit({ changed, manifest })(args);
    };
    const lint = () => [];
    assert.equal(prBreaks(GOOD, { git, lint }).length, 1);
    assert.ok(
      asked.includes("show head:apps/web/test/fixtures/images/manifest.json"),
    );
    assert.deepEqual(
      prBreaks(
        { ...GOOD, body: `${GOOD.body}\nplayer-portrait ab player-psd-123` },
        { git, lint },
      ),
      [],
    );
    assert.deepEqual(prBreaks(RENOVATE, { git, lint }), []);
  });
});

describe("the pull request job fails on a bad pull request and passes on a Renovate one", () => {
  it("fails on a bad title, a body with no Closes line and a proto/x branch, each by name", () => {
    const git = fakeGit();
    const lint = (title) => (title.includes("(") ? [] : ["scope-empty"]);
    const breaks = (pr) => prBreaks({ ...GOOD, ...pr }, { git, lint });
    assert.deepEqual(breaks({}), []);
    assert.ok(breaks({ title: "feat: x" }).some((b) => /^title:/u.test(b)));
    assert.ok(breaks({ body: "no link" }).some((b) => /^body:/u.test(b)));
    assert.ok(breaks({ headRef: "proto/x" }).some((b) => /proto\/x/u.test(b)));
  });

  it("passes a Renovate pull request: no scope-clean title, no closing line, its own branch", () => {
    const lint = () => ["every title would fail"];
    assert.deepEqual(prBreaks(RENOVATE, { git: fakeGit(), lint }), []);
    assert.ok(isBot("imgbot[bot]"));
    assert.ok(!isBot("soniCaH"));
  });

  it("still holds a bot to its own branch prefix, its commits and the frozen list", () => {
    const git = fakeGit({
      commits: [
        {
          sha: "abcdef0123456789",
          message: "chore(deps): x\n\nCo-Authored-By: bot",
          files: [],
        },
      ],
      changed: ["docs/research/e2e-determinism.md"],
    });
    const breaks = prBreaks(
      { ...RENOVATE, headRef: "proto/x" },
      { git, lint: () => [] },
    );
    assert.equal(breaks.length, 3);
  });

  it("reads the commits the head has and the base branch has not, never the stale base.sha of the event", () => {
    const asked = [];
    const git = (args) => {
      asked.push(args.join(" "));
      return fakeGit()(args);
    };
    prBreaks(GOOD, { git, lint: () => [] });
    assert.ok(asked[0].startsWith("log head --not origin/main"), asked[0]);
    assert.ok(
      asked.includes("diff --name-only --no-renames origin/main...head"),
    );
    assert.equal(asked.filter((line) => line.startsWith("log")).length, 1);
    assert.equal(asked.length, 2);
  });

  it("reads every commit, its message and its files, from one log", () => {
    const commits = [
      {
        sha: "a".repeat(40),
        message: "feat(x): y\n\nBody\n",
        files: ["a.ts", "b/c.ts"],
      },
      { sha: "b".repeat(40), message: "fix(x): z\n", files: [] },
    ];
    assert.deepEqual(parseCommits(logOf(commits)), [
      {
        sha: "a".repeat(40),
        message: "feat(x): y\n\nBody\n",
        files: ["a.ts", "b/c.ts"],
      },
      { sha: "b".repeat(40), message: "fix(x): z\n", files: [] },
    ]);
    assert.deepEqual(parseCommits(""), []);
    // A baseline commit with a marker, read from that one log, is a break.
    const breaks = prBreaks(GOOD, {
      git: fakeGit({
        commits: [
          {
            sha: "c".repeat(40),
            message: "chore(vr): update baselines [skip ci]\n",
            files: ["apps/web/test/vr/__snapshots__/x.png"],
          },
        ],
      }),
      lint: () => [],
    });
    assert.deepEqual(breaks, [
      "commit ccccccccc: a baseline commit says [skip ci] (R70)",
    ]);
  });

  // A throwaway repository, so the CLI runs without `origin/main` in the checkout (CI checks out one
  // commit): `main` is one commit, the head is a second. `GIT_DIR` points the script's git at it.
  const git = (cwd, ...args) =>
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@x.y", ...args],
      { cwd, encoding: "utf8" },
    ).trim();
  const makeRepo = (message) => {
    const dir = mkdtempSync(path.join(tmpdir(), "pr-rules-"));
    git(dir, "init", "-q");
    git(dir, "commit", "-q", "--allow-empty", "-m", "base");
    git(dir, "update-ref", "refs/remotes/origin/main", "HEAD");
    git(dir, "commit", "-q", "--allow-empty", "-m", message);
    return { dir, head: git(dir, "rev-parse", "HEAD") };
  };
  const clean = makeRepo("feat(config): a thing");
  const coAuthored = makeRepo(
    "feat(config): a thing\n\nCo-Authored-By: Someone <s@x.y>",
  );
  const run = (pr, { dir, head } = clean) =>
    spawnSync("node", [path.join(repoRoot, "scripts/check-pr-rules.mjs")], {
      cwd: repoRoot,
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        GIT_DIR: path.join(dir, ".git"),
        TITLE: pr.title,
        PR_NUMBER: pr.number,
        BODY: pr.body,
        HEAD_REF: pr.headRef,
        BASE_REF: pr.baseRef,
        AUTHOR: pr.author,
        HEAD_SHA: head,
      },
    });

  it("exits 1 on a bad title", () => {
    const result = run({ ...GOOD, title: "feat: no scope" });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /title:/u);
  });

  it("exits 1 on a body with no Closes line", () => {
    const result = run({ ...GOOD, body: "nothing" });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Closes #N/u);
  });

  it("exits 1 on a branch named proto/x", () => {
    const result = run({ ...GOOD, headRef: "proto/x" });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /proto\/x/u);
  });

  it("exits 1 on a commit of the pull request with a Co-Authored-By line, and only that commit", () => {
    const result = run(GOOD, coAuthored);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /R66/u);
  });

  it("exits 0 on a good pull request and on a Renovate one", () => {
    assert.equal(run(GOOD).status, 0);
    assert.equal(run(RENOVATE).status, 0);
    [clean, coAuthored].forEach(({ dir }) =>
      rmSync(dir, { recursive: true, force: true }),
    );
  });
});
