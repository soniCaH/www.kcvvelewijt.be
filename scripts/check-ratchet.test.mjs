// Run with `pnpm test:doc-paths` (node:test, no dependencies).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { LISTS, checkRatchet, gains } from "./check-ratchet.mjs";

const violation = (rule, from, to) => ({
  type: "dependency",
  from,
  to,
  rule: { severity: "error", name: rule },
});
const cycle = (...names) => ({
  type: "cycle",
  from: names[0],
  to: names[1],
  rule: { severity: "error", name: "no-circular" },
  cycle: names.map((name) => ({ name })),
});
const text = (value) => JSON.stringify(value);
const groups = (...names) =>
  Object.fromEntries(names.map((name) => [name, "short"]));

const compare = (base, head, options = {}) =>
  gains({
    format: "dependency-cruiser",
    baseText: base === null ? null : text(base),
    headText: text(head),
    baseGroups: groups("a", "no-circular"),
    headGroups: groups("a", "no-circular", "b"),
    ...options,
  });

test("a list that is the same passes", () => {
  const list = [violation("a", "x.ts", "y.ts")];
  assert.deepEqual(compare(list, list), []);
});

test("a list that shrinks passes", () => {
  const base = [violation("a", "x.ts", "y.ts"), violation("a", "x.ts", "z.ts")];
  assert.deepEqual(compare(base, [base[0]]), []);
  assert.deepEqual(compare(base, []), []);
});

test("a list that gains an entry fails, naming the entry", () => {
  const base = [violation("a", "x.ts", "y.ts")];
  const head = [...base, violation("a", "x.ts", "new.ts")];
  assert.deepEqual(compare(base, head), ["[a] x.ts -> new.ts"]);
});

test("moving a break to another file counts as a gain", () => {
  const errors = compare(
    [violation("a", "x.ts", "y.ts")],
    [violation("a", "moved.ts", "y.ts")],
  );
  assert.deepEqual(errors, ["[a] moved.ts -> y.ts"]);
});

test("a cycle is the same cycle whichever module it starts at", () => {
  const base = [cycle("a.ts", "b.ts", "c.ts")];
  assert.deepEqual(compare(base, [cycle("c.ts", "a.ts", "b.ts")]), []);
  assert.equal(compare(base, [cycle("a.ts", "b.ts", "d.ts")]).length, 1);
});

test("a rule the base did not declare may be seeded with its old breaks", () => {
  const base = [violation("a", "x.ts", "y.ts")];
  const head = [...base, violation("b", "p.ts", "q.ts")];
  assert.deepEqual(compare(base, head), []);
});

test("a rule the head does not declare fails", () => {
  const errors = compare([], [violation("unknown", "x.ts", "y.ts")]);
  assert.equal(errors.length, 1);
  assert.match(
    errors[0],
    /^\[unknown\] x\.ts -> y\.ts: the group is not declared/,
  );
});

test("a list with no base (a new list) passes", () => {
  const head = [violation("a", "x.ts", "y.ts")];
  assert.deepEqual(compare(null, head, { baseGroups: {} }), []);
});

test("an ESLint suppressions list fails on a new file and on a higher count", () => {
  const options = {
    format: "eslint-suppressions",
    baseGroups: groups("kcvv/no-let"),
    headGroups: groups("kcvv/no-let"),
  };
  const suppressed = (files) =>
    text(
      Object.fromEntries(
        Object.entries(files).map(([file, count]) => [
          file,
          { "kcvv/no-let": { count } },
        ]),
      ),
    );
  const base = suppressed({ "a.ts": 2, "b.ts": 1 });
  const run = (head) =>
    gains({ ...options, baseText: base, headText: suppressed(head) });
  assert.deepEqual(run({ "a.ts": 2, "b.ts": 1 }), []);
  assert.deepEqual(run({ "a.ts": 1 }), []);
  assert.deepEqual(run({ "a.ts": 3, "b.ts": 1 }), ["[kcvv/no-let] a.ts"]);
  assert.deepEqual(run({ "a.ts": 2, "c.ts": 1 }), ["[kcvv/no-let] c.ts"]);
});

// checkRatchet reads the list from the working tree and the merge-base from git.
const git = (cwd, ...args) =>
  execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "pipe"] });

const repo = (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "ratchet-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  git(dir, "init", "--quiet", "--initial-branch=main");
  git(dir, "config", "user.email", "test@example.com");
  git(dir, "config", "user.name", "test");
  git(dir, "config", "commit.gpgsign", "false");
  return dir;
};
const write = (dir, file, content) => {
  mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  writeFileSync(path.join(dir, file), content);
};
const commit = (dir, message) => {
  git(dir, "add", ".");
  git(dir, "commit", "--quiet", "-m", message);
};
const LIST = ".known.json";
const descriptor = (...names) =>
  text({
    lists: [
      { file: LIST, format: "dependency-cruiser", groups: groups(...names) },
    ],
  });

test("checkRatchet compares with the merge-base, not with the tip of main", (t) => {
  const dir = repo(t);
  const old = violation("a", "x.ts", "old.ts");
  write(dir, LISTS, descriptor("a"));
  write(dir, LIST, text([old, violation("a", "x.ts", "fixed-on-main.ts")]));
  commit(dir, "base");
  git(dir, "checkout", "--quiet", "-b", "feature");
  write(dir, LIST, text([old]));
  commit(dir, "the branch shrinks the list");
  git(dir, "checkout", "--quiet", "main");
  write(dir, LIST, text([old]));
  commit(dir, "main shrinks it too");
  git(dir, "checkout", "--quiet", "feature");
  assert.deepEqual(checkRatchet({ cwd: dir, baseRef: "main" }).errors, []);
  write(dir, LIST, text([old, violation("a", "x.ts", "new.ts")]));
  const { errors } = checkRatchet({ cwd: dir, baseRef: "main" });
  assert.deepEqual(errors, [`${LIST} [a] x.ts -> new.ts`]);
});

test("checkRatchet fails on a list that is unregistered while it still exists", (t) => {
  const dir = repo(t);
  write(dir, LISTS, descriptor("a"));
  write(dir, LIST, text([]));
  commit(dir, "base");
  git(dir, "checkout", "--quiet", "-b", "feature");
  write(dir, LISTS, text({ lists: [] }));
  const { errors } = checkRatchet({ cwd: dir, baseRef: "main" });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /no longer in scripts\/ratchet-lists\.json/);
});

test("checkRatchet fetches origin/main when the checkout has no such ref", (t) => {
  const origin = repo(t);
  write(origin, LISTS, descriptor("a"));
  write(origin, LIST, text([violation("a", "x.ts", "y.ts")]));
  commit(origin, "base");
  const clone = mkdtempSync(path.join(tmpdir(), "ratchet-clone-"));
  t.after(() => rmSync(clone, { recursive: true, force: true }));
  git(clone, "init", "--quiet", "--initial-branch=feature");
  git(clone, "remote", "add", "origin", origin);
  git(clone, "config", "user.email", "test@example.com");
  git(clone, "config", "user.name", "test");
  git(clone, "config", "commit.gpgsign", "false");
  git(clone, "fetch", "--quiet", "origin", "main");
  git(clone, "reset", "--quiet", "--hard", "FETCH_HEAD");
  git(clone, "update-ref", "-d", "refs/remotes/origin/main");
  assert.throws(() => git(clone, "rev-parse", "--verify", "origin/main"));
  write(
    clone,
    LIST,
    text([violation("a", "x.ts", "y.ts"), violation("a", "x.ts", "z.ts")]),
  );
  const { errors } = checkRatchet({ cwd: clone });
  assert.deepEqual(errors, [`${LIST} [a] x.ts -> z.ts`]);
});

test("checkRatchet says so when origin/main is neither here nor reachable", (t) => {
  const dir = repo(t);
  write(dir, LISTS, descriptor("a"));
  write(dir, LIST, text([]));
  commit(dir, "base");
  assert.throws(() => checkRatchet({ cwd: dir }), /cannot be fetched/);
});
