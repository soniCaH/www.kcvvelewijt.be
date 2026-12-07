// The pure checks behind `check-doc-rules.test.mjs` (#4009): rules whose subject is a document or a
// config that must agree with the code. Each returns a list of break messages, empty when it holds,
// and is proven on a bad and a good sample in the test before it runs over the real tree.
//
//   R52  turbo.json has a task for every workspace script, and a source-only one has `outputs: []`
//   R61  a glossary term has its section in the domain reference, or links to a section of it
//   R158 every event and parameter the GA4 guide names exists, and its dimension label is the taxonomy's
//   R159 a backticked `file:line` reference points at a line that exists and holds what its line of the doc names
//   R169 the Node floor in the README equals `engines.node` and `.nvmrc`

import { stripFences } from "./check-doc-paths.mjs";

// --- R52 -----------------------------------------------------------------------------------------------

// The build of a package that only type-checks writes nothing, so Turbo must not look for `dist/**`.
// Every `&&` step of the build must only type-check: `tsgo --noEmit && vite build` still emits.
const TYPE_CHECK_STEP =
  /^(?:pnpm (?:run )?type-check|tsgo\b(?=.*--noEmit)(?!.*--build))(?: |$)/u;
// Any other shell operator (`;`, `||`, a pipe, a single `&`, a substitution, a redirect) is a command this
// does not parse, so the build is not read as source-only.
const OTHER_OPERATOR = /[;|`$<>]|(?<!&)&(?!&)/u;
const isSourceOnlyBuild = (build) =>
  build !== "" &&
  !OTHER_OPERATOR.test(build) &&
  build.split("&&").every((step) => TYPE_CHECK_STEP.test(step.trim()));

// `workspaces`: `{ name, scripts }` of every workspace. `tasks`: the keys of the root `turbo.json`
// (`build`, or `@kcvv/web#build` for one package) with their definitions, and the tasks a workspace's
// own `turbo.json` adds (`{ name, tasks }`). A script whose name is a task anywhere is a task in every
// workspace that has it: Turbo runs a task only in a package that defines it, so a missing entry
// skips that package without a word.
export const turboTaskBreaks = ({
  workspaces,
  rootTasks,
  ownTasks = [],
  allowed = [],
}) => {
  const qualified = new Map(Object.entries(rootTasks));
  for (const { name, tasks } of ownTasks) {
    for (const [task, definition] of Object.entries(tasks)) {
      qualified.set(task.includes("#") ? task : `${name}#${task}`, definition);
    }
  }
  const generic = new Set(
    [...qualified.keys()].filter((key) => !key.includes("#")),
  );
  // `allowed`: scripts that are never run through Turbo, so a task for one of them is not a task name.
  const taskNames = new Set(
    [...qualified.keys()]
      .map((key) => key.split("#").at(-1))
      .filter((name) => !allowed.includes(name)),
  );
  // The outputs Turbo expects of a package's build. A root `pkg#build` entry replaces the generic task, so it
  // has only what it lists; a package's own `turbo.json` extends the root, so it inherits the root's outputs
  // when it lists none, and `$TURBO_EXTENDS$` stands for them when it lists some.
  const buildOutputs = (name) => {
    const root = rootTasks[`${name}#build`] ?? rootTasks.build;
    const base = root?.outputs ?? [];
    const own = ownTasks.find((entry) => entry.name === name)?.tasks;
    const ownBuild = own?.build ?? own?.[`${name}#build`];
    if (ownBuild?.outputs === undefined) return base;
    return ownBuild.outputs.flatMap((output) =>
      output === "$TURBO_EXTENDS$" ? base : [output],
    );
  };
  const hasScript = (pkg, script) =>
    workspaces.some(({ name, scripts }) => name === pkg && script in scripts);
  return [
    ...workspaces.flatMap(({ name, scripts }) =>
      Object.keys(scripts)
        .filter(
          (script) =>
            taskNames.has(script) &&
            !generic.has(script) &&
            !qualified.has(`${name}#${script}`),
        )
        .map(
          (script) =>
            `${name}: script \`${script}\` is a task elsewhere and has no entry here`,
        ),
    ),
    ...[...qualified.keys()]
      .filter((key) => key.includes("#"))
      .filter((key) => !hasScript(...key.split("#")))
      .map(
        (key) => `turbo.json: \`${key}\` names a script that does not exist`,
      ),
    ...workspaces
      .filter(({ scripts }) => isSourceOnlyBuild(scripts.build ?? ""))
      .filter(({ name }) => buildOutputs(name).length > 0)
      .map(
        ({ name }) =>
          `${name}: a build that only type-checks needs \`${name}#build\` with \`outputs: []\``,
      ),
  ];
};

// --- R61 -----------------------------------------------------------------------------------------------

// GitHub's heading anchor: lower case, only letters, digits, spaces and hyphens, spaces to hyphens.
export const headingSlug = (heading) =>
  heading
    .toLowerCase()
    .replace(/`/gu, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s/gu, "-");

// Outside a code fence, a `##`..`####` line is a heading.
export const headings = (markdown) =>
  stripFences(markdown)
    .split("\n")
    .flatMap((line) => {
      const match = /^#{2,4} (.+)$/u.exec(line);
      return match ? [match[1].trim()] : [];
    });

export const glossaryEntries = (glossary) =>
  glossary
    .split(/\n(?=\*\*)/u)
    .filter((block) => /^\*\*[^*]+\*\*:/u.test(block))
    .map((block) => ({
      term: /^\*\*([^*]+)\*\*/u.exec(block)[1],
      anchors: Array.from(
        block.matchAll(/domain-reference\.md#([\w-]+)/gu),
        (match) => match[1],
      ),
    }));

export const glossaryBreaks = (glossary, reference) => {
  const titles = headings(reference);
  const slugs = new Set(titles.map(headingSlug));
  const lower = new Set(titles.map((title) => title.toLowerCase()));
  return glossaryEntries(glossary)
    .filter(
      ({ term, anchors }) =>
        !lower.has(term.toLowerCase()) &&
        !slugs.has(headingSlug(term)) &&
        !anchors.some((anchor) => slugs.has(anchor)),
    )
    .map(
      ({ term }) =>
        `GLOSSARY.md: ${term} has no section in the domain reference and links to none`,
    );
};

// --- R169 ----------------------------------------------------------------------------------------------

export const nodeFloorBreaks = ({ readme, engines, nvmrc }) => {
  const floor = /^>=\s*(\d+)/u.exec(engines)?.[1];
  const named = /Node(?:\.js)?\s+(\d+)\+/u.exec(readme)?.[1];
  const pinned = /^v?(\d+)(?:\.|$)/u.exec(nvmrc.trim())?.[1];
  return [
    ...(pinned === undefined
      ? [`.nvmrc "${nvmrc.trim()}" names no Node major (24, v24 or 24.1.0)`]
      : []),
    ...(floor === undefined ? [`engines.node "${engines}" is not ">=N"`] : []),
    ...(named === undefined ? ["README.md names no `Node.js N+` floor"] : []),
    ...(floor !== undefined && named !== undefined && floor !== named
      ? [`README.md says Node.js ${named}+, engines.node says ${engines}`]
      : []),
    ...(floor !== undefined && pinned !== undefined && floor !== pinned
      ? [`.nvmrc pins Node ${pinned}, engines.node says ${engines}`]
      : []),
  ];
};

// --- R158 ----------------------------------------------------------------------------------------------

const SNAKE_NAME = /`([a-z][a-z0-9]*(?:_[a-z0-9]+)+)`/gu;

// A `| Label | `param` | ... |` row of the dimensions table, and every snake_case name in backticks
// outside a code fence. `literals` is every snake_case string literal in the app's non-test source.
export const guideBreaks = ({ guide, params, literals, outside }) => {
  const byName = new Map(params.map((param) => [param.parameterName, param]));
  const prose = stripFences(guide);
  const known = new Set(outside);
  const unknown = [
    ...new Set(Array.from(prose.matchAll(SNAKE_NAME), (m) => m[1])),
  ]
    .filter(
      (name) => !byName.has(name) && !literals.has(name) && !known.has(name),
    )
    .map(
      (name) =>
        `guide names \`${name}\`, which neither the code nor the taxonomy has`,
    );
  const labels = prose.split("\n").flatMap((line) => {
    const row = /^\|\s*([^|`]+?)\s*\|\s*`([a-z][a-z0-9_]*)`\s*\|/u.exec(line);
    if (!row) return [];
    const param = byName.get(row[2]);
    if (!param) {
      return [
        `guide's dimension table names \`${row[2]}\`, which the taxonomy does not list`,
      ];
    }
    return param.displayName !== row[1]
      ? [
          `guide labels \`${row[2]}\` "${row[1]}", the taxonomy says "${param.displayName}"`,
        ]
      : [];
  });
  return [...labels, ...unknown];
};

// --- R159 ----------------------------------------------------------------------------------------------

const BACKTICKED = /`([^`\n]+)`/gu;
const LINE_REF =
  /^((?:[\w.()[\]@-]+\/)*[\w.[\]-]+\.[a-z]+):(\d+)(?:-(\d+)|((?:,\d+)+))?$/u;
const NAME = /^[A-Za-z_][\w.]{2,}$/u;
const EVENT_NAME = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/u;
const FILE_NAME = /\.[a-z]+$/u;
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
// A whole identifier: `a_click` is not found in `a_click_extra`.
const holds = (line, name) =>
  new RegExp(
    `(?<![A-Za-z0-9_])${escapeRegExp(name)}(?![A-Za-z0-9_])`,
    "u",
  ).test(line);

// A backticked `file:line`, `file:from-to` or `file:a,b` in a document: the file is tracked (one file, not
// every path that ends the same way), every cited line is in it, and when the same line of the document
// backticks names, the cited lines hold one of them. The names are the event and parameter names
// (snake_case) when the line has any, else its identifiers; a file name is no name. `tracked` lists the
// tracked paths and `linesOf` reads one; a reference is a path that ends a tracked path, so `Foo.tsx:12`
// and `apps/web/src/Foo.tsx:12` both resolve. Fenced blocks are skipped.
export const lineRefBreaks = ({ file, text, tracked, linesOf }) =>
  stripFences(text)
    .split("\n")
    .flatMap((line) => {
      const tokens = Array.from(line.matchAll(BACKTICKED), (m) => m[1]);
      const identifiers = tokens.filter(
        (t) => !LINE_REF.test(t) && NAME.test(t) && !FILE_NAME.test(t),
      );
      const events = identifiers.filter((t) => EVENT_NAME.test(t));
      const names = events.length > 0 ? events : identifiers;
      return tokens.flatMap((token) => {
        const ref = LINE_REF.exec(token);
        if (!ref) return [];
        const where = `${file}: \`${token}\``;
        const exact = tracked.includes(ref[1]);
        const matches = exact
          ? [ref[1]]
          : tracked.filter((path) => path.endsWith(`/${ref[1]}`));
        if (matches.length === 0)
          return [`${where} names a file that is not tracked`];
        if (matches.length > 1)
          return [`${where} is ambiguous: ${matches.join(", ")}`];
        const lines = linesOf(matches[0]);
        const cited = ref[4]
          ? [ref[2], ...ref[4].slice(1).split(",")].map(Number)
          : [Number(ref[2]), ...(ref[3] ? [Number(ref[3])] : [])];
        const [from, to] = [cited[0], cited.at(-1)];
        if (cited.some((n) => n < 1) || (ref[3] && from > to))
          return [`${where} is not a line range`];
        if (Math.max(...cited) > lines.length)
          return [
            `${where} is past the end of the file (${lines.length} lines)`,
          ];
        const read = ref[4]
          ? cited.map((n) => lines[n - 1])
          : lines.slice(from - 1, to);
        return names.length === 0 ||
          read.some((held) => names.some((name) => holds(held, name)))
          ? []
          : [`${where} does not hold ${names.join(", ")}`];
      });
    });
