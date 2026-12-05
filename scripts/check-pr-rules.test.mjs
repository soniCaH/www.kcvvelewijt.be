// Run with `pnpm test:doc-paths` (node:test, no dependencies).
//
// The pull request job of #3973 (`.github/workflows/pr-rules.yml` calls `check-pr-rules.mjs`): R67 the
// title, R68 the body, R179 the head ref, R66 and R70 the commits, R166 the frozen research documents.
// Each rule is a pure function, proven on a bad and a good sample, then the job is run as a whole on
// a bad pull request (red) and on a Renovate pull request (green). Live pull requests are not used.
//
// Gaps, one line each: R66 and R70 read the commits of the pull request, not the squash message that
// GitHub builds from the title and body (the title and body rules hold that one); the real-repo scan of
// R166 reads the list against the README, since only a pull request has a diff.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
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
  isBot,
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
  headRef: "feat/issue-3973",
  author: "soniCaH",
  baseSha: "base",
  headSha: "head",
};
// What Renovate opens: an emoji before the type, a body with no closing line, its own branch.
const RENOVATE = {
  title: "⬆️ chore(deps): update storybook to v10.6.9",
  body: "This PR contains the following updates.",
  headRef: "renovate/storybook-monorepo",
  author: "kcvv-elewijt-ci-bot[bot]",
  baseSha: "base",
  headSha: "head",
};

// A fake `git`: the commits of the range, with their messages and files, and the changed files.
const fakeGit =
  ({ commits = [], changed = [] } = {}) =>
  (args) => {
    if (args[0] === "rev-list") return commits.map((c) => c.sha).join("\n");
    const commit = commits.find((c) => c.sha === args.at(-1));
    if (args[0] === "show") return commit.message;
    if (args[0] === "diff-tree") return commit.files.join("\n");
    if (args[0] === "diff") return changed.join("\n");
    throw new Error(`unexpected git ${args.join(" ")}`);
  };

describe("R67 a pull request title is a conventional commit with a scope from commitlint.config.js", () => {
  const cases = [
    ["feat: no scope", /no scope/u],
    ["feat(nope): an unknown scope", /scope must be one of/u],
    ["wibble(config): an unknown type", /type must be one of/u],
    ["feat(config): Ends with a full stop.", /full stop/u],
    ["Update the thing", /./u],
    ["⬆️ chore(deps): update x", /./u],
  ];

  // One test per title: a real commitlint run is about a third of a second.
  cases.forEach(([title, pattern]) =>
    it(`reports the title "${title}"`, () => {
      const breaks = titleBreaks(title);
      assert.ok(
        breaks.some((b) => pattern.test(b)),
        `${breaks.join(" / ") || "no break"}`,
      );
    }),
  );

  it("passes a title with a type, a scope and a subject, with or without the issue suffix", () => {
    assert.deepEqual(titleBreaks(GOOD.title), []);
    assert.deepEqual(titleBreaks("fix(deps-dev): bump a thing"), []);
  });

  it("reads a crashing commitlint as a break, never as a pass", () => {
    const crashed = titleBreaks("feat(config): fine", () => [
      "commitlint failed: not found",
    ]);
    assert.equal(crashed.length, 1);
  });
});

describe("R68 a pull request body closes its issue with Closes #N", () => {
  it("reports a body with no closing line, a bare number and a commented-out line", () => {
    assert.equal(bodyBreaks("").length, 1);
    assert.equal(bodyBreaks("## Changes\n- a thing\n\nPart of #12").length, 1);
    assert.equal(bodyBreaks("Closes 12").length, 1);
    assert.equal(bodyBreaks("<!-- Closes #12 -->").length, 1);
  });

  it("passes Closes #N and GitHub's other closing keywords, anywhere in the body", () => {
    assert.deepEqual(bodyBreaks("Closes #12"), []);
    assert.deepEqual(bodyBreaks("## Changes\n- x\n\ncloses #12\n"), []);
    assert.deepEqual(bodyBreaks("Fixes #7"), []);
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
  });

  it("passes a plain commit and one that only mentions co-authoring in a sentence", () => {
    assert.deepEqual(commitBreaks([commit("feat(x): y\n\nBody text.")]), []);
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

  it("reports a skip marker on a commit that touches the baselines, or says baselines in its subject", () => {
    assert.equal(
      commitBreaks([commit("chore(vr): update baselines [skip ci]", ["a.ts"])])
        .length,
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

  it("reads only the commits of the pull request, never the history that is on main", () => {
    const asked = [];
    const git = (args) => {
      asked.push(args.join(" "));
      return fakeGit()(args);
    };
    prBreaks(GOOD, { git, lint: () => [] });
    assert.ok(asked.includes("rev-list base..head"));
    assert.ok(asked.some((line) => line.endsWith("base...head")));
  });

  // base == head: an empty range, so only the title, body and branch rules run. Each case is its own
  // test: a real commitlint run is about half a second.
  const head = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: repoRoot,
    encoding: "utf8",
  }).trim();
  const run = (pr) =>
    spawnSync("node", [path.join(repoRoot, "scripts/check-pr-rules.mjs")], {
      cwd: repoRoot,
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        TITLE: pr.title,
        BODY: pr.body,
        HEAD_REF: pr.headRef,
        AUTHOR: pr.author,
        BASE_SHA: head,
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

  it("exits 0 on a good pull request and on a Renovate one", () => {
    assert.equal(run(GOOD).status, 0);
    assert.equal(run(RENOVATE).status, 0);
  });
});
