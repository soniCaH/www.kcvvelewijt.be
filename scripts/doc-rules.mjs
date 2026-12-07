// The pure checks behind `check-doc-rules.test.mjs` (#4009): rules whose subject is a document or a
// config that must agree with the code. Each returns a list of break messages, empty when it holds,
// and is proven on a bad and a good sample in the test before it runs over the real tree.
//
//   R52  turbo.json has a task for every workspace script, and a source-only one has `outputs: []`
//   R61  a glossary term has its section in the domain reference, or links to a parent section
//   R158 every event and parameter the GA4 guide names exists, and its dimension label is the taxonomy's
//   R159 a `file:line` reference in a table row points at the line that holds what the row names
//   R169 the Node floor in the README equals `engines.node` and `.nvmrc`

// --- R52 -----------------------------------------------------------------------------------------------

// The build of a package that only type-checks writes nothing, so Turbo must not look for `dist/**`.
const SOURCE_ONLY_BUILD = /^(?:pnpm (?:run )?type-check|tsgo --noEmit)(?: |$)/u;

// `workspaces`: `{ name, scripts }` of every workspace. `tasks`: the keys of the root `turbo.json`
// (`build`, or `@kcvv/web#build` for one package) with their definitions, and the tasks a workspace's
// own `turbo.json` adds (`{ name, tasks }`). A script whose name is a task anywhere is a task in every
// workspace that has it: Turbo runs a task only in a package that defines it, so a missing entry
// skips that package without a word.
export const turboTaskBreaks = ({ workspaces, rootTasks, ownTasks = [] }) => {
  const qualified = new Map(Object.entries(rootTasks));
  for (const { name, tasks } of ownTasks) {
    for (const [task, definition] of Object.entries(tasks)) {
      qualified.set(task.includes("#") ? task : `${name}#${task}`, definition);
    }
  }
  const generic = new Set(
    [...qualified.keys()].filter((key) => !key.includes("#")),
  );
  const taskNames = new Set(
    [...qualified.keys()].map((key) => key.split("#").at(-1)),
  );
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
      .filter(({ scripts }) => SOURCE_ONLY_BUILD.test(scripts.build ?? ""))
      .filter(
        ({ name }) =>
          JSON.stringify(qualified.get(`${name}#build`)?.outputs) !== "[]",
      )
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
export const headings = (markdown) => {
  let fenced = false;
  return markdown.split("\n").flatMap((line) => {
    if (/^\s*(?:```|~~~)/u.test(line)) fenced = !fenced;
    const match = fenced ? null : /^#{2,4} (.+)$/u.exec(line);
    return match ? [match[1].trim()] : [];
  });
};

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
  const pinned = /^v?(\d+)\./u.exec(nvmrc.trim())?.[1];
  return [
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

// Named in the guide and in neither the code nor the taxonomy, on purpose: what GA4 measures by itself
// (Enhanced Measurement) and the legacy GTM Data Layer Variables the guide says are not GA4 dimensions.
export const GA4_OWN = [
  "page_location",
  "session_id",
  "page_view",
  "file_download",
  "file_name",
  "file_extension",
  "link_url",
  "search_term",
];
export const LEGACY_DLVS = ["target_id", "match_status", "source_entity_type"];

const SNAKE_NAME = /`([a-z][a-z0-9]*(?:_[a-z0-9]+)+)`/gu;

// A `| Label | `param` | ... |` row of the dimensions table, and every snake_case name in backticks
// outside a code fence. `literals` is every snake_case string literal in the app's non-test source.
export const guideBreaks = ({ guide, params, literals }) => {
  const byName = new Map(params.map((param) => [param.parameterName, param]));
  const prose = guide.replace(/^\s*(```|~~~)[\s\S]*?^\s*\1/gmu, "");
  const known = new Set([...GA4_OWN, ...LEGACY_DLVS]);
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
    const param = row && byName.get(row[2]);
    return param && param.displayName !== row[1]
      ? [
          `guide labels \`${row[2]}\` "${row[1]}", the taxonomy says "${param.displayName}"`,
        ]
      : [];
  });
  return [...labels, ...unknown];
};

// --- R159 ----------------------------------------------------------------------------------------------

const LINE_REF =
  /`?((?:[\w.()[\]@-]+\/)*[\w.[\]-]+\.(?:tsx?|mjs|cjs|css|sh)):(\d+)(?:-(\d+))?`?/gu;

// A table row that names an event or parameter (snake_case, in backticks) and cites `file:line`: the
// cited line holds one of the names. `tracked` lists the tracked paths and `linesOf` reads one; a
// reference is a path that ends a tracked path, so `Foo.tsx:12` and `apps/web/src/Foo.tsx:12` resolve.
export const lineRefBreaks = ({ file, text, tracked, linesOf }) =>
  text.split("\n").flatMap((line, index) => {
    if (!line.startsWith("|")) return [];
    const names = Array.from(line.matchAll(SNAKE_NAME), (m) => m[1]);
    if (names.length === 0) return [];
    return Array.from(line.matchAll(LINE_REF), (ref) => {
      const where = `${file}:${index + 1}: ${ref[1]}:${ref[2]}`;
      const target = tracked.find(
        (path) => path === ref[1] || path.endsWith(`/${ref[1]}`),
      );
      if (target === undefined)
        return `${where} names a file that is not tracked`;
      const lines = linesOf(target);
      const from = Number(ref[2]);
      const to = Number(ref[3] ?? ref[2]);
      const held = lines
        .slice(from - 1, to)
        .some((cited) => names.some((name) => cited.includes(name)));
      return held ? null : `${where} does not hold ${names.join(", ")}`;
    }).filter(Boolean);
  });
