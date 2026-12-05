// Run with `pnpm test:doc-paths` (node:test, no dependencies).
//
// The package, config and doc rules of #3973, held by a script (the workflow rules are in
// `check-workflow-rules.test.mjs`, the pull request job in `check-pr-rules.test.mjs`). The checks are
// pure functions in `repo-rules.mjs`; each is proven on a bad and a good sample, then run over the real
// tree, and the scan has to read files, or it proves nothing. Dated and locked documents
// (`docs/research/`, archives, mockups) are never scanned: they are not edited (R166). A test file is
// not scanned either, since it quotes bad samples.
//
//   manifests   R51 typescript everywhere, R53 one Playwright version, R62 an exact preview-url-secret pin
//   config      R63 R199 R200 wrangler.toml, R149 design-sync, R170 next.config, R186 vercel.json,
//               R190 docker-compose.vr.yml, R203 the lockfile version
//   docs        R165 no PRD outside the archive, R167 READMEs, R168 the scope list, R181 the gate,
//               R191 no Playwright version in a doc
//   commands    R161 R172 R207 how pnpm, sanity and wrangler are run; R171 the public-variable rule
//
// Gaps, one line each: the TOML reader keeps a value as raw text and reads no multi-line string; R63
// recognises a secret by its name or by the file's own `# NAME is a secret` comment; R161, R172 and R207
// read commands in docs, workflows, shell, `package.json` and non-test source, not a command built from
// a variable; R167 reads a `--filter "a b"` value as its first word.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { listTracked, trackedPaths } from "./check-doc-paths.mjs";
import {
  bareDeployBreaks,
  CHECK_ALL_MENTIONS,
  compositeGateBreaks,
  designSyncBreaks,
  dockerComposeBreaks,
  exactPinBreaks,
  gateTaskBreaks,
  isScanned,
  lockfileBreaks,
  manualRunBreaks,
  manualRunScriptBreaks,
  migrationDatasetBreaks,
  npxWranglerBreaks,
  playwrightBreaks,
  playwrightSites,
  playwrightVersionInDocsBreaks,
  pnpmCommands,
  prdBreaks,
  publicSecretBreaks,
  readmePathBreaks,
  readmeScriptBreaks,
  scopeListBreaks,
  secretNames,
  secretVarBreaks,
  stagingCronBreaks,
  svgBreaks,
  tomlTables,
  typescriptBreaks,
  vercelForceBreaks,
  withoutJsComments,
  workspaceDirs,
} from "./repo-rules.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const read = (relPath) => readFileSync(path.join(repoRoot, relPath), "utf8");
const tracked = listTracked(repoRoot);
const manifests = tracked
  .filter((file) => /(^|\/)package\.json$/u.test(file))
  .map((file) => ({ file, manifest: JSON.parse(read(file)) }));
const scanned = tracked
  .filter(isScanned)
  .map((file) => ({ file, text: read(file) }));
const wranglerFiles = tracked.filter((file) =>
  /(^|\/)wrangler[^/]*\.toml$/u.test(file),
);

// --- manifests --------------------------------------------------------------------------------------

describe("R51 typescript stays installed in every workspace", () => {
  it("lists the workspace folders from the globs, and reports one with no typescript", () => {
    // `packages:` is not the first line, and a later list is not a workspace list.
    const yaml =
      '# one version\nminimumReleaseAge: 4320\n\npackages:\n  - "apps/*"\n  - "packages/*"\n  - "scripts/ops"\n\nignored:\n  - "scripts/other"\n';
    const files = [
      "package.json",
      "apps/a/package.json",
      "apps/a/src/package.json",
      "packages/b/package.json",
      "scripts/ops/package.json",
      "scripts/other/package.json",
      ".design-sync/package.json",
    ];
    assert.deepEqual(workspaceDirs(yaml, files), [
      "apps/a",
      "packages/b",
      "scripts/ops",
    ]);
    const ts = { devDependencies: { typescript: "6.0.0" } };
    assert.deepEqual(
      typescriptBreaks([
        { dir: "apps/a", manifest: ts },
        { dir: "apps/b", manifest: { dependencies: {} } },
        { dir: "apps/c", manifest: { peerDependencies: { typescript: "6" } } },
      ]),
      [
        "apps/b: `typescript` is not installed",
        "apps/c: `typescript` is not installed",
      ],
    );
  });

  it("every workspace of pnpm-workspace.yaml depends on typescript", () => {
    const dirs = workspaceDirs(read("pnpm-workspace.yaml"), tracked);
    assert.ok(dirs.length >= 8, `read ${dirs.length} workspaces`);
    const workspaces = dirs.map((dir) => ({
      dir,
      manifest: JSON.parse(read(`${dir}/package.json`)),
    }));
    assert.deepEqual(typescriptBreaks(workspaces), []);
  });
});

describe("R53 the Playwright version is the same everywhere it is pinned", () => {
  const pkg = (version) => ({
    file: "p.json",
    manifest: { devDependencies: { "@playwright/test": version } },
  });
  const image = (version) => ({
    file: ".github/workflows/e.yml",
    text: `container:\n  image: mcr.microsoft.com/playwright:v${version}-noble\n`,
  });

  it("reports a package and an image on two versions, and reads the image tag from a Dockerfile", () => {
    const sites = (p, i) =>
      playwrightSites({ manifests: [pkg(p)], texts: [image(i)] });
    assert.deepEqual(playwrightBreaks(sites("1.64.1", "1.64.1")), []);
    assert.equal(playwrightBreaks(sites("1.64.1", "1.60.0")).length, 1);
    assert.equal(
      playwrightSites({
        manifests: [],
        texts: [
          {
            file: "Dockerfile.vr",
            text: "FROM mcr.microsoft.com/playwright:v1.2.3-noble\n",
          },
        ],
      })[0].version,
      "1.2.3",
    );
    // A tag in a comment is not a pin.
    assert.deepEqual(
      playwrightSites({
        manifests: [],
        texts: [
          {
            file: "w.yml",
            text: "# mcr.microsoft.com/playwright:v1.0.0-noble\n",
          },
        ],
      }),
      [],
    );
  });

  it("the root package, apps/web, the three workflows and Dockerfile.vr all pin one version", () => {
    const texts = scanned.filter(({ file }) =>
      /\.ya?ml$|(?:^|\/)Dockerfile/u.test(file),
    );
    const sites = playwrightSites({ manifests, texts });
    assert.ok(sites.length >= 6, `read ${sites.length} pins`);
    assert.ok(sites.some(({ site }) => site.endsWith("@playwright/test")));
    assert.ok(sites.some(({ site }) => site.endsWith("playwright")));
    assert.ok(sites.some(({ site }) => site.includes("Dockerfile.vr")));
    assert.deepEqual(playwrightBreaks(sites), []);
  });
});

describe("R62 @sanity/preview-url-secret is pinned to an exact version", () => {
  const name = "@sanity/preview-url-secret";
  const m = (version) => [
    { file: "p.json", manifest: { dependencies: { [name]: version } } },
  ];

  it("reports a range, a tag and a catalog reference, and passes an exact version", () => {
    ["^4.1.5", "~4.1.5", "latest", "catalog:", ">=4"].forEach((version) =>
      assert.equal(exactPinBreaks(m(version), name).length, 1, version),
    );
    assert.deepEqual(exactPinBreaks(m("4.1.5"), name), []);
    assert.deepEqual(exactPinBreaks(m("4.1.5-beta.1"), name), []);
    // Every declaration counts: an exact dependency does not excuse a peer range next to it.
    assert.equal(
      exactPinBreaks(
        [
          {
            file: "p.json",
            manifest: {
              dependencies: { [name]: "4.1.5" },
              peerDependencies: { [name]: "^4" },
            },
          },
        ],
        name,
      ).length,
      1,
    );
    assert.deepEqual(
      exactPinBreaks(
        [
          {
            file: "p.json",
            manifest: {
              dependencies: { [name]: "4.1.5" },
              peerDependencies: { [name]: "4.1.5" },
            },
          },
        ],
        name,
      ),
      [],
    );
    // A peer range counts too.
    assert.equal(
      exactPinBreaks(
        [{ file: "p.json", manifest: { peerDependencies: { [name]: "^4" } } }],
        name,
      ).length,
      1,
    );
  });

  it("every manifest that names it pins it exactly", () => {
    const naming = manifests.filter(({ manifest }) =>
      JSON.stringify(manifest).includes(`"${name}"`),
    );
    assert.ok(naming.length >= 2, `read ${naming.length} manifests`);
    assert.deepEqual(exactPinBreaks(manifests, name), []);
  });
});

// --- config -----------------------------------------------------------------------------------------

describe("R63 a secret is never a vars entry in wrangler.toml", () => {
  const toml = (vars) =>
    `name = "x"\n\n[vars]\n${vars}\n[observability.logs]\nenabled = true\n`;

  it("reports a secret in [vars], [env.*.vars], an inline table and a dotted key", () => {
    assert.equal(
      secretVarBreaks("w.toml", toml('RESEND_API_KEY = "x"')).length,
      1,
    );
    assert.equal(
      secretVarBreaks("w.toml", '[env.staging.vars]\nSANITY_API_TOKEN = "x"\n')
        .length,
      1,
    );
    assert.equal(
      secretVarBreaks(
        "w.toml",
        '[env.staging]\nvars = { TURNSTILE_SECRET = "x" }\n',
      ).length,
      1,
    );
    assert.equal(
      secretVarBreaks("w.toml", '[env.staging]\nvars.BFF_SHARED_SECRET = "x"\n')
        .length,
      1,
    );
    assert.equal(
      secretVarBreaks("w.toml", toml('PSD_API_AUTH = "x"')).length,
      1,
    );
    assert.equal(
      secretVarBreaks(
        "w.toml",
        toml('SLACK_BIRTHDAY_WEBHOOK_URL = "https://x"'),
      ).length,
      1,
    );
  });

  it("reports a name the file's own comment calls a secret", () => {
    const text =
      '# PSD_API_KEY, PSD_API_CLUB are secrets\n[vars]\nPSD_API_CLUB = "1235"\n';
    assert.deepEqual([...secretNames(text)], ["PSD_API_KEY", "PSD_API_CLUB"]);
    assert.equal(secretVarBreaks("w.toml", text).length, 1);
  });

  it("passes public values, a secret named only in a comment, and a secret outside vars", () => {
    assert.deepEqual(
      secretVarBreaks(
        "w.toml",
        toml(
          'PSD_API_BASE_URL = "https://x"\nSEARCH_INDEX_NAME = "k"\n# SANITY_API_TOKEN is a secret',
        ),
      ),
      [],
    );
    assert.deepEqual(
      secretVarBreaks("w.toml", '[other]\nSANITY_API_TOKEN = "x"\n'),
      [],
    );
  });

  it("no wrangler.toml of the repo has a secret in a vars table", () => {
    assert.ok(wranglerFiles.length >= 1, "read a wrangler.toml");
    wranglerFiles.forEach((file) => {
      const text = read(file);
      const tables = tomlTables(text);
      const varCount = [...tables]
        .filter(([table]) => table === "vars" || table.endsWith(".vars"))
        .reduce((sum, [, keys]) => sum + keys.size, 0);
      assert.ok(varCount >= 8, `${file}: read ${varCount} vars`);
      assert.ok(secretNames(text).size >= 5, `${file}: read the named secrets`);
      assert.deepEqual(secretVarBreaks(file, text), []);
    });
  });
});

describe("R199 staging keeps crons = [] so no scheduled job runs on the staging worker", () => {
  it("reports a staging cron, a missing table and an inline table", () => {
    assert.deepEqual(
      stagingCronBreaks(
        "w.toml",
        "[env.staging.triggers]\ncrons = []   # none\n",
      ),
      [],
    );
    assert.deepEqual(
      stagingCronBreaks("w.toml", "[env.staging]\ntriggers = { crons = [] }\n"),
      [],
    );
    assert.equal(
      stagingCronBreaks(
        "w.toml",
        '[env.staging.triggers]\ncrons = ["0 2 * * *"]\n',
      ).length,
      1,
    );
    assert.equal(
      stagingCronBreaks(
        "w.toml",
        '[env.staging.triggers]\ncrons = [\n  "0 2 * * *", # nightly\n]\n',
      ).length,
      1,
    );
    assert.equal(
      stagingCronBreaks("w.toml", "[triggers]\ncrons = []\n").length,
      1,
    );
  });

  it("apps/api/wrangler.toml has an empty staging cron list, and production has crons", () => {
    const text = read("apps/api/wrangler.toml");
    assert.deepEqual(stagingCronBreaks("apps/api/wrangler.toml", text), []);
    assert.notEqual(
      tomlTables(text).get("triggers").get("crons").replace(/\s/gu, ""),
      "[]",
    );
  });
});

describe("R200 SYNC_MANUAL_RUN is never set in wrangler.toml, only through wrangler dev --var", () => {
  it("reports it as a var in any table, and a script that does not pass the flag", () => {
    assert.equal(
      manualRunBreaks("w.toml", '[vars]\nSYNC_MANUAL_RUN = "1"\n').length,
      1,
    );
    assert.equal(
      manualRunBreaks("w.toml", '[env.staging.vars]\nSYNC_MANUAL_RUN = "1"\n')
        .length,
      1,
    );
    assert.deepEqual(
      manualRunBreaks("w.toml", '# SYNC_MANUAL_RUN = "1"\n[vars]\nA = "1"\n'),
      [],
    );
    assert.equal(manualRunScriptBreaks("wrangler dev --remote").length, 1);
    // The flag named in a comment is not passed.
    assert.equal(
      manualRunScriptBreaks(
        "# Use --var SYNC_MANUAL_RUN:1\nwrangler dev --remote",
      ).length,
      1,
    );
    assert.deepEqual(
      manualRunScriptBreaks("wrangler dev --var SYNC_MANUAL_RUN:1 --remote"),
      [],
    );
  });

  it("no wrangler.toml sets it, and scripts/trigger-psd-sync.sh passes it as a flag", () => {
    assert.ok(wranglerFiles.length >= 1);
    wranglerFiles.forEach((file) =>
      assert.deepEqual(manualRunBreaks(file, read(file)), []),
    );
    assert.deepEqual(
      manualRunScriptBreaks(read("scripts/trigger-psd-sync.sh")),
      [],
    );
  });
});

describe("R149 tsconfig and cssEntry in .design-sync/config.json are bare file names", () => {
  it("reports a path with a folder and a missing key, and passes a bare name", () => {
    assert.deepEqual(
      designSyncBreaks({ tsconfig: "tsconfig.build.json", cssEntry: "sb.css" }),
      [],
    );
    assert.equal(
      designSyncBreaks({
        tsconfig: ".design-sync/tsconfig.build.json",
        cssEntry: "sb.css",
      }).length,
      1,
    );
    assert.equal(
      designSyncBreaks({ tsconfig: "t.json", cssEntry: "./sb.css" }).length,
      1,
    );
    assert.equal(designSyncBreaks({ tsconfig: "t.json" }).length, 1);
  });

  it(".design-sync/config.json holds bare names", () => {
    const config = JSON.parse(read(".design-sync/config.json"));
    assert.equal(typeof config.tsconfig, "string");
    assert.deepEqual(designSyncBreaks(config), []);
  });
});

describe("R170 while dangerouslyAllowSVG is on, contentDispositionType is attachment and no image host is a wildcard", () => {
  const config = (
    extra,
    disposition = 'contentDispositionType: "attachment",',
  ) =>
    `export default { images: {\n remotePatterns: [{ protocol: "https", hostname: "cdn.sanity.io" }${extra}],\n dangerouslyAllowSVG: true,\n ${disposition}\n} };\n`;

  it("reports an inline disposition, a wildcard host, a legacy domains wildcard and an unread host list", () => {
    assert.deepEqual(svgBreaks(config("")), []);
    assert.equal(
      svgBreaks(config("", 'contentDispositionType: "inline",')).length,
      1,
    );
    assert.equal(svgBreaks(config("", "")).length, 1);
    assert.equal(svgBreaks(config(', { hostname: "**" }')).length, 1);
    assert.equal(
      svgBreaks(config(', { hostname: "*.example.com" }')).length,
      1,
    );
    assert.equal(
      svgBreaks(
        config("").replace(
          "remotePatterns",
          "domains: ['*.x.com'], remotePatterns",
        ),
      ).length,
      1,
    );
    assert.equal(
      svgBreaks("export default { images: { dangerouslyAllowSVG: true } }")
        .length,
      2,
    );
  });

  it("passes a config with SVG off, and does not read a commented-out wildcard", () => {
    assert.deepEqual(
      svgBreaks("export default { images: { dangerouslyAllowSVG: false } }"),
      [],
    );
    assert.deepEqual(svgBreaks(`${config("")}// hostname: "**"\n`), []);
    assert.deepEqual(
      svgBreaks(config("").replace("hostname", '// hostname: "**"\n hostname')),
      [],
    );
  });

  it("apps/web/next.config.ts serves SVG as an attachment from listed hosts only", () => {
    const text = read("apps/web/next.config.ts");
    assert.match(text, /dangerouslyAllowSVG\s*:\s*true/u);
    assert.deepEqual(svgBreaks(text), []);
  });
});

describe("R186 the buildCommand of apps/web/vercel.json keeps --force", () => {
  it("reports a command without the flag, one that only mentions it, and no command", () => {
    assert.deepEqual(
      vercelForceBreaks({
        buildCommand: "cd ../.. && pnpm turbo build --force",
      }),
      [],
    );
    assert.equal(
      vercelForceBreaks({ buildCommand: "pnpm turbo build" }).length,
      1,
    );
    assert.equal(
      vercelForceBreaks({ buildCommand: "pnpm turbo build --forced" }).length,
      1,
    );
    assert.equal(vercelForceBreaks({}).length, 1);
  });

  it("apps/web/vercel.json forces the build", () => {
    assert.deepEqual(
      vercelForceBreaks(JSON.parse(read("apps/web/vercel.json"))),
      [],
    );
  });
});

describe("R190 docker-compose.vr.yml keeps platform linux/amd64 and a 4 GB Node heap", () => {
  const compose = (platform, option) =>
    `services:\n  vr:\n    ${platform}\n    environment:\n      - CI=true\n      - ${option}\n`;

  it("reports a different platform, a different heap, and a commented-out line", () => {
    assert.deepEqual(
      dockerComposeBreaks(
        compose(
          "platform: linux/amd64",
          "NODE_OPTIONS=--max-old-space-size=4096",
        ),
      ),
      [],
    );
    assert.equal(
      dockerComposeBreaks(
        compose(
          "platform: linux/arm64",
          "NODE_OPTIONS=--max-old-space-size=4096",
        ),
      ).length,
      1,
    );
    assert.equal(
      dockerComposeBreaks(
        compose(
          "platform: linux/amd64",
          "NODE_OPTIONS=--max-old-space-size=2048",
        ),
      ).length,
      1,
    );
    assert.equal(
      dockerComposeBreaks(
        compose(
          "# platform: linux/amd64",
          "NODE_OPTIONS=--max-old-space-size=4096",
        ),
      ).length,
      1,
    );
    assert.deepEqual(
      dockerComposeBreaks(
        "services:\n  vr:\n    platform: linux/amd64\n    environment:\n      NODE_OPTIONS: --max-old-space-size=4096\n",
      ),
      [],
    );
  });

  it("apps/web/docker-compose.vr.yml has both", () => {
    assert.deepEqual(
      dockerComposeBreaks(read("apps/web/docker-compose.vr.yml")),
      [],
    );
  });
});

describe("R203 pnpm-lock.yaml stays at lockfileVersion 9.0", () => {
  it("reports the version pnpm 8 writes, and a missing line", () => {
    assert.deepEqual(
      lockfileBreaks("lockfileVersion: '9.0'\n\nsettings:\n"),
      [],
    );
    assert.equal(lockfileBreaks("lockfileVersion: '6.0'\n").length, 1);
    assert.equal(lockfileBreaks("\nlockfileVersion: '9.0'\n").length, 1);
    assert.equal(lockfileBreaks("").length, 1);
  });

  it("the lockfile of the repo is version 9.0", () => {
    assert.deepEqual(lockfileBreaks(read("pnpm-lock.yaml")), []);
  });
});

// --- docs -------------------------------------------------------------------------------------------

describe("R165 docs/prd holds only its README and archive", () => {
  it("reports a PRD outside the archive, and passes the README and archived ones", () => {
    assert.deepEqual(
      prdBreaks([
        "docs/prd/README.md",
        "docs/prd/archive/2026/a.md",
        "docs/x.md",
      ]),
      [],
    );
    assert.deepEqual(prdBreaks(["docs/prd/new-feature.md"]), [
      "docs/prd/new-feature.md: docs/prd/ holds only its README and archive/",
    ]);
    assert.equal(prdBreaks(["docs/prd/drafts/a.md"]).length, 1);
    assert.equal(prdBreaks(["docs/prd/archived/a.md"]).length, 1);
  });

  it("the tracked tree has no PRD outside the archive", () => {
    assert.ok(
      tracked.filter((file) => file.startsWith("docs/prd/")).length >= 10,
    );
    assert.deepEqual(prdBreaks(tracked), []);
  });
});

describe("R167 a README or SECURITY file outside docs names only paths and package scripts that exist", () => {
  const pkg = (scripts, dependencies = []) => ({
    scripts: new Set(scripts),
    dependencies: new Set(dependencies),
  });
  const root = pkg(["dev", "test"], ["turbo"]);
  const api = pkg(["dev", "deploy"]);
  const workspaces = new Map([["@kcvv/api", api]]);
  const breaks = (text) =>
    readmeScriptBreaks({
      file: "README.md",
      text,
      workspaces,
      home: api,
      root,
    });

  it("reports a script that does not exist and a package that is no workspace", () => {
    assert.equal(
      breaks("```bash\npnpm --filter @kcvv/api nope\n```").length,
      1,
    );
    assert.equal(breaks("Run `pnpm --filter @kcvv/ghost dev`.").length, 1);
    assert.equal(breaks("```bash\npnpm nope\n```").length, 1);
    assert.equal(breaks("`pnpm --filter @kcvv/api run nope`").length, 1);
    // A quoted filter is read, not cut off at the quote.
    assert.equal(breaks('`pnpm --filter "@kcvv/api" run nope`').length, 1);
    // A root script does not answer a filtered command, and a dependency is no script of `run`.
    assert.equal(breaks("`pnpm --filter @kcvv/api test`").length, 1);
    assert.equal(breaks("`pnpm run turbo`").length, 1);
  });

  it("passes scripts, builtins, a dependency's binary and prose that only says pnpm", () => {
    assert.deepEqual(
      breaks(
        '```bash\npnpm --filter @kcvv/api dev   # local\npnpm --filter @kcvv/api run deploy\npnpm install\npnpm dev\npnpm turbo build\npnpm --filter "@kcvv/api" dev\npnpm --filter @kcvv/api exec tsx a.ts\n```\nUse pnpm nope in prose, and pnpm 10+.',
      ),
      [],
    );
  });

  it("reports a missing path, as the docs check does", () => {
    const known = trackedPaths(["apps/api/src/index.ts"]);
    assert.deepEqual(
      readmePathBreaks(
        "README.md",
        "See `apps/api/src/index.ts` and `apps/api/src/gone.ts`.",
        known,
      ),
      ["README.md: `apps/api/src/gone.ts` does not exist"],
    );
  });

  it("scans the extensionless husky hooks, which are not tests or dated docs", () => {
    assert.ok(isScanned(".husky/pre-commit"));
    assert.ok(isScanned(".husky/commit-msg"));
    assert.ok(tracked.includes(".husky/pre-commit"));
    assert.ok(scanned.some(({ file }) => file === ".husky/pre-commit"));
  });

  it("every README and SECURITY file outside docs names real paths and scripts", () => {
    const files = tracked.filter(
      (file) =>
        /(?:^|\/)(?:README|SECURITY)\.md$/u.test(file) &&
        !file.startsWith("docs/"),
    );
    assert.ok(files.length >= 10, `read ${files.length} files`);
    const known = trackedPaths(tracked);
    const info = (manifest) => ({
      scripts: new Set(Object.keys(manifest.scripts ?? {})),
      dependencies: new Set([
        ...Object.keys(manifest.dependencies ?? {}),
        ...Object.keys(manifest.devDependencies ?? {}),
      ]),
    });
    const byName = new Map(
      manifests.map(({ manifest }) => [manifest.name, info(manifest)]),
    );
    const byDir = new Map(
      manifests.map(({ file, manifest }) => [
        path.posix.dirname(file),
        info(manifest),
      ]),
    );
    const near = (file) => {
      const walk = (dir) =>
        byDir.get(dir) ??
        (dir === "." ? byDir.get(".") : walk(path.posix.dirname(dir)));
      return walk(path.posix.dirname(file));
    };
    const rootInfo = byDir.get(".");
    const found = files.flatMap((file) => [
      ...readmePathBreaks(file, read(file), known),
      ...readmeScriptBreaks({
        file,
        text: read(file),
        workspaces: byName,
        home: near(file),
        root: rootInfo,
      }),
    ]);
    assert.deepEqual(found, []);
  });
});

describe("R168 the commit-scope list in the root README equals scope-enum in commitlint.config.js", () => {
  const readme =
    "**Commit scopes:** `news`, `api` (enforced by `commitlint.config.js`)\n";

  it("reports a scope missing from the README and one the config does not know", () => {
    assert.deepEqual(scopeListBreaks(readme, ["news", "api"]), []);
    assert.deepEqual(scopeListBreaks(readme, ["news", "api", "ui"]), [
      "README.md lacks the scope ui",
    ]);
    assert.deepEqual(scopeListBreaks(readme, ["news"]), [
      "README.md lists api, which commitlint.config.js does not",
    ]);
    assert.equal(scopeListBreaks("no list here", ["news"]).length, 1);
  });

  it("the README lists exactly the scopes of the config", () => {
    const scopes = createRequire(import.meta.url)(
      path.join(repoRoot, "commitlint.config.js"),
    ).rules["scope-enum"][2];
    assert.ok(scopes.length >= 15, `read ${scopes.length} scopes`);
    assert.deepEqual(scopeListBreaks(read("README.md"), scopes), []);
  });
});

describe("R181 the gate is run as four task names, never through a composite script", () => {
  const base = {
    manifests: [
      {
        file: "apps/web/package.json",
        manifest: { scripts: { test: "vitest" } },
      },
    ],
    turbo: { tasks: { build: {} } },
    texts: [{ file: "docs/a.md", text: "Run lint, then test." }],
  };

  it("reports a check-all script, task or mention, and a gate with a fifth name", () => {
    assert.deepEqual(compositeGateBreaks(base), []);
    assert.equal(
      compositeGateBreaks({
        ...base,
        manifests: [
          {
            file: "apps/web/package.json",
            manifest: { scripts: { "check-all": "x" } },
          },
        ],
      }).length,
      1,
    );
    assert.equal(
      compositeGateBreaks({ ...base, turbo: { tasks: { "check-all": {} } } })
        .length,
      1,
    );
    assert.deepEqual(
      compositeGateBreaks({
        ...base,
        texts: [
          { file: "docs/a.md", text: "pnpm --filter @kcvv/web check-all" },
        ],
      }),
      ["docs/a.md: names `check-all`"],
    );
    assert.equal(
      gateTaskBreaks(
        "`pnpm turbo run lint type-check test build --filter=@kcvv/web`",
      ).length,
      0,
    );
    assert.equal(
      gateTaskBreaks(
        "`pnpm turbo run lint type-check test build knip --filter=@kcvv/web`",
      ).length,
      1,
    );
    assert.equal(gateTaskBreaks("no gate").length, 1);
  });

  it("the files that name check-all on purpose are an allow list, and each needs its entry", () => {
    CHECK_ALL_MENTIONS.forEach((file) => {
      assert.ok(tracked.includes(file), `${file} is tracked`);
      // Without the entry the file is a break: it does name the script.
      assert.deepEqual(
        compositeGateBreaks({ ...base, texts: [{ file, text: read(file) }] })
          .length,
        0,
      );
      assert.equal(
        compositeGateBreaks({
          ...base,
          texts: [{ file: `${file}.copy`, text: read(file) }],
        }).length,
        1,
        `${file} names check-all, so it needs its entry`,
      );
    });
  });

  it("no script, task or file of the repo runs check-all, and CLAUDE.md writes the gate as four names", () => {
    assert.ok(manifests.length >= 9);
    assert.ok(scanned.length > 500, `read ${scanned.length} files`);
    assert.deepEqual(
      compositeGateBreaks({
        manifests,
        // turbo.json carries comments and trailing commas.
        turbo: JSON.parse(
          withoutJsComments(read("turbo.json")).replace(/,(\s*[}\]])/gu, "$1"),
        ),
        texts: scanned,
      }),
      [],
    );
    assert.deepEqual(gateTaskBreaks(read(".claude/CLAUDE.md")), []);
  });
});

describe("R191 docs never restate the Playwright version number", () => {
  const pinned = manifests.find(({ file }) => file === "apps/web/package.json")
    .manifest.devDependencies["@playwright/test"];
  const flagged = (text) =>
    playwrightVersionInDocsBreaks("a.md", text, "1.64.1").length;

  it("reports the pinned version, or a version written after a Playwright token", () => {
    assert.equal(flagged("Playwright 1.64.1 is pinned"), 1);
    assert.equal(flagged("Playwright is on 1.64.1 now"), 1);
    assert.equal(
      flagged("image `mcr.microsoft.com/playwright:v1.64.1-noble`"),
      1,
    );
    assert.equal(
      flagged("image `mcr.microsoft.com/playwright:v1.99.0-noble`"),
      1,
    );
    assert.equal(flagged("`@playwright/test@1.2.3` and `playwright 1.2.3`"), 1);
  });

  it("passes the owners, a size, and another package's version on a Playwright line", () => {
    assert.equal(
      flagged(
        "The tag must match `@playwright/test` in `apps/web/package.json`.\nPlaywright image (~1.3 GB).",
      ),
      0,
    );
    assert.equal(flagged("Playwright runs on Node 24.1.0 here."), 0);
    assert.equal(flagged("Run Playwright against Next 16.4.5."), 0);
    assert.equal(flagged("Node 1.64.10 is pinned"), 0);
    assert.equal(flagged("Playwright 1.64.10"), 1);
    // A stale version after the word version, with or without a colon.
    assert.equal(flagged("Playwright version: 1.99.0"), 1);
    assert.equal(flagged("The Playwright version is 1.99.0."), 1);
    assert.equal(flagged("Playwright runs on Node 24.1.0 here."), 0);
  });

  it("no doc outside the dated ones restates it", () => {
    assert.match(pinned, /^\d+\.\d+\.\d+$/u);
    const docs = scanned.filter(({ file }) => /\.mdx?$/u.test(file));
    assert.ok(docs.length >= 50, `read ${docs.length} docs`);
    assert.deepEqual(
      docs.flatMap(({ file, text }) =>
        playwrightVersionInDocsBreaks(file, text, pinned),
      ),
      [],
    );
  });
});

// --- commands ---------------------------------------------------------------------------------------

describe("R161 never bare pnpm --filter deploy, always run deploy", () => {
  const bare = (file, text) => bareDeployBreaks(file, text).length;

  it("reports the built-in deploy in a fence, a workflow, a script and a split command", () => {
    assert.equal(
      bare("a.md", "```bash\npnpm --filter @kcvv/studio deploy\n```"),
      1,
    );
    assert.equal(
      bare("w.yml", "      - run: pnpm --filter @kcvv/api deploy"),
      1,
    );
    assert.equal(bare("x.sh", "corepack pnpm --filter=@kcvv/api deploy"), 1);
    assert.equal(bare("x.sh", "pnpm -F @kcvv/api deploy out"), 1);
    assert.equal(bare("x.sh", 'pnpm --filter "@kcvv/api" deploy'), 1);
    assert.equal(bare("x.sh", "pnpm --filter '@kcvv/api' deploy"), 1);
    assert.equal(bare("x.sh", "pnpm --filter @kcvv/api \\\n  deploy"), 1);
    assert.equal(bare("x.sh", "pnpm --filter @kcvv/api --prod deploy"), 1);
    assert.equal(
      bare("package.json", '{"scripts":{"d":"pnpm --filter x deploy"}}'),
      1,
    );
    // A prose mention with no warning in its paragraph is a use.
    assert.equal(
      bare("a.md", "Deploy with `pnpm --filter @kcvv/api deploy` today."),
      1,
    );
    // "not" or "never" somewhere in the paragraph is no ban of the form itself.
    assert.equal(
      bare(
        "a.md",
        "Do not forget: the studio is deployed with pnpm --filter @kcvv/api deploy.",
      ),
      1,
    );
    assert.equal(
      bare(
        "a.md",
        "Use `run deploy`, never the built-in.\nThen run `pnpm --filter @kcvv/api deploy`.",
      ),
      1,
    );
    // A banning sentence excuses its own command, not a second one.
    assert.equal(
      bare(
        "a.md",
        "Never bare `pnpm --filter a deploy`; run `pnpm --filter b deploy`.",
      ),
      1,
    );
    // A warning paragraph does not excuse a fenced command.
    assert.equal(
      bare("a.md", "Never bare:\n\n```bash\npnpm --filter x deploy\n```"),
      1,
    );
  });

  it("passes run deploy, a script that starts with deploy, a warning and a comment", () => {
    assert.equal(
      bare("a.md", "```bash\npnpm --filter @kcvv/api run deploy\n```"),
      0,
    );
    assert.equal(
      bare("a.md", "```bash\npnpm --filter @kcvv/api deploy:staging\n```"),
      0,
    );
    assert.equal(bare("x.sh", "pnpm --filter x run deploy"), 0);
    assert.equal(bare("x.sh", "# pnpm --filter x deploy"), 0);
    assert.equal(
      bare("w.yml", "run: pnpm --filter x run deploy # not deploy"),
      0,
    );
    assert.equal(
      bare(
        "a.md",
        "Use `run deploy`, **not** bare\n> `pnpm --filter @kcvv/studio deploy`, the built-in.",
      ),
      0,
    );
    assert.equal(
      bare("a.md", "Never use bare `pnpm --filter @kcvv/studio deploy` here."),
      0,
    );
    assert.equal(
      bare(
        "a.md",
        "```bash\n# `pnpm --filter x deploy` is the built-in\npnpm --filter x run deploy\n```",
      ),
      0,
    );
    assert.equal(bare("x.sh", "pnpm deploy out"), 0);
  });

  it("reads the filter, the script and the flags of a pnpm command", () => {
    assert.deepEqual(
      pnpmCommands("corepack pnpm --filter @kcvv/api run deploy:staging --x"),
      [
        {
          filter: "@kcvv/api",
          positional: ["run", "deploy:staging"],
          expects: null,
          done: false,
        },
      ],
    );
  });

  it("no doc, workflow, script or package.json of the repo runs the built-in deploy", () => {
    const withPnpm = scanned.filter(({ text }) => /pnpm/u.test(text));
    assert.ok(
      withPnpm.length >= 30,
      `read ${withPnpm.length} files naming pnpm`,
    );
    assert.ok(
      withPnpm.some(({ text }) => /--filter[^\n]*run deploy/u.test(text)),
      "read at least one run deploy",
    );
    assert.deepEqual(
      scanned.flatMap(({ file, text }) => bareDeployBreaks(file, text)),
      [],
    );
  });
});

describe("R172 sanity migration run always gets --dataset", () => {
  const flagged = (text, file = "a.ts") =>
    migrationDatasetBreaks(file, text).length;

  it("reports a run with no dataset, in a docblock, a fence and a split command", () => {
    assert.equal(
      flagged(" *   npx sanity@latest migration run foo --project p"),
      1,
    );
    assert.equal(
      flagged("```bash\nsanity migration run foo --dry-run\n```", "a.md"),
      1,
    );
    assert.equal(flagged("`pnpm exec sanity migration run foo`", "a.md"), 1);
    assert.equal(
      flagged(" * sanity migration run foo \\\n *   --project p"),
      1,
    );
    assert.equal(flagged("sanity migration run foo --dataset-x staging"), 1);
    // The second command's dataset does not excuse the first.
    assert.equal(
      flagged(
        "sanity migration run first && sanity migration run second --dataset staging",
      ),
      1,
    );
    assert.equal(
      flagged(
        "sanity migration run first; sanity migration run second --dataset staging",
      ),
      1,
    );
  });

  it("passes a run with --dataset, in any form, and a mention with no argument", () => {
    assert.equal(
      flagged(
        " *   npx sanity@latest migration run foo --project p --dataset staging",
      ),
      0,
    );
    assert.equal(flagged("sanity migration run foo --dataset=staging"), 0);
    assert.equal(
      flagged(" * sanity migration run foo \\\n *   --dataset staging"),
      0,
    );
    assert.equal(
      flagged(
        "Always pass `--dataset` to `sanity migration run` anyway.",
        "a.md",
      ),
      0,
    );
    assert.equal(flagged("sanity migration run --dataset staging foo"), 0);
  });

  it("no doc, script or migration docblock of the repo runs a migration without a dataset", () => {
    const runs = scanned.filter(({ text }) => /migration run/u.test(text));
    assert.ok(runs.length >= 20, `read ${runs.length} files naming it`);
    assert.deepEqual(
      scanned.flatMap(({ file, text }) => migrationDatasetBreaks(file, text)),
      [],
    );
  });
});

describe("R207 wrangler runs through corepack pnpm, never npx", () => {
  const flagged = (text) => npxWranglerBreaks("a.md", text).length;

  it("reports npx, a flagged npx, dlx and a pinned version", () => {
    assert.equal(flagged("npx wrangler deploy"), 1);
    assert.equal(flagged("npx --yes wrangler@latest tail"), 1);
    assert.equal(flagged("npx -y wrangler kv key get"), 1);
    assert.equal(flagged("pnpm dlx wrangler deploy"), 1);
    assert.equal(flagged("run: npx wrangler deploy"), 1);
  });

  it("passes pnpm exec, other npx tools and a longer name", () => {
    assert.equal(
      flagged("corepack pnpm --filter @kcvv/api exec wrangler tail"),
      0,
    );
    assert.equal(flagged("npx turbo build --filter=@kcvv/api"), 0);
    assert.equal(flagged("npx wranglerx"), 0);
    assert.equal(flagged("never npx; wrangler runs through pnpm"), 0);
  });

  it("no doc, workflow or script of the repo runs wrangler through npx", () => {
    const naming = scanned.filter(({ text }) => /wrangler/u.test(text));
    assert.ok(
      naming.length >= 8,
      `read ${naming.length} files naming wrangler`,
    );
    assert.deepEqual(
      scanned.flatMap(({ file, text }) => npxWranglerBreaks(file, text)),
      [],
    );
  });
});

describe("R171 the BFF secret env var is never NEXT_PUBLIC_", () => {
  const flagged = (text) => publicSecretBreaks("a.ts", text).length;

  it("reports a public variable that carries the BFF secret", () => {
    assert.equal(flagged(`process.env.NEXT_PUBLIC_${"BFF_SHARED_SECRET"}`), 1);
    assert.equal(flagged(`NEXT_PUBLIC_${"BFF"}_KEY=x`), 1);
    assert.equal(flagged(`NEXT_PUBLIC_API_${"SECRET"}`), 1);
  });

  it("passes the real public variables and the server-only secret", () => {
    assert.equal(flagged("NEXT_PUBLIC_TURNSTILE_SITE_KEY=x"), 0);
    assert.equal(flagged("BFF_SHARED_SECRET=x"), 0);
    assert.equal(flagged("never `NEXT_PUBLIC_`"), 0);
  });

  it("no file of the repo makes the BFF secret public, and the server env reads the real name", () => {
    assert.ok(scanned.length > 500, `read ${scanned.length} files`);
    assert.ok(
      scanned.some(({ text }) => text.includes("BFF_SHARED_SECRET")),
      "the secret is named somewhere",
    );
    assert.deepEqual(
      scanned.flatMap(({ file, text }) => publicSecretBreaks(file, text)),
      [],
    );
  });
});
