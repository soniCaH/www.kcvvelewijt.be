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

// Test code and stories: the only places test-only code may be imported from.
const TESTS_AND_STORIES = [
  String.raw`\.(test|spec)\.[cm]?[jt]sx?$`,
  String.raw`\.stories\.[cm]?[jt]sx?$`,
  String.raw`(^|/)__tests__/`,
  String.raw`^apps/web/\.storybook/`,
  String.raw`^apps/web/tests?/`,
  String.raw`(^|/)vitest[^/]*\.config\.[cm]?[jt]s$`,
];
// Test-only code: helpers, fixtures, mocks and the lint-rule harness.
const TEST_ONLY = [
  String.raw`(^|/)test-helpers/`,
  String.raw`^apps/api/src/lint/`,
  String.raw`[.-](fixtures|mocks)\.[cm]?[jt]sx?$`,
  String.raw`^apps/web/tests?/`,
];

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
        "test-helpers, the lint-rule harness, *.fixtures.ts and *.mocks.ts are imported by tests, stories and other test-only code only.",
      severity: "error",
      from: { pathNot: [...TESTS_AND_STORIES, ...TEST_ONLY] },
      to: { path: TEST_ONLY },
    },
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
        String.raw`(^|/)(node_modules|\.next|\.turbo|\.wrangler|\.sanity|dist|coverage|storybook-static)/`,
      ],
    },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      mainFields: ["module", "main", "types", "typings"],
    },
    // A workspace run sees only its own breaks, so the rest of the list reads as stale: say so from the root run only.
    baseline: { staleEntriesSeverity: workspace === "" ? "warn" : "ignore" },
    reporterOptions: { text: { highlightFocused: true } },
  },
};
