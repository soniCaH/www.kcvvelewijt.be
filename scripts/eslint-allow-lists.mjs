#!/usr/bin/env node
// The allow lists kept as `ignores` arrays in the ESLint configs (#4053). A rule block that carries
// `rules` and an `ignores` array switches the rule off for those files: each path in it is a site that
// breaks the rule on purpose. This module finds them in the loaded configs and pins them in
// `scripts/eslint-allow-lists.json`, which the ratchet reads (`scripts/check-ratchet.mjs`, format
// `eslint-allow-list`), so a list may only shrink. `scripts/eslint-allow-lists.test.mjs` fails when a config
// and the pin differ. How to read it: `docs/agents/module-borders.md` → "Allow lists in a config".
// Rewrite the pin after you removed a path: `node scripts/eslint-allow-lists.mjs --write`.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { listTracked } from "./check-doc-paths.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

export const PIN = "scripts/eslint-allow-lists.json";

// Not an allow list: a rule that holds for source code and not for the code that tests it. A glob that
// opens with `**/` and names a test, story, mock, fixture, test-helper or test-only folder.
export const SCOPE =
  /^\*\*\/(?:\*\.(?:test|spec|stories|mocks|fixtures)\.|(?:__tests__|tests|test-helpers|lint)\/\*\*$)/u;

// `{ "<workspace>: <rule ids>": ["<path>", ...] }` for the config of one workspace: the paths of the
// `ignores` of every block that sets rules, scope globs left out. A block without `rules` is a global
// ignore (build output, generated files): it is not a list of breaks and is not held. Blocks that set the
// same rules are one group. Paths and groups are sorted, so the pin is stable.
export const allowListsOf = (workspace, config) => {
  const groups = [config].flat(Infinity).reduce((map, block) => {
    const rules = Object.keys(block?.rules ?? {}).sort();
    const paths = (
      rules.length === 0 || !Array.isArray(block.ignores) ? [] : block.ignores
    ).filter((glob) => !SCOPE.test(glob));
    if (paths.length === 0) return map;
    const group = `${workspace}: ${rules.join(", ")}`;
    return map.set(group, new Set([...(map.get(group) ?? []), ...paths]));
  }, new Map());
  return Object.fromEntries(
    [...groups]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([group, paths]) => [group, [...paths].sort()]),
  );
};

export const configsOf = (root = repoRoot) =>
  listTracked(root).filter((file) => /(^|\/)eslint\.config\.mjs$/u.test(file));

// Every tracked config, loaded.
export const readAllowLists = async (root = repoRoot) =>
  Object.fromEntries(
    Object.entries(
      Object.assign(
        {},
        ...(await Promise.all(
          configsOf(root).map(async (file) =>
            allowListsOf(
              path.dirname(file),
              (await import(pathToFileURL(path.join(root, file)).href)).default,
            ),
          ),
        )),
      ),
    ).sort(([a], [b]) => a.localeCompare(b)),
  );

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const lists = await readAllowLists();
  if (process.argv.includes("--write")) {
    writeFileSync(path.join(repoRoot, PIN), JSON.stringify(lists));
    execFileSync("pnpm", ["exec", "prettier", "--write", PIN], {
      cwd: repoRoot,
      stdio: "inherit",
    });
  } else {
    console.log(JSON.stringify(lists, null, 2));
  }
}
