// Module borders, held by dependency-cruiser (#3966). One config for the whole repo: every workspace's
// `lint` script runs `depcruise <its own folder> --config ../../.dependency-cruiser.cjs --ts-config
// tsconfig.json --ignore-known ../../.dependency-cruiser-known-violations.json`, with `baseDir` at the repo
// root so a module is named the same from every workspace (`apps/web/src/lib/x.ts`). How to read a red
// check, and what each list is: `docs/agents/module-borders.md`.
const fs = require("node:fs");
const path = require("node:path");

const root = __dirname;
const readJson = (file) =>
  JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The workspace being linted, as a repo-relative folder (`apps/web`). Its own files are followed; every
// other workspace is only an edge.
const workspace = path.relative(root, process.cwd()).split(path.sep).join("/");

// A package's public files: what its `exports` map names (a string, a condition map, or a nested one).
const exportedFiles = (dir) => {
  const { exports: map } = readJson(`${dir}/package.json`);
  const leaves = (value) =>
    typeof value === "string" ? [value] : Object.values(value).flatMap(leaves);
  return leaves(map ?? {}).map(
    (file) => `^${escape(path.posix.join(dir, file))}$`,
  );
};

const packageDirs = fs
  .readdirSync(path.join(root, "packages"))
  .map((name) => `packages/${name}`)
  .filter((dir) => fs.existsSync(path.join(root, dir, "package.json")));

const workspaces = [
  ...packageDirs,
  ...["web", "api", "studio", "studio-staging"].map((name) => `apps/${name}`),
  "scripts/sanity-ops",
];

// What a test file and test-only code are: one list, `scripts/test-code.json`, also read by
// `scripts/check-modules.mjs`, so the two cannot disagree on what counts as a test (#3967).
const TEST_CODE = readJson("scripts/test-code.json");
const TEST_DIRS = `(${TEST_CODE.testDirs.join("|")})/`;

// Test code and stories: the only places test-only code may be imported from.
const TESTS_AND_STORIES = [
  TEST_CODE.testFile,
  String.raw`\.stories\.[cm]?[jt]sx?$`,
  `(^|/)${TEST_DIRS}`,
  String.raw`^apps/web/\.storybook/`,
  String.raw`^apps/web/tests?/`,
  String.raw`(^|/)vitest[^/]*\.config\.[cm]?[jt]s$`,
];
// Test-only code: helpers, fixtures, mocks, `tests/` folders and the lint-rule harness.
const TEST_ONLY = [
  `(^|/)${TEST_DIRS}`,
  String.raw`^apps/api/src/lint/`,
  String.raw`^packages/api-contract/src/lint/`,
  TEST_CODE.fixtureFile,
  String.raw`^apps/web/tests?/`,
];

// Module trees (#3958, #3961, #3967): every immediate child folder of a tree is a module. The root files of a
// module are public; every sub-folder is private, its `index.ts` included. Tests live in `<module>/tests/`
// and import root files only. The location of a test and the sibling rule are in `scripts/check-modules.mjs`; the trees are listed in `scripts/module-trees.json`
// (depcruise judges imports, not where a file sits). `$1` is the module of the importer.
const MODULE_TREES = readJson("scripts/module-trees.json");
const moduleRules = ({ id, dir }) => {
  const tree = escape(dir);
  const inModule = `^${tree}/([^/]+)/`;
  const outsideModules = `^${tree}/[^/]+/`;
  const privateFiles = `^${tree}/[^/]+/[^/]+/`;
  // Test code. A test sits in a module (`$1`) or outside every module of the tree.
  const insideTests = [
    `${inModule}.*${TEST_CODE.testFile}`,
    `${inModule}${TEST_DIRS}`,
    `${inModule}.*/${TEST_DIRS}`,
  ];
  const looseTests = [
    TEST_CODE.testFile,
    `(^|/)${TEST_DIRS}`,
    "^apps/web/tests?/",
  ];
  // The same rule is written for an importer inside a module (the module is `$1`) and for one outside
  // every module of the tree (a file in the tree root, or elsewhere): they share one name.
  const rule = (name, comment, inside, outside, to) => [
    { name, comment, severity: "error", from: inside, to: to.inside },
    { name, comment, severity: "error", from: outside, to: to.outside },
  ];
  return [
    ...rule(
      `${id}-deep-import`,
      `${dir}/<module>/<sub-folder>/ is private: code outside the module reaches a module through its root files only, type-only imports included. A type that outsiders need goes in a root file.`,
      { path: inModule, pathNot: insideTests },
      { pathNot: [outsideModules, ...looseTests] },
      {
        inside: { path: privateFiles, pathNot: `^${tree}/$1/` },
        outside: { path: privateFiles },
      },
    ),
    ...rule(
      `${id}-test-through-entry`,
      `A test imports root files only, also of its own module: nothing from a sub-folder, nothing from another module's tests/. ${dir}/<module>/tests/ is where tests live.`,
      { path: insideTests },
      { path: looseTests, pathNot: outsideModules },
      {
        // The `tests/` of the importer's module, and the `tests/` of the tree root (where `$1` is `tests`).
        inside: {
          path: privateFiles,
          pathNot: [`^${tree}/$1/tests/`, `^${tree}/tests/`],
        },
        outside: { path: privateFiles },
      },
    ),
    {
      name: `${id}-tests-folder-private`,
      comment: `${dir}/<module>/tests/ is private to tests: a story or a source file never imports it. A fixture that a story also uses lives outside tests/.`,
      severity: "error",
      from: { path: inModule, pathNot: insideTests },
      to: { path: `^${tree}/$1/tests/` },
    },
  ];
};

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    // (1) A package is imported only through its `exports`.
    ...packageDirs.map((dir) => ({
      name: `package-through-exports-${path.posix.basename(dir)}`,
      comment: `${dir} is imported only through the files its package.json \`exports\` names.`,
      severity: "error",
      from: { pathNot: `^${escape(dir)}/` },
      to: { path: `^${escape(dir)}/`, pathNot: exportedFiles(dir) },
    })),
    {
      name: "package-unexported-subpath",
      comment:
        "A `@kcvv/<package>/<subpath>` import that the package does not export (it cannot resolve).",
      severity: "error",
      from: {},
      to: { couldNotResolve: true, path: "^@kcvv/" },
    },
    // (2) No app imports another app.
    {
      name: "app-not-to-app",
      comment:
        "An app never imports another app's files. Shared code lives in a package.",
      severity: "error",
      from: { path: "^apps/([^/]+)/" },
      to: { path: "^apps/", pathNot: "^apps/$1/" },
    },
    {
      name: "package-not-to-app",
      comment:
        "A package never imports an app (R37: the Studio package does not import a studio app's internals).",
      severity: "error",
      from: { path: "^packages/" },
      to: { path: "^apps/" },
    },
    // (3) In apps/web, lib never imports components or app.
    {
      name: "web-lib-not-to-components-or-app",
      comment:
        "`apps/web/src/lib` is below `components` and `app`: it never imports them.",
      severity: "error",
      from: { path: "^apps/web/src/lib/" },
      to: { path: "^apps/web/src/(components|app)/" },
    },
    // (4) No cycles, type-only imports included (tsPreCompilationDeps).
    {
      name: "no-circular",
      comment: "A cycle of imports, type-only imports included.",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    // (5) Test-only code is imported by tests and stories only.
    {
      name: "test-only-code-from-tests-and-stories",
      comment:
        "test-helpers, the lint-rule harness, *.fixture(s).ts, *.mock(s).ts and `__fixtures__/` are imported by tests, stories and other test-only code only.",
      severity: "error",
      from: { pathNot: [...TESTS_AND_STORIES, ...TEST_ONLY] },
      to: { path: TEST_ONLY },
    },
    // (6) Modules: root files public, sub-folders private, tests through root files (#3967).
    ...MODULE_TREES.flatMap(moduleRules),
    // Rows of the prose-rules ledger (docs/agents/prose-rules-ledger.md).
    {
      name: "studio-migrations-not-in-root-barrel",
      comment:
        "R36: migrations import `sanity/migrate` (Node/CLI only) and crash the deployed Studio, so the root barrel never reaches them.",
      severity: "error",
      from: { path: "^packages/sanity-studio/src/index\\.ts$" },
      to: { path: "^packages/sanity-studio/src/migrations/", reachable: true },
    },
    {
      name: "api-job-alert-not-to-incident-or-gate",
      comment:
        "R142: psd/job-alert.ts never imports psd/incident.ts or psd/gate.ts.",
      severity: "error",
      from: { path: "^apps/api/src/psd/job-alert\\.ts$" },
      to: { path: "^apps/api/src/psd/(incident|gate)\\.ts$" },
    },
    {
      name: "api-gate-do-only-from-worker-entry",
      comment:
        "R114: psd/gate-do.ts imports `cloudflare:workers`, which only workerd loads. Only the worker entry and the workerd test entry import it.",
      severity: "error",
      from: {
        pathNot: [
          "^apps/api/src/index\\.ts$",
          "^apps/api/src/test-helpers/workerd-entry\\.ts$",
        ],
      },
      to: { path: "^apps/api/src/psd/gate-do\\.ts$" },
    },
  ],
  options: {
    baseDir: root,
    tsPreCompilationDeps: true,
    // Other workspaces and node_modules are an edge, not a walk: each workspace cruises its own files.
    // A run from the repo root (the baseline) follows everything.
    doNotFollow: {
      path: [
        "node_modules",
        ...(workspace === ""
          ? []
          : workspaces
              .filter((dir) => dir !== workspace)
              .map((dir) => `^${escape(dir)}/`)),
      ],
    },
    exclude: {
      path: [
        String.raw`\.d\.ts$`,
        // Created and deleted by the pre-commit hook test while lint runs.
        String.raw`(^|/)__wiring-probes__/`,
        String.raw`(^|/)(node_modules|\.next|\.turbo|\.wrangler|\.sanity|dist|coverage|storybook-static)/`,
      ],
    },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      mainFields: ["module", "main", "types", "typings"],
    },
    reporterOptions: { text: { highlightFocused: true } },
  },
};
