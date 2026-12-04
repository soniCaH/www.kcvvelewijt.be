#!/usr/bin/env node
// The two module rules dependency-cruiser cannot judge (#3967), chained into `check-borders.mjs`:
//   `<tree>-test-location`  a test file sits in `<module>/tests/` (a test in the tree root: `<tree>/tests/`).
//                           A file location is not an import, so depcruise has no rule for it.
//   `<tree>-sibling-modules` two modules of a tree never import each other (type-only included). The files
//                           directly in the tree root are shared and exempt. Test code and test-only
//                           modules do not count. Only the trees with `"siblings": true`.
// The trees are in `scripts/module-trees.json`. The old breaks are in `.module-borders-known-violations.json`
// (the same shape as the depcruise list, registered in `scripts/ratchet-lists.json`: it only shrinks).
// `--shrink` deletes the entries that are fixed and adds none; `--baseline` writes every break found (a new rule). What a red line means:
// `docs/agents/module-borders.md`.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
export const KNOWN = ".module-borders-known-violations.json";
export const TREES = JSON.parse(
  readFileSync(path.join(repoRoot, "scripts/module-trees.json"), "utf8"),
);

// What a test file is: `scripts/test-code.json`, the list the depcruise config reads too.
const patterns = JSON.parse(
  readFileSync(path.join(repoRoot, "scripts/test-code.json"), "utf8"),
);
const TEST_FILE = new RegExp(patterns.testFile);
// Test code, fixtures and mocks included: it may reach across modules, and it does not count as a
// dependency between two modules.
const TEST_CODE = new RegExp(
  `${patterns.testFile}|(^|/)(${patterns.testDirs.join("|")})/|${patterns.fixtureFile}`,
);

const sorted = (list) => [...list].sort((a, b) => a.localeCompare(b));

// A test file outside `tests/`: where it should be (its module's `tests/`, or `<tree>/tests/` for a test
// in the tree root).
export const locationBreaks = ({ id, dir }, files) =>
  files
    .filter((file) => file.startsWith(`${dir}/`) && TEST_FILE.test(file))
    .flatMap((file) => {
      const [first, ...rest] = file.slice(dir.length + 1).split("/");
      const inTree = rest.length === 0;
      const home = `${dir}/${inTree ? "" : `${first}/`}tests/`;
      return !inTree && (first === "tests" || rest[0] === "tests")
        ? []
        : [
            {
              type: "module",
              from: file,
              to: home,
              rule: { severity: "error", name: `${id}-test-location` },
            },
          ];
    });

// Pairs of modules that import each other. `modules` is the `modules` array of depcruise's JSON output.
export const siblingBreaks = ({ id, dir, testOnlyModules = [] }, modules) => {
  const moduleOf = (file) => {
    if (!file.startsWith(`${dir}/`)) return null;
    const [first, ...rest] = file.slice(dir.length + 1).split("/");
    return rest.length === 0 || testOnlyModules.includes(first) ? null : first;
  };
  const edges = new Map();
  modules
    .filter(({ source }) => !TEST_CODE.test(source))
    .forEach(({ source, dependencies }) =>
      dependencies
        .filter(({ resolved }) => !TEST_CODE.test(resolved))
        .forEach(({ resolved }) => {
          const [from, to] = [moduleOf(source), moduleOf(resolved)];
          if (from && to && from !== to) {
            const key = `${from}\u0000${to}`;
            edges.set(key, [...(edges.get(key) ?? []), [source, resolved]]);
          }
        }),
    );
  return sorted([...edges.keys()])
    .map((key) => key.split("\u0000"))
    .filter(([a, b]) => a < b && edges.has(`${b}\u0000${a}`))
    .map(([a, b]) => ({
      type: "pair",
      from: `${dir}/${a}`,
      to: `${dir}/${b}`,
      rule: { severity: "error", name: `${id}-sibling-modules` },
      // The first import of each direction, so a red line says where to look. Not written to the list.
      witness: [
        edges.get(`${a}\u0000${b}`)[0],
        edges.get(`${b}\u0000${a}`)[0],
      ].map(([source, resolved]) => `${source} → ${resolved}`),
    }));
};

const walk = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        /^(node_modules|\.next|dist|coverage)$/.test(entry.name)
          ? []
          : entry.isDirectory()
            ? walk(path.join(dir, entry.name))
            : [path.join(dir, entry.name)],
      )
    : [];

const cruiseModules = (cwd, tree) => {
  const atRoot = path.relative(repoRoot, cwd) === "";
  const run = spawnSync(
    process.execPath,
    [
      path.join(
        repoRoot,
        "node_modules/dependency-cruiser/bin/dependency-cruiser.mjs",
      ),
      tree.dir,
      "--config",
      path.join(repoRoot, ".dependency-cruiser.cjs"),
      "--ts-config",
      atRoot ? "apps/web/tsconfig.json" : "tsconfig.json",
      "--include-only",
      `^${tree.dir}/`,
      "--output-type",
      "json",
    ],
    { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
  );
  try {
    return JSON.parse(run.stdout).modules;
  } catch {
    throw new Error(
      `check-modules: dependency-cruiser gave no JSON for ${tree.dir}: ${run.stderr || run.stdout}`,
    );
  }
};

// The trees this run looks at: all of them from the repo root, the ones inside the workspace otherwise.
const treesAt = (cwd) => {
  const workspace = path.relative(repoRoot, cwd).split(path.sep).join("/");
  return TREES.filter(
    ({ dir }) => workspace === "" || dir.startsWith(`${workspace}/`),
  );
};

export const findBreaks = (cwd) =>
  treesAt(cwd).flatMap((tree) => [
    ...locationBreaks(
      tree,
      walk(path.join(repoRoot, tree.dir)).map((file) =>
        path.relative(repoRoot, file).split(path.sep).join("/"),
      ),
    ),
    ...(tree.siblings ? siblingBreaks(tree, cruiseModules(cwd, tree)) : []),
  ]);

const idOf = ({ rule, from, to }) => `${rule.name}\u0000${from}\u0000${to}`;
const readKnown = () =>
  existsSync(path.join(repoRoot, KNOWN))
    ? JSON.parse(readFileSync(path.join(repoRoot, KNOWN), "utf8"))
    : [];

const entry = ({ type, from, to, rule }) => ({ type, from, to, rule });
const write = (list) =>
  writeFileSync(
    path.join(repoRoot, KNOWN),
    `${JSON.stringify(list, null, 2)}\n`,
  );

// Prints the new breaks (and, from the repo root, the stale entries). Returns whether it is green.
export const runModules = ({
  cwd = process.cwd(),
  shrink = false,
  baseline = false,
} = {}) => {
  const atRoot = path.relative(repoRoot, cwd) === "";
  const found = findBreaks(cwd);
  const known = readKnown();
  const knownIds = new Set(known.map(idOf));
  const foundIds = new Set(found.map(idOf));
  const fresh = found.filter((violation) => !knownIds.has(idOf(violation)));
  const stale = known.filter((violation) => !foundIds.has(idOf(violation)));
  fresh.forEach(({ rule, from, to, witness }) =>
    console.error(
      `  error ${rule.name}: ${from} → ${to}${witness ? ` (${witness.join("; ")})` : ""}`,
    ),
  );
  if (atRoot && baseline) {
    write(found.map(entry));
    console.log(`${KNOWN}: ${found.length} entries written`);
    return true;
  }
  if (atRoot && shrink) {
    write(known.filter((violation) => foundIds.has(idOf(violation))));
    console.log(`${KNOWN}: ${stale.length} stale entries removed`);
  } else if (atRoot && stale.length > 0) {
    console.error(
      `\n  ${stale.length} stale known violations in ${KNOWN} (fixed; run \`pnpm borders:shrink\`)`,
    );
  }
  return fresh.length === 0;
};

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exit(
    runModules({
      shrink: process.argv.includes("--shrink"),
      baseline: process.argv.includes("--baseline"),
    })
      ? 0
      : 1,
  );
