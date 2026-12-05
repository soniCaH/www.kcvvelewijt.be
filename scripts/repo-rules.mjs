// The repo-level prose rules of #3973, as pure functions over file text and parsed objects. They are
// proven in `check-workflow-rules.test.mjs` (workflows) and `check-repo-rules.test.mjs` (packages,
// config, docs), each on a bad and a good sample and then on the real tree. A root script has no YAML
// or TOML parser (no dependency is added for a few lines), so the two small readers below read the
// shapes this repo uses; the gap of each is written next to it.
import path from "node:path";
import { EXCLUDED_PREFIXES, findMissing } from "./check-doc-paths.mjs";

// --- reading ---------------------------------------------------------------------------------------

// A `#` comment is not a setting. A quoted string keeps its `#`. Works for YAML, TOML and shell.
// shortcut: a `#` inside a multi-line TOML string or a YAML block scalar is read as a comment;
// upgrade to a real parser if such a value ever matters to a rule.
const STRING_OR_HASH_COMMENT =
  /"(?:\\.|[^"\\\n])*"|'[^'\n]*'|(^|[ \t])#[^\n]*/gm;
export const stripHashComments = (text) =>
  text.replace(STRING_OR_HASH_COMMENT, (match, lead) =>
    lead === undefined ? match : lead,
  );

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
const indentOf = (line) => line.length - line.trimStart().length;
const unquote = (value) => value.trim().replace(/^(["'])(.*)\1$/u, "$2");

// The block under a top-level YAML key: its head line and the non-blank lines indented below it.
export const yamlBlock = (text, key) => {
  const lines = stripHashComments(text).split("\n");
  const start = lines.findIndex((line) =>
    new RegExp(`^["']?${key}["']?\\s*:`, "u").test(line),
  );
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(
    (line) => line.trim() !== "" && indentOf(line) === 0,
  );
  return {
    head: lines[start].replace(/^["']?[\w-]+["']?\s*:/u, "").trim(),
    lines: (end < 0 ? rest : rest.slice(0, end)).filter(
      (line) => line.trim() !== "",
    ),
  };
};

// The `on:` triggers of a workflow: the events, and whether a `paths` filter sits anywhere in it.
// shortcut: a flow map (`on: { push: { paths: [...] } }`) is read as words, not as a tree; the
// repo's workflows use block style.
export const workflowTriggers = (text) => {
  const block = yamlBlock(text, "on");
  if (!block) return null;
  const flow = block.head === "" ? [] : (block.head.match(/[\w-]+/gu) ?? []);
  const base = Math.min(...block.lines.map(indentOf));
  const keys = block.lines
    .filter((line) => indentOf(line) === base)
    .map((line) => /^\s*([\w-]+)\s*:/u.exec(line)?.[1])
    .filter(Boolean);
  const pathFilters = [block.head, ...block.lines].filter((line) =>
    /(?:^|[\s{,])(?:paths|paths-ignore)\s*:/u.test(line),
  );
  return { events: [...flow, ...keys], pathFilters };
};

// The jobs of a workflow: id, `name:` and `needs:`.
export const workflowJobs = (text) => {
  const block = yamlBlock(text, "jobs");
  if (!block) return [];
  const base = Math.min(...block.lines.map(indentOf));
  const groups = block.lines.reduce((acc, line) => {
    const id =
      indentOf(line) === base ? /^\s*([\w-]+)\s*:/u.exec(line)?.[1] : null;
    return id
      ? [...acc, { id, lines: [] }]
      : [
          ...acc.slice(0, -1),
          { ...acc.at(-1), lines: [...acc.at(-1).lines, line] },
        ];
  }, []);
  return groups.map(({ id, lines }) => {
    const inner = lines.length === 0 ? 0 : Math.min(...lines.map(indentOf));
    const field = (name) =>
      lines.findIndex(
        (line) =>
          indentOf(line) === inner &&
          new RegExp(`^\\s*${name}\\s*:`, "u").test(line),
      );
    const nameAt = field("name");
    const needsAt = field("needs");
    const inline =
      needsAt < 0 ? "" : lines[needsAt].replace(/^\s*needs\s*:/u, "").trim();
    // The value after `needs:`, then the lines indented below it: a flow list may wrap onto the
    // next line (`needs:\n  [a, b]`), a block list has one `- item` per line.
    const after = needsAt < 0 ? [] : lines.slice(needsAt + 1);
    const stop = after.findIndex((line) => indentOf(line) <= inner);
    const raw = [inline, ...(stop < 0 ? after : after.slice(0, stop))].join(
      "\n",
    );
    const flow = /\[([^\]]*)\]/u.exec(raw)?.[1];
    return {
      id,
      name:
        nameAt < 0 ? null : unquote(lines[nameAt].replace(/^\s*name\s*:/u, "")),
      needs:
        flow !== undefined
          ? flow.split(",").map(unquote).filter(Boolean)
          : inline !== ""
            ? [unquote(inline)]
            : raw
                .split("\n")
                .filter((line) => /^\s*-\s*\S/u.test(line))
                .map((line) => unquote(line.replace(/^\s*-\s*/u, ""))),
    };
  });
};

// The list under every `<key>:` line of a paths-filter (`web:` followed by `- "glob"` lines).
export const pathFilterLists = (text, key) => {
  const lines = stripHashComments(text).split("\n");
  return lines.flatMap((line, i) => {
    if (!new RegExp(`^\\s*${key}\\s*:\\s*$`, "u").test(line)) return [];
    const after = lines.slice(i + 1);
    const end = after.findIndex(
      (next) => next.trim() !== "" && indentOf(next) <= indentOf(line),
    );
    const block = end < 0 ? after : after.slice(0, end);
    return [
      block
        .map((next) => /^\s*-\s*(.+?)\s*$/u.exec(next)?.[1])
        .filter(Boolean)
        .map(unquote),
    ];
  });
};

// Every `run:` step body of a workflow (the one-line form and the `|` block).
export const runBodies = (text) => {
  const lines = stripHashComments(text).split("\n");
  return lines.flatMap((line, i) => {
    const m = /^(\s*)(-\s+)?run\s*:\s*(.*)$/u.exec(line);
    if (!m) return [];
    if (!/^[|>][+-]?$/u.test(m[3])) return [m[3]];
    // The block ends at the next line that is no deeper than the `run` key itself, which sits after
    // the `- ` of a list item.
    const keyIndent = m[1].length + (m[2]?.length ?? 0);
    const after = lines.slice(i + 1);
    const end = after.findIndex(
      (next) => next.trim() !== "" && indentOf(next) <= keyIndent,
    );
    return [(end < 0 ? after : after.slice(0, end)).join("\n")];
  });
};

const balanced = (value) => {
  const bare = value.replace(/"(?:\\.|[^"\\])*"|'[^']*'/gu, '""');
  const count = (open, close) =>
    bare.split(open).length - bare.split(close).length;
  return count("[", "]") === 0 && count("{", "}") === 0;
};

// A TOML file as `table name -> key -> raw value`. An inline table (`vars = { A = "x" }`) and a
// dotted key (`vars.A = "x"`) also become the table `<parent>.vars`.
// shortcut: a value is kept as raw text; a multi-line string is not read.
export const tomlTables = (text) => {
  const tables = new Map([["", new Map()]]);
  const put = (table, key, value) => {
    if (!tables.has(table)) tables.set(table, new Map());
    tables.get(table).set(key, value);
  };
  const state = { table: "", key: null, value: "" };
  const store = (key, raw) => {
    const value = raw.trim();
    const dot = key.lastIndexOf(".");
    if (dot > 0 && !/^["']/u.test(key)) {
      put(
        `${state.table}.${key.slice(0, dot)}`.replace(/^\./u, ""),
        key.slice(dot + 1),
        value,
      );
      return;
    }
    put(state.table, key, value);
    if (value.startsWith("{")) {
      Array.from(
        value.matchAll(
          /(?:^|[{,])\s*([\w-]+)\s*=\s*(\[[^\]]*\]|"[^"]*"|'[^']*'|[^,}\s]+)/gu,
        ),
        (m) => put(`${state.table}.${key}`.replace(/^\./u, ""), m[1], m[2]),
      );
    }
  };
  stripHashComments(text)
    .split("\n")
    .forEach((line) => {
      const trimmed = line.trim();
      if (state.key !== null) {
        state.value += ` ${trimmed}`;
        if (balanced(state.value)) {
          store(state.key, state.value);
          state.key = null;
        }
        return;
      }
      const header = /^\[\[?\s*([^\]]+?)\s*\]\]?$/u.exec(trimmed);
      if (header) {
        state.table = header[1].replace(/\s*\.\s*/gu, ".");
        if (!tables.has(state.table)) tables.set(state.table, new Map());
        return;
      }
      const pair = /^("[^"]*"|'[^']*'|[\w.-]+)\s*=\s*(.*)$/u.exec(trimmed);
      if (!pair) return;
      const key = pair[1].replace(/^["']|["']$/gu, "");
      if (balanced(pair[2])) store(key, pair[2]);
      else {
        state.key = key;
        state.value = pair[2];
      }
    });
  return tables;
};

// --- which files a scan reads ------------------------------------------------------------------------

// Dated and locked documents are not edited (R166), so a rule never asks them to change.
export const isHistorical = (file) =>
  EXCLUDED_PREFIXES.some((prefix) => file.startsWith(prefix));

const SCANNED_EXTENSION =
  /\.(?:md|mdx|ya?ml|sh|json|jsonc|mjs|cjs|js|ts|tsx|toml|example)$|(?:^|\/)Dockerfile[^/]*$|^\.husky\/[^/]+$/u;

// A file whose text can hold a command or a name the rules ban: not a test (it quotes bad samples), not
// a snapshot, not dated history.
export const isScanned = (file) =>
  SCANNED_EXTENSION.test(file) &&
  !/\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(file) &&
  !file.includes("__snapshots__/") &&
  !file.startsWith("docs/research/") &&
  !isHistorical(file);

// --- R51, R53, R62: the manifests --------------------------------------------------------------------

const DEPENDENCY_SECTIONS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
];

const dependencyVersion = (manifest, name, sections = DEPENDENCY_SECTIONS) =>
  sections.map((section) => manifest[section]?.[name]).find(Boolean);

// The workspace directories: the `packages:` globs of `pnpm-workspace.yaml` against the tracked
// `package.json` files. Only a trailing `/*` glob and a plain directory are read.
export const workspaceDirs = (workspaceYaml, trackedFiles) => {
  const globs = (yamlBlock(workspaceYaml, "packages")?.lines ?? [])
    .map((line) => /^\s*-\s*["']?([^"'\s]+)["']?\s*$/u.exec(line)?.[1])
    .filter(Boolean);
  const dirs = trackedFiles
    .filter((file) => /^[^/].*\/package\.json$/u.test(file))
    .map((file) => file.replace(/\/package\.json$/u, ""));
  return dirs.filter((dir) =>
    globs.some((glob) =>
      glob.endsWith("/*")
        ? path.posix.dirname(dir) === glob.slice(0, -2)
        : dir === glob,
    ),
  );
};

// R51: `typescript` is a dependency of every workspace.
export const typescriptBreaks = (workspaces) =>
  workspaces
    .filter(({ manifest }) => !dependencyVersion(manifest, "typescript"))
    .map(({ dir }) => `${dir}: \`typescript\` is not installed`);

// R62: a package is pinned to an exact version in every manifest that names it.
const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[\w.]+)?$/u;
export const exactPinBreaks = (manifests, name) =>
  manifests.flatMap(({ file, manifest }) =>
    [...DEPENDENCY_SECTIONS, "peerDependencies"].flatMap((section) => {
      const version = manifest[section]?.[name];
      return version !== undefined && !EXACT_VERSION.test(version)
        ? [
            `${file}: ${name} is "${version}" in ${section}, not an exact version`,
          ]
        : [];
    }),
  );

// R53: every place Playwright's version is pinned: the packages and the image tags. Each site is
// `{ site, version }`.
const PLAYWRIGHT_PACKAGES = [
  "playwright",
  "playwright-core",
  "@playwright/test",
];
export const playwrightSites = ({ manifests, texts }) => [
  ...manifests.flatMap(({ file, manifest }) =>
    PLAYWRIGHT_PACKAGES.flatMap((name) => {
      const version = dependencyVersion(manifest, name);
      return version === undefined
        ? []
        : [{ site: `${file} ${name}`, version }];
    }),
  ),
  ...texts.flatMap(({ file, text }) =>
    Array.from(
      stripHashComments(text).matchAll(
        /mcr\.microsoft\.com\/playwright:v(\d+\.\d+\.\d+)/gu,
      ),
      (m) => ({ site: `${file} image tag`, version: m[1] }),
    ),
  ),
];

export const playwrightBreaks = (sites) => {
  const versions = [...new Set(sites.map(({ version }) => version))];
  return versions.length <= 1
    ? []
    : [
        `Playwright is pinned to ${versions.join(" and ")}: ${sites.map(({ site, version }) => `${site} ${version}`).join("; ")}`,
      ];
};

// --- R54, R192, R193, R194, R195: the workflows ------------------------------------------------------

export const REQUIRED_CHECKS = ["Quality Checks + Build", "VR — Gate", "E2E"];

// R54: a workflow that owns a required check has no `paths` filter on its triggers.
export const triggerPathBreaks = (workflows) =>
  workflows.flatMap(({ file, text }) => {
    const owns = workflowJobs(text).some((job) =>
      REQUIRED_CHECKS.includes(job.name),
    );
    const filters = owns ? (workflowTriggers(text)?.pathFilters ?? []) : [];
    return filters.map(
      (line) =>
        `${file}: a required check sits behind \`${line.trim()}\` on \`on:\`; filter in a job instead`,
    );
  });

// R192: the E2E workflow runs on pull requests only and pins the staging dataset.
export const e2eWorkflowBreaks = (text) => {
  const events = workflowTriggers(text)?.events ?? [];
  const dataset = Array.from(
    stripHashComments(text).matchAll(/NEXT_PUBLIC_SANITY_DATASET\s*:\s*(.*)/gu),
    (m) => unquote(m[1]),
  );
  return [
    ...(events.length === 1 && events[0] === "pull_request"
      ? []
      : [
          `e2e.yml triggers on ${events.join(", ") || "nothing"}, not on pull_request only`,
        ]),
    ...(dataset.length > 0 && dataset.every((value) => value === "staging")
      ? []
      : [
          `e2e.yml: NEXT_PUBLIC_SANITY_DATASET is ${dataset.join(", ") || "not set"}, not staging`,
        ]),
  ];
};

// R193: the path filter of e2e.yml equals the `web` filter of ci.yml, each workflow's own file aside.
export const webFilterBreaks = ({ ci, e2e }) => {
  const read = (name, text, own) => {
    const lists = pathFilterLists(text, "web");
    return lists.length === 1
      ? { list: lists[0].filter((glob) => glob !== own), error: [] }
      : {
          list: [],
          error: [`${name} has ${lists.length} \`web\` filters, not 1`],
        };
  };
  const a = read("ci.yml", ci, ".github/workflows/ci.yml");
  const b = read("e2e.yml", e2e, ".github/workflows/e2e.yml");
  return [
    ...a.error,
    ...b.error,
    ...a.list
      .filter((glob) => !b.list.includes(glob))
      .map((glob) => `${glob} is in the ci.yml web filter, not in e2e.yml`),
    ...b.list
      .filter((glob) => !a.list.includes(glob))
      .map((glob) => `${glob} is in the e2e.yml filter, not in ci.yml`),
  ];
};

// R194: the three required job names exist, and the VR gate needs `storybook-build`.
export const requiredJobBreaks = (workflows) => {
  const jobs = workflows.flatMap(({ text }) => workflowJobs(text));
  const gate = jobs.find((job) => job.name === "VR — Gate");
  return [
    ...REQUIRED_CHECKS.filter(
      (name) => !jobs.some((job) => job.name === name),
    ).map((name) => `no job is named "${name}"`),
    ...(gate && !gate.needs.includes("storybook-build")
      ? ["the VR gate job does not need `storybook-build`"]
      : []),
  ];
};

// R195: VR is triggered by paths, never by a label. The shapes of a label gate: a `labeled` or
// `unlabeled` trigger type, the event's `label` or `labels`, and a `contains(...labels...)` test. A
// step that is merely named after labels is not one.
const LABEL_GATE =
  /\b(?:un)?labeled\b|github\.event\.label\b|pull_request\.labels\b|contains\([^)]*\blabels\b/iu;
export const labelGateBreaks = (text) =>
  stripHashComments(text)
    .split("\n")
    .filter((line) => LABEL_GATE.test(line))
    .map((line) => `ci.yml gates on a label: \`${line.trim()}\``);

// R70 (the workflow half): the baseline bot never writes a skip marker into its commit.
export const skipCiMarkerBreaks = (file, text) =>
  stripHashComments(text)
    .split("\n")
    .filter((line) =>
      /\[(?:skip ci|ci skip|no ci|skip actions|actions skip)\]/iu.test(line),
    )
    .map((line) => `${file}: \`${line.trim()}\``);

// --- R63, R199, R200: wrangler.toml ------------------------------------------------------------------

// A name is a secret when it looks like one, or when the file's own comments call it one
// (`# PSD_API_KEY, PSD_API_CLUB are secrets`).
const SECRET_NAME = /(?:SECRET|TOKEN|PASSWORD|API_KEY|WEBHOOK_URL|_AUTH)$/u;
export const secretNames = (tomlText) =>
  new Set(
    tomlText.split("\n").flatMap((line) => {
      const m =
        /^\s*#\s*([A-Z][A-Z0-9_, ]*?)\s+(?:is|are)\s+(?:a\s+)?secrets?\b/u.exec(
          line,
        );
      return m
        ? m[1]
            .split(/[,\s]+/u)
            .filter((name) => /^[A-Z][A-Z0-9_]+$/u.test(name))
        : [];
    }),
  );

export const secretVarBreaks = (file, tomlText) => {
  const named = secretNames(tomlText);
  return Array.from(tomlTables(tomlText))
    .filter(([table]) => table === "vars" || table.endsWith(".vars"))
    .flatMap(([table, keys]) =>
      Array.from(keys.keys())
        .filter((key) => SECRET_NAME.test(key) || named.has(key))
        .map((key) => `${file}: secret ${key} is a [${table}] entry`),
    );
};

// R199: the staging worker has no scheduled job.
export const stagingCronBreaks = (file, tomlText) => {
  const crons = tomlTables(tomlText).get("env.staging.triggers")?.get("crons");
  return crons?.replace(/\s/gu, "") === "[]"
    ? []
    : [
        `${file}: [env.staging.triggers] crons is ${crons ?? "not set"}, not []`,
      ];
};

// R200: `SYNC_MANUAL_RUN` is never a wrangler setting, and the trigger script passes it as a flag.
export const manualRunBreaks = (file, tomlText) =>
  Array.from(tomlTables(tomlText))
    .filter(([, keys]) => keys.has("SYNC_MANUAL_RUN"))
    .map(([table]) => `${file}: SYNC_MANUAL_RUN is set in [${table}]`);

export const manualRunScriptBreaks = (scriptText) =>
  /--var\s+SYNC_MANUAL_RUN:1\b/u.test(stripHashComments(scriptText))
    ? []
    : ["scripts/trigger-psd-sync.sh does not pass --var SYNC_MANUAL_RUN:1"];

// --- R149, R165, R168, R170, R171, R186, R190, R203: single-file checks -------------------------------

// R149: the design-sync config resolves these two against `.design-sync` itself.
export const designSyncBreaks = (config) =>
  ["tsconfig", "cssEntry"]
    .filter(
      (key) => typeof config[key] !== "string" || config[key].includes("/"),
    )
    .map(
      (key) =>
        `.design-sync/config.json: ${key} is ${JSON.stringify(config[key])}, not a bare file name`,
    );

// R165: a new PRD is a GitHub issue.
export const prdBreaks = (trackedFiles) =>
  trackedFiles
    .filter(
      (file) =>
        file.startsWith("docs/prd/") &&
        file !== "docs/prd/README.md" &&
        !file.startsWith("docs/prd/archive/"),
    )
    .map((file) => `${file}: docs/prd/ holds only its README and archive/`);

// R168: the commit-scope list of the root README equals `scope-enum`.
export const scopeListBreaks = (readme, scopes) => {
  const line = readme.split("\n").find((l) => l.includes("**Commit scopes:**"));
  if (!line) return ["README.md has no **Commit scopes:** line"];
  const listed = Array.from(
    line.split("(enforced")[0].matchAll(/`([^`]+)`/gu),
    (m) => m[1],
  );
  return [
    ...scopes
      .filter((scope) => !listed.includes(scope))
      .map((scope) => `README.md lacks the scope ${scope}`),
    ...listed
      .filter((scope) => !scopes.includes(scope))
      .map(
        (scope) =>
          `README.md lists ${scope}, which commitlint.config.js does not`,
      ),
  ];
};

export const withoutJsComments = (code) =>
  code.replace(
    /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?\*\//gu,
    (token) => (token.startsWith("/") ? "" : token),
  );

const bracketBlock = (text, pattern) => {
  const match = pattern.exec(text);
  if (!match) return "";
  const from = match.index + match[0].length - 1;
  const rest = Array.from(text.slice(from));
  const depths = rest.reduce(
    (acc, ch) => [...acc, acc.at(-1) + (ch === "[" ? 1 : ch === "]" ? -1 : 0)],
    [0],
  );
  const end = depths.findIndex((depth, i) => i > 0 && depth === 0);
  return end < 0 ? text.slice(from) : text.slice(from, from + end);
};

// R170: while SVG is allowed, the optimizer serves it as an attachment, and no image host is a wildcard.
export const svgBreaks = (nextConfig) => {
  const code = withoutJsComments(nextConfig);
  if (!/dangerouslyAllowSVG\s*:\s*true\b/u.test(code)) return [];
  const hosts = [
    ...Array.from(
      bracketBlock(code, /remotePatterns\s*:\s*\[/u).matchAll(
        /hostname\s*:\s*["'`]([^"'`]*)["'`]/gu,
      ),
      (m) => m[1],
    ),
    ...Array.from(
      bracketBlock(code, /\bdomains\s*:\s*\[/u).matchAll(
        /["'`]([^"'`]*)["'`]/gu,
      ),
      (m) => m[1],
    ),
  ];
  return [
    ...(/contentDispositionType\s*:\s*["'`]attachment["'`]/u.test(code)
      ? []
      : [
          "dangerouslyAllowSVG is on and contentDispositionType is not attachment",
        ]),
    ...hosts
      .filter((host) => host.includes("*"))
      .map(
        (host) =>
          `dangerouslyAllowSVG is on and the image host "${host}" is a wildcard`,
      ),
    ...(hosts.length === 0 ? ["no remotePatterns host was read"] : []),
  ];
};

// R171: the BFF secret is a server-only variable.
const PUBLIC_SECRET = /NEXT_PUBLIC_[A-Z0-9_]*(?:BFF|SECRET)[A-Z0-9_]*/gu;
export const publicSecretBreaks = (file, text) =>
  Array.from(
    text.matchAll(PUBLIC_SECRET),
    (m) => `${file}: ${m[0]} is a public variable`,
  );

// R186: Vercel rebuilds with `--force`, so a stale remote cache never ships.
export const vercelForceBreaks = (vercel) =>
  typeof vercel.buildCommand === "string" &&
  vercel.buildCommand.split(/\s+/u).includes("--force")
    ? []
    : ["apps/web/vercel.json: buildCommand has no --force"];

// R190: the VR image runs as amd64 with a 4 GB Node heap.
// shortcut: reads the two lines, not that they sit under the `vr` service; upgrade with a second service.
export const dockerComposeBreaks = (compose) => {
  const text = stripHashComments(compose);
  return [
    ...(/^\s*platform\s*:\s*["']?linux\/amd64["']?\s*$/mu.test(text)
      ? []
      : ["docker-compose.vr.yml has no `platform: linux/amd64`"]),
    ...(/^\s*(?:-\s*["']?NODE_OPTIONS=|NODE_OPTIONS\s*:\s*["']?)--max-old-space-size=4096["']?\s*$/mu.test(
      text,
    )
      ? []
      : [
          "docker-compose.vr.yml has no NODE_OPTIONS=--max-old-space-size=4096",
        ]),
  ];
};

// R203: pnpm 10 writes lockfile version 9.0; Homebrew's pnpm 8 rewrites it to 6.
export const lockfileBreaks = (lockfile) =>
  lockfile.split("\n")[0] === "lockfileVersion: '9.0'"
    ? []
    : [
        `pnpm-lock.yaml starts with "${lockfile.split("\n")[0]}", not lockfileVersion: '9.0'`,
      ];

// --- R181, R191: docs and the gate -------------------------------------------------------------------

// R181: the composite gate script stays deleted. These files name it on purpose, so they are an allow
// list: the repo CLAUDE.md says it was deleted, the ledger names the rule, and this file holds the
// name it searches for. A test proves each entry is needed.
const COMPOSITE = "check-all";

export const CHECK_ALL_MENTIONS = [
  ".claude/CLAUDE.md",
  "docs/agents/prose-rules-ledger.md",
  "scripts/repo-rules.mjs",
];

export const compositeGateBreaks = ({ manifests, turbo, texts }) => [
  ...manifests
    .filter(({ manifest }) => manifest.scripts && COMPOSITE in manifest.scripts)
    .map(({ file }) => `${file}: a \`${COMPOSITE}\` script`),
  ...(turbo.tasks && COMPOSITE in turbo.tasks
    ? [`turbo.json: a \`${COMPOSITE}\` task`]
    : []),
  ...texts
    .filter(
      ({ file, text }) =>
        !CHECK_ALL_MENTIONS.includes(file) &&
        new RegExp(`\\b${COMPOSITE}\\b`, "u").test(text),
    )
    .map(({ file }) => `${file}: names \`${COMPOSITE}\``),
];

// The gate as the repo CLAUDE.md writes it: exactly four task names.
export const gateTaskBreaks = (claudeMd) => {
  const command = /turbo run ([a-z-]+(?: [a-z-]+)*) --filter/u.exec(
    claudeMd,
  )?.[1];
  const tasks = (command ?? "").split(" ");
  return ["lint", "type-check", "test", "build"].join() === tasks.join()
    ? []
    : [
        `.claude/CLAUDE.md writes the gate as "${command ?? "(none)"}", not lint type-check test build`,
      ];
};

// R191: a doc names the files that own the Playwright version, never the number. Red: the pinned
// version on a line that names Playwright, or any version written straight after a Playwright token
// (`playwright 1.2.3`, `@playwright/test@1.2.3`, an image tag `playwright:v1.2.3`). Another package's
// version on a Playwright line is not a restatement.
export const playwrightVersionInDocsBreaks = (file, text, pinned) => {
  const attached =
    /playwright(?:\/test)?(?:\s+version)?\s*(?:@|:|=|~|\^|\bis\b)?\s*v?\d+\.\d+\.\d+/iu;
  const pin = new RegExp(`(?<![\\d.])${escapeRegExp(pinned)}(?![\\d.])`, "u");
  return text
    .split("\n")
    .filter(
      (line) =>
        /playwright/iu.test(line) && (attached.test(line) || pin.test(line)),
    )
    .map(
      (line) =>
        `${file}: restates a Playwright version: \`${line.trim().slice(0, 80)}\``,
    );
};

// --- R161, R167, R172, R207: commands in docs, scripts and workflows --------------------------------

const FENCE = /^[ \t]*((`|~)\2{2,})[^\n]*\n([\s\S]*?)^[ \t]*\1\2*[ \t]*$/gmu;
const isMarkdown = (file) => /\.mdx?$/u.test(file);
const joinContinuations = (text) => text.replace(/\\\r?\n[ \t]*/gu, " ");

// The code of a markdown file: the fenced blocks and the inline spans.
export const markdownCode = (markdown) => {
  const prose = markdown.replace(FENCE, "");
  return [
    ...Array.from(markdown.matchAll(FENCE), (m) => stripHashComments(m[3])),
    ...Array.from(prose.matchAll(/(?<!`)`([^`\n]+)`(?!`)/gu), (m) => m[1]),
  ];
};

const VALUE_FLAGS = new Set([
  "--dir",
  "-C",
  "--workspace-dir",
  "--reporter",
  "--loglevel",
  "--config",
]);
const FILTER_FLAGS = new Set(["--filter", "-F", "--filter-prod"]);

const parsePnpm = (tokens) =>
  tokens.reduce(
    (acc, token) => {
      if (acc.done) return acc;
      if (acc.expects) {
        return {
          ...acc,
          expects: null,
          filter: acc.expects === "filter" ? token : acc.filter,
        };
      }
      if (token === "--") return { ...acc, done: true };
      if (/^(?:--filter|-F|--filter-prod)=/u.test(token)) {
        return { ...acc, filter: token.slice(token.indexOf("=") + 1) };
      }
      if (FILTER_FLAGS.has(token)) return { ...acc, expects: "filter" };
      if (VALUE_FLAGS.has(token)) return { ...acc, expects: "value" };
      if (token.startsWith("-")) return acc;
      return acc.positional.length < 2
        ? { ...acc, positional: [...acc.positional, token] }
        : acc;
    },
    { filter: null, positional: [], expects: null, done: false },
  );

// Every `pnpm ...` command of a text: the `--filter` value and the first two positional words.
// shortcut: a quoted `--filter "x y"` value is read as its first word; no repo doc writes one.
const WORD = `"[^"\\n]*"|'[^'\\n]*'|[^\\s\`|;&()'"<>]+`;
const PNPM_COMMAND = new RegExp(
  `(?<![\\w@/.:-])pnpm((?:[ \\t]+(?:${WORD}))*)`,
  "gu",
);
export const pnpmMatches = (text) =>
  Array.from(joinContinuations(text).matchAll(PNPM_COMMAND), (m) => ({
    index: m.index,
    // A quoted word loses its quotes; a sentence's closing punctuation is not part of the last word
    // ("... deploy.").
    cmd: parsePnpm(
      Array.from(m[1].matchAll(/"[^"\n]*"|'[^'\n]*'|\S+/gu), (word) =>
        unquote(word[0]).replace(/[.,:;!?]+$/u, ""),
      ).filter(Boolean),
    ),
  }));
export const pnpmCommands = (text) => pnpmMatches(text).map(({ cmd }) => cmd);

// R161: never `pnpm --filter <pkg> deploy` (pnpm's built-in); always `run deploy`. In a markdown
// paragraph the one allowed mention is a sentence that bans the form itself: the word "bare" right
// before the command ("never bare `pnpm --filter <pkg> deploy`"). A sentence that only says "not" or
// "never" somewhere does not excuse a command.
const isBareDeploy = (cmd) =>
  cmd.filter !== null && cmd.positional[0] === "deploy";
const BANS_THE_FORM = /\bbare\W*$/iu;

export const bareDeployBreaks = (file, text) => {
  const bare = (chunk) =>
    pnpmMatches(chunk).some(({ cmd }) => isBareDeploy(cmd));
  const unbanned = (paragraph) => {
    const joined = joinContinuations(paragraph);
    return pnpmMatches(joined).some(
      ({ cmd, index }) =>
        isBareDeploy(cmd) && !BANS_THE_FORM.test(joined.slice(0, index)),
    );
  };
  const hits = isMarkdown(file)
    ? [
        ...Array.from(text.matchAll(FENCE), (m) =>
          stripHashComments(m[3]),
        ).filter(bare),
        ...text
          .replace(FENCE, "")
          .split(/\n\s*\n/u)
          .filter(unbanned),
      ]
    : [/\.(?:ya?ml|sh)$/u.test(file) ? stripHashComments(text) : text].filter(
        bare,
      );
  return hits.map(
    () =>
      `${file}: a pnpm --filter command runs the built-in deploy; write \`run deploy\``,
  );
};

// R172: a Sanity migration run always carries `--dataset`. A mention with no argument (the command
// name in a sentence) is not a command.
export const migrationDatasetBreaks = (file, text) =>
  Array.from(
    joinContinuations(
      text.replace(/^[ \t]*(?:\*|\/\/|#|>)[ \t]?/gmu, ""),
    ).matchAll(/\bsanity(?:@[\w.-]+)?\s+migration\s+run\b([^\n`;&|]*)/gu),
    (m) => m[1],
  )
    .filter(
      (tail) =>
        tail.trim() !== "" && !/(?:^|\s)--dataset(?:=|\s|$)/u.test(tail),
    )
    .map(
      (tail) => `${file}: a migration run has no --dataset:${tail.trimEnd()}`,
    );

// R207: wrangler runs through `corepack pnpm`, never `npx` (it resolves whatever is cached or latest).
const NPX_WRANGLER =
  /(?<![\w-])(?:npx|bunx|pnpm\s+dlx|npm\s+exec)\b(?:\s+-{1,2}[\w-]+(?:=\S+)?)*\s+wrangler(?:@[\w.-]+)?(?![\w./-])/gu;
export const npxWranglerBreaks = (file, text) =>
  Array.from(
    joinContinuations(text).matchAll(NPX_WRANGLER),
    (m) => `${file}: \`${m[0]}\``,
  );

// R167: a README or SECURITY file names only paths and package scripts that exist.
const PNPM_BUILTINS = new Set([
  "add",
  "approve-builds",
  "audit",
  "bin",
  "config",
  "create",
  "dedupe",
  "deploy",
  "dlx",
  "doctor",
  "env",
  "exec",
  "fetch",
  "import",
  "init",
  "install",
  "i",
  "licenses",
  "link",
  "list",
  "ls",
  "outdated",
  "pack",
  "patch",
  "prune",
  "publish",
  "rebuild",
  "remove",
  "rm",
  "root",
  "setup",
  "store",
  "unlink",
  "update",
  "up",
  "why",
  "workspaces",
]);

export const readmeScriptBreaks = ({ file, text, workspaces, home, root }) =>
  markdownCode(text)
    .flatMap(pnpmCommands)
    .flatMap((cmd) => {
      const [first, second] = cmd.positional;
      if (
        !first ||
        (PNPM_BUILTINS.has(first) && !["run", "run-script"].includes(first))
      )
        return [];
      const script = ["run", "run-script"].includes(first) ? second : first;
      if (!script) return [];
      const filter = cmd.filter
        ?.replace(/^\.\.\./u, "")
        .replace(/\.\.\.$/u, "");
      if (
        filter &&
        /[*{}[\]./]/u.test(filter.replace(/^@[\w-]+\/[\w-]+$/u, ""))
      )
        return [];
      const target = filter ? workspaces.get(filter) : home;
      if (!target) return [`${file}: --filter ${filter} names no workspace`];
      // Only the selected package runs a script: a root script does not answer a filtered command. An
      // explicit `run` needs a script; the shorthand may also be a binary of a dependency (`pnpm turbo`).
      const explicit = ["run", "run-script"].includes(first);
      const exists =
        target.scripts.has(script) ||
        (!explicit &&
          [target, root].some((pkg) => pkg.dependencies.has(script)));
      return exists
        ? []
        : [
            `${file}: \`pnpm ${filter ? `--filter ${filter} ` : ""}${script}\` is no script of ${filter ?? "its workspace"}`,
          ];
    });

// The paths half: the checker the CLAUDE.md and docs files already use.
export const readmePathBreaks = (file, text, trackedPaths) =>
  findMissing(file, text, trackedPaths).map(
    (candidate) => `${file}: \`${candidate}\` does not exist`,
  );
