#!/usr/bin/env node
// The ratchet (#3966): a list of known breaks may only shrink. Every list is registered in
// `scripts/ratchet-lists.json`; this script compares each one with the merge-base with `origin/main` and
// fails when an entry was added. A new break is red in the tool (dependency-cruiser, ESLint); this is
// what stops the same PR from silencing it by adding it to the list. How to read it:
// `docs/agents/module-borders.md`. Run from anywhere: `node scripts/check-ratchet.mjs`.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

export const LISTS = "scripts/ratchet-lists.json";
export const KINDS = ["short", "guarded", "allow"];

// A format reads a list file into `{ group, key, count }` entries. A `group` is what the list is
// divided by (a dependency-cruiser rule name, an ESLint rule id); a `key` names one break in it.
const entriesOf = {
  // `[{ type, from, to, rule: { name }, cycle?: [{ name }] }]`, as `depcruise --baseline` writes it.
  // A cycle is the same cycle whatever module it starts at, so its key is the sorted module names.
  "dependency-cruiser": (text) =>
    JSON.parse(text).map((violation) => ({
      group: violation.rule.name,
      key: violation.cycle
        ? `cycle: ${violation.cycle
            .map(({ name }) => name)
            .sort()
            .join(" | ")}`
        : `${violation.from} -> ${violation.to}${
            violation.via
              ? ` via ${violation.via
                  .map(({ name }) => name)
                  .sort()
                  .join(" | ")}`
              : ""
          }`,
      count: 1,
    })),
  // `{ "<file>": { "<rule id>": { count } } }`, as `eslint --suppress-all` writes it. A higher count
  // for a file and rule is a gain too.
  "eslint-suppressions": (text) =>
    Object.entries(JSON.parse(text)).flatMap(([file, rules]) =>
      Object.entries(rules).map(([rule, { count }]) => ({
        group: rule,
        key: file,
        count,
      })),
    ),
  // `{ "<workspace>: <rule ids>": ["<path>"] }`, as `scripts/eslint-allow-lists.mjs` writes it: the paths
  // a rule block of an ESLint config leaves out of the rule (#4053).
  "eslint-allow-list": (text) =>
    Object.entries(JSON.parse(text)).flatMap(([group, paths]) =>
      paths.map((key) => ({ group, key, count: 1 })),
    ),
  // The same file shape, for old breaks that go only when their file changes for another reason: every key
  // is a group of kind `guarded` (`scripts/line-ref-breaks.json`, #4009).
  "guarded-list": (text) =>
    Object.entries(JSON.parse(text)).flatMap(([group, keys]) =>
      keys.map((key) => ({ group, key, count: 1 })),
    ),
};
export const FORMATS = Object.keys(entriesOf);

// A format whose file names its own groups: every key of the file is a group of kind `allow`. The merge-base
// file says which groups existed, so only a group the merge-base file lacks may be seeded, and nothing has to
// be declared in `scripts/ratchet-lists.json` for it.
const groupsOf = {
  "eslint-allow-list": (text) =>
    Object.fromEntries(
      Object.keys(JSON.parse(text)).map((group) => [group, "allow"]),
    ),
  "guarded-list": (text) =>
    Object.fromEntries(
      Object.keys(JSON.parse(text)).map((group) => [group, "guarded"]),
    ),
};

const git = (cwd, ...args) =>
  execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

const tryGit = (cwd, ...args) => {
  try {
    return git(cwd, ...args);
  } catch {
    return null;
  }
};

const isShallow = (cwd) =>
  tryGit(cwd, "rev-parse", "--is-shallow-repository") === "true";

const sleep = (ms) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const FETCH_TRIES = 3;
const FETCH_DELAY_MS = 500;

// The commit to compare with: the merge-base of HEAD and `origin/main`. `origin/main` is fetched when the
// checkout has no such ref (a CI checkout takes one branch, one commit). A shallow checkout has no common
// history, so the merge-base is out of reach: the tip of `origin/main` is used. A CI checkout of a pull
// request is the merge of the branch into `main`, so there the tip is the merge-base. Turbo runs several
// lints at once and each fetches: a fetch that fails because another one holds a lock is retried, and is
// forgiven when the ref is there afterwards. `baseRef` is `<remote>/<branch>` for a remote that exists, or
// any ref that already resolves.
export const resolveBase = (
  cwd,
  baseRef = "origin/main",
  delayMs = FETCH_DELAY_MS,
) => {
  const has = () =>
    tryGit(cwd, "rev-parse", "--verify", "--quiet", baseRef) !== null;
  if (!has()) {
    const [remote, ...branch] = baseRef.split("/");
    const remotes = (tryGit(cwd, "remote") ?? "").split("\n");
    if (branch.length === 0 || !remotes.includes(remote)) {
      throw new Error(
        `ratchet: ${baseRef} is not a ref here. RATCHET_BASE is <remote>/<branch> for a remote that exists (origin/main), or a ref that resolves (a branch, a tag, a commit).`,
      );
    }
    const fetchOnce = () =>
      git(
        cwd,
        "fetch",
        "--quiet",
        "--no-tags",
        ...(isShallow(cwd) ? ["--depth=1"] : []),
        remote,
        `+${branch.join("/")}:refs/remotes/${baseRef}`,
      );
    const fetchWithRetry = (attempt) => {
      try {
        fetchOnce();
        return null;
      } catch (error) {
        if (has()) return null;
        if (attempt + 1 >= FETCH_TRIES) return error;
        sleep(delayMs);
        return fetchWithRetry(attempt + 1);
      }
    };
    const failure = fetchWithRetry(0);
    if (failure) {
      throw new Error(
        `ratchet: ${baseRef} is not here and cannot be fetched (${String(failure.stderr ?? failure.message).trim()}). Run \`git fetch ${remote} ${branch.join("/")}\` and try again.`,
      );
    }
  }
  const mergeBase = tryGit(cwd, "merge-base", "HEAD", baseRef);
  if (mergeBase) return { commit: mergeBase, note: null };
  return {
    commit: git(cwd, "rev-parse", baseRef),
    note: `ratchet: no merge-base with ${baseRef} (shallow checkout); comparing with the tip of ${baseRef}. Rebase on it if this fails on an entry you did not add.`,
  };
};

const showAt = (cwd, commit, file) => tryGit(cwd, "show", `${commit}:${file}`);

const parseDescriptor = (text, where) => {
  const { lists } = JSON.parse(text);
  const errors = lists.flatMap((list) => [
    ...(FORMATS.includes(list.format)
      ? []
      : [
          `${where}: ${list.file}: unknown format "${list.format}" (${FORMATS.join(", ")})`,
        ]),
    ...Object.entries(list.groups).flatMap(([group, kind]) =>
      KINDS.includes(kind)
        ? []
        : [
            `${where}: ${list.file}: group ${group} has kind "${kind}" (${KINDS.join(", ")})`,
          ],
    ),
  ]);
  return { lists, errors };
};

const tally = (entries) =>
  entries.reduce(
    (map, { group, key, count }) =>
      map.set(
        `${group}\u0000${key}`,
        (map.get(`${group}\u0000${key}`) ?? 0) + count,
      ),
    new Map(),
  );

// The comparison itself, on the text of one list: the entries `head` holds that `base` does not, in the
// groups the base already had. A group the base did not declare is new, and may be seeded with its old
// breaks by the PR that adds the rule. An entry in a group the head does not declare is an error.
export const gains = ({
  format,
  headText,
  baseText,
  headGroups: declaredHead,
  baseGroups: declaredBase,
}) => {
  const groupsFrom = (text, declared) =>
    format in groupsOf && text !== null ? groupsOf[format](text) : declared;
  const headGroups = groupsFrom(headText, declaredHead);
  const baseGroups = groupsFrom(baseText, declaredBase);
  const head = entriesOf[format](headText);
  const base = tally(baseText === null ? [] : entriesOf[format](baseText));
  const errors = [];
  tally(head).forEach((count, id) => {
    const [group, key] = id.split("\u0000");
    if (!(group in headGroups)) {
      errors.push(
        `[${group}] ${key}: the group is not declared in ${LISTS}. Declare it there with a kind (${KINDS.join(", ")}), or fix the break.`,
      );
    } else if (group in baseGroups && count > (base.get(id) ?? 0)) {
      errors.push(`[${group}] ${key}`);
    }
  });
  return errors;
};

// `{ errors, note }`: one error per entry a list gained.
export const checkRatchet = ({
  cwd = repoRoot,
  baseRef = process.env.RATCHET_BASE ?? "origin/main",
} = {}) => {
  const descriptor = path.join(cwd, LISTS);
  const { commit, note } = resolveBase(cwd, baseRef);
  // A missing descriptor is no escape: every list the merge-base registered fails below.
  const head = existsSync(descriptor)
    ? parseDescriptor(readFileSync(descriptor, "utf8"), LISTS)
    : { lists: [], errors: [] };
  const baseText = showAt(cwd, commit, LISTS);
  const base = baseText
    ? parseDescriptor(baseText, `${LISTS} at the merge-base`)
    : { lists: [], errors: [] };
  const errors = [...head.errors];
  base.lists
    .filter(
      ({ file }) =>
        !head.lists.some((list) => list.file === file) &&
        existsSync(path.join(cwd, file)),
    )
    .forEach(({ file }) =>
      errors.push(
        `${file}: registered at the merge-base, no longer in ${LISTS}. A list leaves the ratchet by being deleted, not by being unregistered.`,
      ),
    );
  head.lists
    .filter(({ file }) => existsSync(path.join(cwd, file)))
    .forEach((list) => {
      const baseList = base.lists.find(({ file }) => file === list.file);
      const listErrors = gains({
        format: list.format,
        headText: readFileSync(path.join(cwd, list.file), "utf8"),
        baseText: showAt(cwd, commit, list.file),
        headGroups: list.groups,
        baseGroups: baseList?.groups ?? {},
      });
      listErrors.forEach((error) => errors.push(`${list.file} ${error}`));
    });
  return { errors, note };
};

// Prints the result and returns whether the ratchet holds.
export const runRatchet = (options) => {
  try {
    const { errors, note } = checkRatchet(options);
    if (note) console.error(note);
    if (errors.length === 0) {
      console.log("ratchet ok");
      return true;
    }
    console.error(errors.join("\n"));
    console.error(
      `\nratchet: ${errors.length} break(s) a known-breaks list gained against the merge-base. A list may only shrink: fix the break instead of listing it (docs/agents/module-borders.md).`,
    );
  } catch (error) {
    console.error(error.message);
  }
  return false;
};

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exit(runRatchet() ? 0 : 1);
