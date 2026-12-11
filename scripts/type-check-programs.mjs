// The type-check programs of the workspaces, and the tracked TypeScript files none of them reads (#4135).
// Pure functions; `scripts/check-type-check-programs.test.mjs` proves each on a small sample and runs
// them over the real tree. TypeScript's `**` skips a folder whose name starts with a dot, so a file in
// `.storybook/` is type-checked only when an `include` names that folder and that extension (#3286).
import path from "node:path";

// A declaration file holds types only, so no program has to read it.
const DECLARATION = /\.d\.[cm]?ts$/u;

// `.ts`, `.tsx`, `.mts` and `.cts`, without the declaration files.
export const typeScriptFiles = (tracked) =>
  tracked.filter(
    (file) => /\.[cm]?tsx?$/u.test(file) && !DECLARATION.test(file),
  );

// The tsconfig of every `tsgo` call in the `type-check` and `build` scripts of a workspace, read from
// the scripts so that a new program is picked up by itself. `-p`/`--project` names one; so does the
// every path after `--build`/`-b` up to the next flag; a call with none reads `tsconfig.json`.
// shortcut: a call is read between `&&`, `||`, `;` and `|`, and a tsconfig path with a space or a quote is
// not read; upgrade to a shell parser if a script ever needs either.
const configsOf = (words) => {
  const after = (pattern) => {
    const flag = words.findIndex((word) => pattern.test(word));
    return flag < 0 ? [] : words.slice(flag + 1);
  };
  const project = after(/^(-p|--project)$/u).find(
    (word) => !word.startsWith("-"),
  );
  // `--build` takes every path up to the next flag: `tsgo --build a.json b.json` builds both.
  const built = after(/^(-b|--build)$/u);
  const stop = built.findIndex((word) => word.startsWith("-"));
  const buildConfigs = stop < 0 ? built : built.slice(0, stop);
  if (project) return [project];
  return buildConfigs.length > 0 ? buildConfigs : ["tsconfig.json"];
};

export const programsOf = (scripts) => {
  const calls = ["type-check", "build"]
    .flatMap((name) => (scripts[name] ?? "").split(/&&|\|\||;|\|/u))
    .map((call) => call.trim().split(/\s+/u))
    .filter(([command]) => command === "tsgo");
  return [...new Set(calls.flatMap(configsOf))];
};

// The workspace that owns a file: the deepest folder of `dirs` above it, or undefined.
export const ownerOf = (file, dirs) =>
  dirs
    .filter((dir) => file.startsWith(`${dir}/`))
    .sort((a, b) => b.length - a.length)[0];

// The tracked TypeScript files that no program of their workspace reads, and the ones outside every
// workspace. `covered` maps a workspace folder to the repo-relative paths of all its programs together.
export const uncheckedFiles = ({ tracked, dirs, covered }) =>
  typeScriptFiles(tracked)
    .filter((file) => {
      const owner = ownerOf(file, dirs);
      return owner === undefined || !covered.get(owner)?.has(file);
    })
    .sort();

// `tsgo --listFilesOnly` prints absolute paths: keep the ones inside the repo, relative to its root.
export const repoRelative = (root, listed) =>
  new Set(
    listed
      .split("\n")
      .filter(Boolean)
      .map((line) => path.relative(root, line))
      .filter((rel) => !rel.startsWith("..")),
  );
