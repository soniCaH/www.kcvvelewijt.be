#!/usr/bin/env node
// The allow lists kept as `ignores` arrays in the ESLint configs (#4053). A rule block that carries
// `rules` and an `ignores` array switches the rules off for those files: each path in it is a site that
// breaks the rule on purpose. This module finds them in the loaded configs and pins them in
// `scripts/eslint-allow-lists.json`, which the ratchet reads (`scripts/check-ratchet.mjs`, format
// `eslint-allow-list`), so a list may only shrink. `scripts/eslint-allow-lists.test.mjs` fails when a config
// and the pin differ. How to read it: `docs/agents/module-borders.md` → "Allow lists in a config".
// Rewrite the pin after you removed a path: `node scripts/eslint-allow-lists.mjs --write`.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { listTracked } from "./check-doc-paths.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

export const PIN = "scripts/eslint-allow-lists.json";

// Not an allow list: a rule for source code that does not apply to the code that tests it. Exactly:
// `**/*.<test|spec|stories|mocks|fixtures>.<ext>` and `**/<__tests__|test|tests|fixtures|test-helpers|lint>/**`.
// A named file in a fixtures folder is held.
export const SCOPE =
  /^\*\*\/(?:\*\.(?:test|spec|stories|mocks|fixtures)\.|(?:__tests__|test|tests|fixtures|test-helpers|lint)\/\*\*$)/u;

// A rule turned off, as a bare setting or as the first element of an array.
const isOff = (setting) => ["off", 0].includes([setting].flat()[0]);

// `{ "<workspace>: <rule id>": ["<path>", ...] }` for the config of one workspace: one group per rule,
// expanded from the blocks that set it, with the paths of the `ignores` of those blocks, scope globs left
// out. A rule has a group (empty if it has no path) when it is a `kcvv/` rule, the repo's own plugin, when
// a block that sets it has an `ignores` array, or when the repo names it: its id is written between quotes
// in `source`, the text of the workspace's config (the repo wrote it; a rule that only an installed package
// sets is not named there). So adding the first path to a rule that was already there is a gain, however the
// blocks are laid out. A block that turns a rule off is not read for that rule, and a block without `rules`
// is a global ignore (build output, generated files): not a list of breaks. A negated path (`!x`) is
// refused. Blocks of installed packages are read like the repo's own. Sorted by path, not by group:
// `readAllowLists` sorts the groups.
export const allowListsOf = (workspace, config, source = "") => {
  const named = (id) =>
    source.includes(`"${id}"`) || source.includes(`'${id}'`);
  const groups = [config].flat(Infinity).reduce((map, block) => {
    const ignores = Array.isArray(block?.ignores) ? block.ignores : null;
    (ignores ?? []).forEach((glob) => {
      if (glob.startsWith("!"))
        throw new Error(
          `${workspace}: the negated ignore "${glob}" re-includes files; ${PIN} cannot hold it. Name the paths instead.`,
        );
    });
    return Object.entries(block?.rules ?? {})
      .filter(
        ([id, setting]) =>
          !isOff(setting) && (ignores || id.startsWith("kcvv/") || named(id)),
      )
      .reduce((next, [id]) => {
        const group = `${workspace}: ${id}`;
        return next.set(
          group,
          new Set([
            ...(next.get(group) ?? []),
            ...(ignores ?? []).filter((glob) => !SCOPE.test(glob)),
          ]),
        );
      }, map);
  }, new Map());
  return Object.fromEntries(
    [...groups].map(([group, paths]) => [group, [...paths].sort()]),
  );
};

export const configsOf = (root = repoRoot) =>
  listTracked(root).filter((file) =>
    /(^|\/)eslint\.config\.[cm]?[jt]s$/u.test(file),
  );

// Every tracked config, loaded.
export const readAllowLists = async (root = repoRoot) =>
  Object.fromEntries(
    (
      await Promise.all(
        configsOf(root).map(async (file) =>
          Object.entries(
            allowListsOf(
              path.dirname(file),
              (await import(pathToFileURL(path.join(root, file)).href)).default,
              readFileSync(path.join(root, file), "utf8"),
            ),
          ),
        ),
      )
    )
      .flat()
      .sort(([a], [b]) => a.localeCompare(b)),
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
