/**
 * `.claude/hooks/check-agent-commands.sh`: the `PreToolUse` hook that refuses the shell commands nine
 * prose rules forbid an agent (#4009: R65, R71, R72, R178, R196, R197, R204, R205, R206). Each rule has
 * a `describe` named after it, which the prose-rules ledger points at: the hook refuses a sample of the
 * bad command and lets the safe commands an agent runs every day through.
 *
 * Like `check-branch.test.ts`, the script lives outside every workspace; this file is its only home
 * and rides the `apps/web` vitest config. A refusal is exit 2 with the rule id on stderr.
 *
 * The rule cases run through ONE Python process (`check-agent-commands-batch.py`, which runs the hook's own
 * script per payload); the cases at the end start the real hook through the shim (#4142).
 */
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Schema as S } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const repoRoot = spawnSync("git", ["rev-parse", "--show-toplevel"], {
  encoding: "utf8",
}).stdout.trim();
const HOOK = join(repoRoot, ".claude", "hooks", "check-agent-commands.sh");

// Written at module load, not in `beforeAll`: `it.each` builds its table at collect time.
const dir = mkdtempSync(join(tmpdir(), "kcvv-agent-commands-"));
const goodMessage = join(dir, "good.txt");
const badMessage = join(dir, "bad.txt");
writeFileSync(goodMessage, "feat(x): y\n\nIssue #12 says so.\nCloses #12\n");
writeFileSync(badMessage, "feat(x): y\n\n#12 is the issue\n");
// Read through a relative `-F` by the cwd cases at the end.
writeFileSync(join(dir, "rel.txt"), "feat(x): y\n\n#1\n");
const fifo = join(dir, "msg.fifo");
spawnSync("mkfifo", [fifo]);

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** Pipe a Bash `PreToolUse` payload into the hook. */
const run = (command: string, cwd?: string) => {
  const result = spawnSync("bash", [HOOK], {
    input: JSON.stringify({ tool_input: { command }, cwd: cwd ?? repoRoot }),
    encoding: "utf8",
  });
  return { status: result.status, stderr: result.stderr };
};

const BATCH = join(
  repoRoot,
  "apps",
  "web",
  "test",
  "hooks",
  "check-agent-commands-batch.py",
);
const HOOK_PY = join(repoRoot, ".claude", "hooks", "check-agent-commands.py");

// A bash and a python3 start-up per case cost ~250 ms each, and a busy full gate stretched that past the
// 5 s test timeout (#4142). The rule cases are read by ONE Python process that runs the hook's own script per
// payload; the cases around the rules below still start the real hook through the shim.
const queued: string[] = [];
const verdicts = new Map<string, { status: number; stderr: string }>();

beforeAll(() => {
  const result = spawnSync("python3", [BATCH, HOOK_PY], {
    input: JSON.stringify(
      queued.map((command) => ({
        tool_input: { command },
        cwd: repoRoot,
      })),
    ),
    encoding: "utf8",
    maxBuffer: 1 << 26,
  });
  expect(result.status, result.stderr).toBe(0);
  const parsed = S.decodeUnknownSync(
    S.fromJsonString(S.Array(S.Struct({ status: S.Number, stderr: S.String }))),
  )(result.stdout);
  queued.forEach((command, i) => verdicts.set(command, parsed[i]));
});

const verdict = (command: string) => {
  const found = verdicts.get(command);
  if (!found) throw new Error(`not queued: ${command}`);
  return found;
};

/** Every command in `refused` is exit 2 naming `rule`; every command in `allowed` is exit 0 and silent. */
const holds = (rule: string, refused: string[], allowed: string[]) => {
  queued.push(...refused, ...allowed);
  it.each(refused)(`refuses: %s`, (command) => {
    const { status, stderr } = verdict(command);
    expect(stderr).toContain(`BLOCKED (${rule})`);
    expect(status).toBe(2);
  });
  it.each(allowed)(`lets through: %s`, (command) => {
    const { status, stderr } = verdict(command);
    expect(stderr).toBe("");
    expect(status).toBe(0);
  });
};

describe("R65 gh issue list and gh pr list always carry --limit", () => {
  holds(
    "R65",
    [
      "gh issue list",
      "gh pr list --state open",
      "gh issue list --label bug | head",
      "gh issue ls --state all",
      'bash -c "gh pr list"',
      "gh -R owner/repo issue list",
      "gh --repo owner/repo pr list --state open",
      "cd /x && gh issue list --json number",
    ],
    [
      "gh issue list --limit 5",
      "gh pr list -L 20 --state open",
      "gh issue list --limit=100 --json number",
      "gh issue view 4009 --comments",
      "gh --repo owner/repo pr list --limit 5",
      "gh -R owner/repo issue list -L 5",
      "gh pr create --draft --title x",
      'echo "gh issue list"',
      "git log --oneline",
    ],
  );
});

describe("R71 stage by path, never git add -A or git add .", () => {
  holds(
    "R71",
    [
      "git add -A",
      "git add .",
      "git add --all",
      "git add -Av",
      "git add -- .",
      "git -C /x add -A",
      "git add apps/web/src/a.ts && git add .",
      "bash -c 'git add -A'",
      "# don't sweep\ngit add .",
      "git add ./*",
      "git add ..",
      "if true; then git add -A; fi",
      "g''it add .",
      "g$'i't add .",
      "git add -u",
      "git add --update",
      "gi\\\nt add .",
      'g"i"t add -A',
    ],
    [
      "git add path/to/file",
      "git add apps/web/src/a.ts docs/b.md",
      "git add ./path/to/file",
      "git add .gitignore",
      "git add -u apps/web",
      "git add \\\n  apps/web/src/a.ts",
      "git add -u apps/web",
      "git add -p apps/web/src/a.ts",
      "git status --short",
      "git add src/x.ts # not git add .",
      'git commit -m "feat(x): never git add -A"',
    ],
  );
});

describe("R72 an agent never sets ALLOW_MAIN_COMMIT=1 or VR_FULL_RUN=1", () => {
  holds(
    "R72",
    [
      "ALLOW_MAIN_COMMIT=1 git commit -m x",
      "VR_FULL_RUN=1 pnpm --filter @kcvv/web run vr:update",
      "export ALLOW_MAIN_COMMIT=1 && git commit -m x",
      "env VR_FULL_RUN=1 pnpm run vr:update",
      'ALLOW_MAIN_COMMIT="1" git commit -m x',
      "cd /x && ALLOW_MAIN_COMMIT=1 git commit -m x",
      "bash -c 'VR_FULL_RUN=1 pnpm run vr:update'",
      "VR_FULL_RUN=1; export VR_FULL_RUN; pnpm run vr:check",
      "ALLOW_MAIN_COMMIT=1 bash -c 'git commit -m fix'",
      "env -u FOO ALLOW_MAIN_COMMIT=1 git commit -m x",
      "env -i -- VR_FULL_RUN=1 pnpm run vr:check",
    ],
    [
      "git commit -m x",
      "VR_FULL_RUN=0 pnpm run vr:update",
      "echo ALLOW_MAIN_COMMIT=1",
      "grep -rn ALLOW_MAIN_COMMIT docs",
      'git commit -m "docs: ALLOW_MAIN_COMMIT=1 is a human escape hatch"',
      "NODE_ENV=test pnpm test",
      "env -u FOO git status",
    ],
  );
});

describe("R178 a commit message line never starts with #", () => {
  holds(
    "R178",
    [
      `git commit -m "feat(x): y" -m "#12 is the issue"`,
      `git commit -am $'feat(x): y\\n\\n#12 is the issue'`,
      `git commit --message="#12"`,
      `git commit -F ${badMessage}`,
      `cd /x && git commit --file ${badMessage}`,
      `git -C ${dir} commit -F bad.txt`,
      `git commit -F${badMessage}`,
      `git commit -aF${badMessage}`,
      `git commit -F - <<'EOF'\nfeat(x): y\n\n#12 is the issue\nEOF`,
      `git commit -m "$(cat <<'EOF'\nfeat(x): y\n\n# Heading\nEOF\n)"`,
    ],
    [
      `git commit -m "feat(x): y" -m "Issue #12 says so"`,
      `git commit -m "feat(x): y" -m "Closes #12"`,
      `git commit -F ${goodMessage}`,
      `git commit -F${goodMessage}`,
      `git commit -F ${join(dir, "missing.txt")}`,
      `cd ${dir} && printf 'feat: y\\n' > ./bad.txt && git commit -F bad.txt`,
      `git commit -m 'Describe <<HEREDOC_0 in a message'`,
      // The same call writes the message first: the file on disk is the old one.
      `printf 'feat(x): y\\n\\nCloses #1\\n' >| ${badMessage} && git commit -F ${badMessage}`,
      // A heredoc that feeds another command is not the commit message.
      `git commit -m "feat(x): y" && git push -u origin HEAD && gh pr create --draft --body "$(cat <<'EOF'\n## Summary\n- a\nEOF\n)"`,
      `git commit -m "fix: handle <<EOF in the parser" && git status`,
      `git commit -F - <<'EOF'\nfeat(x): y\n\nIssue #12\nEOF`,
      "git commit --amend --no-edit",
      "gh pr create --body-file body.md",
      `gh pr create --body "$(cat <<'EOF'\n## Changes\n- x\nEOF\n)"`,
      "git log --format=%B",
    ],
  );
});

describe("R196 a VR scoping pattern never contains a pipe", () => {
  holds(
    "R196",
    [
      `pnpm --filter @kcvv/web run vr:update:story -- "features-a|features-b"`,
      `pnpm --filter @kcvv/web run vr:update:single -- 'ui-a|ui-b'`,
      `pnpm vr:update:story -- "(a|b)"`,
      `node apps/web/scripts/vr-docker.mjs update:story "a|b"`,
    ],
    [
      "pnpm --filter @kcvv/web run vr:update:story -- ui-button",
      "pnpm --filter @kcvv/web run vr:update:story -- features-home-newsgrid features-home-featuredeventband",
      "VR_UPDATE_PASSED=0 pnpm --filter @kcvv/web run vr:update:story -- ui-button",
      "pnpm --filter @kcvv/web run vr:update:story -- ui-button | tail -20",
      `grep -rn "vr:update:story" docs | head`,
      `rg -e "vr:update:story" -g "*.md|*.mdx" docs`,
    ],
  );
});

describe("R197 never a blanket git checkout of the VR baselines", () => {
  holds(
    "R197",
    [
      "git checkout -- test/vr/__snapshots__/",
      "git checkout -- apps/web/test/vr/__snapshots__",
      "git restore apps/web/test/vr/__snapshots__/",
      "git clean -f -- test/vr/__snapshots__/",
      "cd apps/web && git checkout -- test/vr/__snapshots__/",
      "git checkout -- apps/web/test/vr/__snapshots__/*",
      "git restore apps/web/test/vr",
      "git checkout main -- apps/web/test/vr/__snapshots__",
      "git clean -fd",
      "git checkout .",
      "cd apps/web && git clean -fd",
    ],
    [
      `git checkout -- "test/vr/__snapshots__/ui-button--"*`,
      `git clean -f -- "test/vr/__snapshots__/ui-button--"*`,
      "git checkout -b feat/issue-1",
      "git checkout feat/issue-3",
      "git checkout web",
      "git checkout -b test",
      "git clean -nd",
      "cd apps/api && git clean -fd",
      "git checkout -- apps/web/test/vr/__snapshots__/ui-button--default--mobile.png",
      "git ls-files apps/web/test/vr/__snapshots__/",
      "git checkout -- apps/web/src/a.ts",
      "git status --short test/vr/__snapshots__/",
      "git diff --stat -- apps/web/test/vr/__snapshots__/",
    ],
  );
});

describe("R204 an agent never runs pkill and never kills or reuses a server on port 3000", () => {
  holds(
    "R204",
    [
      "pkill node",
      "pkill -f next",
      "killall node",
      "ps aux | grep next | xargs pkill",
      "lsof -ti:3000 | xargs kill -9",
      "kill -9 $(lsof -ti :3000)",
      "fuser -k 3000/tcp",
      "npx kill-port 3000",
      "pnpm --filter @kcvv/web dev -p 3000",
      "next dev --port 3000",
      "PORT=3000 pnpm dev",
      "bash -c 'pkill node'",
      "pnpm dev",
      "pnpm --filter @kcvv/web dev",
      "pnpm --filter @kcvv/web start",
      "next dev",
      "next start",
      "pnpm turbo run dev",
      "printf '%s\\n' '<<true'\npkill node\ntrue",
      "if true; then pkill node; fi",
      "lsof -ti:3000 | xargs -n 1 kill",
      "lsof -ti:3000 | xargs -P 4 -I {} kill {}",
      "xargs -n 1 pkill",
      "PORT=3100 pnpm exec next dev --port 3000",
      "/usr/bin/pkill node",
      "command pkill node",
      "git commit -m 'Describe <<HEREDOC_0'; pkill node",
      "pnpm -C apps/web dev",
      "n\\ext dev",
      "\\next dev",
    ],
    [
      "kill 12345",
      "kill $(lsof -ti:3100)",
      "lsof -ti:3000",
      "curl -I http://localhost:3000/",
      "pnpm -C apps/web exec next start -p 3100",
      "PORT=3100 pnpm dev",
      "kill 12345 && echo done",
      "lsof -i :3000; kill 4242",
      "pnpm --filter @kcvv/api dev",
      "pnpm --filter @kcvv/studio dev",
      "pnpm turbo run dev --filter=@kcvv/api",
      "pnpm dev -p 3100",
      "next start -p 3100",
      "echo github light",
      "xargs -n 1 grep kill",
      "pnpm -C apps/api dev",
      "pnpm --dir apps/web exec next start -p 3100",
      "cd apps/api && true || cd apps/web && pnpm dev",
      "n\\ext start -p 3100",
      "cd apps/api && pnpm dev",
      "PORT=3000 pnpm exec next dev --port 3100",
      "git commit -m 'feat: x' && cat <<'EOF'\npkill node\nEOF",
      "printf '%s\\n' '<<true'\ntrue",
      "ps aux | grep next",
      "pnpm test -- --testTimeout 30000",
    ],
  );
});

describe("R205 an agent never runs a content migration against a dataset", () => {
  holds(
    "R205",
    [
      "npx sanity@latest migration run backfill-x --project p --dataset staging",
      "npx sanity@latest migration run backfill-x --dataset staging --no-dry-run --no-confirm",
      "pnpm exec sanity migration run backfill-x --dataset production",
      "cd apps/studio && sanity migration run x",
    ],
    [
      "npx sanity@latest migration run backfill-x --dataset staging --dry-run",
      "sanity migration list",
      "pnpm --filter @kcvv/studio typegen",
      "sanity dataset list",
      'echo "sanity migration run x"',
    ],
  );
});

describe("R206 never prettier --write on a wide glob over docs/design/mockups", () => {
  holds(
    "R206",
    [
      "pnpm exec prettier --write docs/design/mockups/",
      "pnpm exec prettier --write docs/design/mockups",
      'pnpm exec prettier --write "docs/design/mockups/**/*.md"',
      'npx prettier -w "docs/design/mockups/*/index.html"',
      'pnpm exec prettier --write "docs/**/*.md"',
      "pnpm exec prettier --write .",
      "pnpm exec prettier --write docs",
      "git ls-files docs/design/mockups | xargs pnpm exec prettier --write",
      "cd docs && pnpm exec prettier --write design/mockups",
      `pnpm exec prettier --write 'docs/design/mockups/phase-5-article-detail/*.md'`,
      `pnpm exec prettier --write "docs/design/mockups/**/[a-zA-Z0-9]*"`,
      "pnpm exec prettier --write docs/design/*",
      `pnpm exec prettier --write "docs/design/{mock*,*ups}"`,
    ],
    [
      "pnpm exec prettier --write docs/design/mockups/2398-agenda-youth-path/index.html",
      "pnpm exec prettier --write docs/design/mockups/a-locked.md docs/agents/ralph.md",
      "pnpm exec prettier --check docs/design/mockups/",
      "pnpm exec prettier --write docs/agents/ralph.md",
      'pnpm exec prettier --write "docs/agents/*.md"',
      "pnpm exec prettier --write apps/web/src/a.tsx",
      "pnpm --filter @kcvv/web lint:fix",
      "cd apps/web && pnpm exec prettier --write .",
      "pnpm exec prettier --write 'docs/design/mockups/phase-5-article-detail/index.html'",
    ],
  );
});

describe("the agent-command guard around the rules", () => {
  it("lets a plain command through without reading it", () => {
    expect(run("ls -la")).toEqual({ status: 0, stderr: "" });
  });

  it("refuses through the shim: exit 2 and the rule on stderr", () => {
    const result = run(
      "npx sanity@latest migration run backfill-x --dataset staging --no-dry-run",
    );
    expect(result.stderr).toContain("BLOCKED (R205)");
    expect(result.status).toBe(2);
  });

  // The shim reads a command through a bash fast path before it starts the Python (the `WORD` list, the
  // quote/backslash clearing, `vr:` and `3000`): the rule cases above never reach it, so a disguised form of
  // each rule's command goes through the real shim here (#4142).
  it.each([
    ["R65", "g''h pr list"],
    ["R71", 'g"i"t add -A'],
    ["R72", "ALLOW_MAIN_COMMIT=1 ls"],
    ["R178", `g$'i't commit -F ${badMessage}`],
    ["R196", "pnpm run vr:update:story -- 'a|b'"],
    ["R197", "gi\\\nt checkout -- apps/web/test/vr/__snapshots__"],
    ["R204", "n\\ext dev"],
    ["R204", "\\next start"],
    ["R204", "vite --port 3000"],
    ["R205", "s''anity migration run backfill-x --dataset staging"],
    ["R206", "\\prettier --write docs/design/mockups"],
  ])("refuses through the shim: %s %s", (rule, command) => {
    const result = run(command);
    expect(result.stderr).toContain(`BLOCKED (${rule})`);
    expect(result.status).toBe(2);
  });

  it("lets a payload it cannot read through", () => {
    const result = spawnSync("bash", [HOOK], {
      input: "not json but it says git add -A",
      encoding: "utf8",
    });
    expect(result.status).toBe(0);
  });

  it("fails open without python3: one warning, exit 0", () => {
    const bin = join(dir, "shim-bin");
    mkdirSync(bin, { recursive: true });
    symlinkSync("/bin/bash", join(bin, "bash"), "file");
    const result = spawnSync("/bin/bash", [HOOK], {
      input: JSON.stringify({ tool_input: { command: "git add -A" } }),
      encoding: "utf8",
      env: { ...process.env, PATH: bin },
    });
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("python3 not found");
  });

  it("fails open when the Python crashes, and does not start it for a word that only contains one", () => {
    const crash = (command: string) =>
      spawnSync("bash", [HOOK], {
        input: `{"tool_input":{"command":${command}},"cwd":"/x"}`,
        encoding: "utf8",
      });
    // A command that is not a string cannot be read: the guard warns and lets it through.
    const crashed = crash('["git", "add", "-A"]');
    expect(crashed.status).toBe(0);
    expect(crashed.stderr).toContain("the command was not checked");
    // The same payload with a word no rule reads never reaches the Python, so it cannot warn.
    const skipped = crash('["github", "light"]');
    expect(skipped).toMatchObject({ status: 0, stderr: "" });
  });

  it.each(["git commit -F " + fifo, "git commit -F /dev/stdin"])(
    "never waits on a commit message that is a FIFO or the hook's own stdin: %s",
    (command) => {
      expect(statSync(fifo).isFIFO()).toBe(true);
      const result = spawnSync("bash", [HOOK], {
        input: JSON.stringify({ tool_input: { command }, cwd: repoRoot }),
        encoding: "utf8",
        timeout: 4000,
      });
      expect(result.signal, command).toBeNull();
      expect(result.status, command).toBe(0);
    },
  );

  it("reads a commit message file next to the session cwd", () => {
    expect(run("git commit -F rel.txt", dir).status).toBe(2);
  });

  it("does not read that file when the session cwd is elsewhere", () => {
    expect(run("git commit -F rel.txt", repoRoot).status).toBe(0);
  });
});
