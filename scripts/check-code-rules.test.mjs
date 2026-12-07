// Run with `pnpm test:doc-paths` (node:test, no dependencies).
//
// Prose rules that span workspaces, held by a script (#3972): R55 (a Studio migration has a facade
// in both studio folders, and a facade only re-exports), R58 (a `readOnly` field has a named
// writer), R164 (a GROQ query never filters straight after a dereference), R174 (every schema,
// validator and preview file is exported by name from the schema barrel, and every schema is in
// `schemaTypes`), R225 (no `three`, no `@react-three`, `d3-org-chart` stays retired) and R01 (no inline lint
// directive, and every ESLint config refuses one with `noInlineConfig`), and the Studio rows of #4000:
// R56 (a migration with logic has a test), R57 (both studios' `structure.ts` are identical and their
// `sanity.config.ts` differ only in the dataset and the "Voorbeeld" origin) and R173 (one schema file per
// type), and R155 (the PSD sync writes fields the Studio marks read-only, and no others). Each rule is
// a pure check over file text, proven on a bad and a good sample, then run over the repo (and the
// scan has to read files, or it proves nothing).
//
// Gaps, one line each: R58 reads that a writer file names the field, not that it writes it; R164
// reads GROQ in string literals of `.ts`, `.tsx` and `.mjs` files only; R225 reads manifests and
// imports, not the lockfile; R01 reads a comment token with a regex, so a regex literal that holds `//`
// or a quote can hide a directive, and so can a template literal whose `${…}` holds a backtick (the
// string branch stops at the first one); it reads tracked files only, and the config check reads one source
// file and one test file per workspace, not every file.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { listTracked } from "./check-doc-paths.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const read = (relPath) => readFileSync(path.join(repoRoot, relPath), "utf8");

// Comments out, strings kept: a banned word in a comment is not a use.
const COMMENT_OR_STRING =
  /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;
const stripComments = (code) =>
  code.replace(COMMENT_OR_STRING, (token) =>
    token.startsWith("/") ? "" : token,
  );

// --- R55: migrations and their facades ------------------------------------------------------

const MIGRATIONS = "packages/sanity-studio/src/migrations";
const FACADE_FOLDERS = [
  "apps/studio/migrations",
  "apps/studio-staging/migrations",
];

// A migration is a module of the migrations folder with a default export; `index.ts` (the barrel)
// and `article-label.ts` (a helper) have none.
const migrationNames = (files) =>
  files
    .filter(
      (file) =>
        file.path.endsWith(".ts") &&
        !file.path.endsWith(".test.ts") &&
        file.path !== "index.ts" &&
        /^export\s+default\b|\bas\s+default\b/mu.test(stripComments(file.code)),
    )
    .map((file) => file.path.replace(/\.ts$/u, ""))
    .sort();

// A facade holds a docblock, one import from the package's migrations barrel and one
// `export default` of that import: nothing else. The import may wrap over several lines.
const FACADE =
  /^import\s*\{\s*([A-Za-z_$][\w$]*)\s*,?\s*\}\s*from\s*['"]@kcvv\/sanity-studio\/migrations['"]\s*;?\s*export\s+default\s+([A-Za-z_$][\w$]*)\s*;?$/u;

const facadeMatch = (code) => FACADE.exec(stripComments(code).trim());

const facadeCodeBreaks = (code) => {
  const match = facadeMatch(code);
  if (!match) {
    return [
      "not exactly one import from the migrations barrel and one `export default` of it",
    ];
  }
  return match[1] === match[2]
    ? []
    : ["the default export is not the imported name"];
};

// The barrel names each migration (`default as xMigration` from './x'): name -> module.
const barrelMigrations = (barrel) =>
  new Map(
    Array.from(
      stripComments(barrel).matchAll(
        /default\s+as\s+([A-Za-z_$][\w$]*)[^}]*\}\s*from\s*'\.\/([^']+)'/gu,
      ),
      (m) => [m[1], m[2]],
    ),
  );

const facadeBreaks = ({ migrations, facades, barrel }) =>
  Object.entries(facades).flatMap(([folder, entries]) => [
    ...migrations
      .filter((name) => !(name in entries))
      .map((name) => `${folder}/${name}: no facade`),
    ...Object.keys(entries)
      .filter((name) => !migrations.includes(name))
      .map((name) => `${folder}/${name}: a facade of no migration`),
    ...Object.entries(entries).flatMap(([name, code]) => {
      if (code === null) return [`${folder}/${name}: no index.ts`];
      const shape = facadeCodeBreaks(code).map(
        (p) => `${folder}/${name}: ${p}`,
      );
      // The two folders differ only in the docblock: each facade re-exports its own migration.
      const imported = facadeMatch(code)?.[1];
      const wrong =
        imported !== undefined && barrel.get(imported) !== name
          ? [
              `${folder}/${name}: re-exports ${imported}, which is the migration ${barrel.get(imported) ?? "(none)"}`,
            ]
          : [];
      return [...shape, ...wrong];
    }),
  ]);

// --- R58: a readOnly field has a named writer ----------------------------------------------------

// The files that write each schema's read-only fields. A schema file that declares a read-only
// field is listed here, with the code that fills it: the PSD sync for the three PSD documents, the
// form handlers for an application, the darts handler and webhook for a sign-up. A field none of
// the listed files names has no writer (`team.season` went dark that way, #2567).
const WRITERS = {
  "player.ts": [
    "apps/api/src/sync/psd-sanity-sync.ts",
    "apps/api/src/sanity/mutation.ts",
  ],
  "staffMember.ts": [
    "apps/api/src/sync/psd-sanity-sync.ts",
    "apps/api/src/sanity/mutation.ts",
  ],
  "team.ts": [
    "apps/api/src/sync/psd-sanity-sync.ts",
    "apps/api/src/sanity/mutation.ts",
  ],
  "membershipApplication.ts": [
    "apps/api/src/handlers/forms.ts",
    "apps/api/src/forms/membership-rules.ts",
    "apps/api/src/sanity/mutation.ts",
  ],
  "dartsSignup.ts": [
    "apps/api/src/handlers/darts.ts",
    "apps/api/src/webhooks/darts-paid-handler.ts",
    "apps/api/src/sanity/mutation.ts",
  ],
};

// Every `{...}` object literal of the code as [open, close) offsets, braces in strings skipped.
const objectRanges = (code) =>
  Array.from(
    code.matchAll(
      /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`|[{}]/gu,
    ),
  ).reduce(
    (acc, m) => {
      if (m[0] === "{") return { ...acc, open: [...acc.open, m.index] };
      if (m[0] !== "}") return acc;
      const open = acc.open.slice(0, -1);
      return {
        open,
        ranges: [...acc.ranges, [acc.open.at(-1), m.index + 1]],
      };
    },
    { open: [], ranges: [] },
  ).ranges;

// The field names a schema file makes read-only: the `name` of the object literal that holds each
// `readOnly`, not the nearest `name:` before it (a `readOnly` that comes first would be credited to
// the field above, which is how `team.season` went unnoticed, #2567).
const readOnlyFields = (code) => {
  const clean = stripComments(code);
  const ranges = objectRanges(clean);
  return Array.from(
    clean.matchAll(/\breadOnly\s*:(?!\s*false\b)/gu),
    (match) => {
      // The smallest object that holds the key, with its nested objects blanked out.
      const [start, end] = ranges
        .filter(([open, close]) => open < match.index && match.index < close)
        .sort((a, b) => a[1] - a[0] - (b[1] - b[0]))[0] ?? [0, 0];
      const own = ranges
        .filter(([open, close]) => start < open && close <= end)
        .reduce(
          (text, [open, close]) =>
            text.slice(0, open - start) +
            " ".repeat(close - open) +
            text.slice(close - start),
          clean.slice(start, end),
        );
      return /\bname:\s*['"]([^'"]+)['"]/u.exec(own)?.[1] ?? "?";
    },
  );
};

const writerBreaks = ({ schemas, writers, writerCode }) =>
  Object.entries(schemas).flatMap(([file, code]) => {
    const fields = readOnlyFields(code);
    if (fields.length === 0) return [];
    const listed = writers[file];
    if (!listed)
      return [
        `${file}: read-only fields (${fields.join(", ")}) and no writer listed`,
      ];
    const writerText = listed.map((writer) =>
      stripComments(writerCode[writer] ?? ""),
    );
    return [
      ...listed
        .filter((writer) => writerCode[writer] === undefined)
        .map((writer) => `${file}: writer ${writer} does not exist`),
      ...fields
        .filter(
          (field) =>
            !writerText.some((text) =>
              new RegExp(`\\b${field}\\b`, "u").test(text),
            ),
        )
        .map(
          (field) => `${file}: ${field} is read-only and no writer names it`,
        ),
    ];
  });

// --- R164: GROQ never filters straight after a dereference ------------------------------------------

// A dereference (`->`) followed by `[` filters nothing and returns the whole array (apps/api/README.md).
const DEREF_FILTER = /->\s*\[/u;

const groqBreaks = (path, code) => {
  const strings = Array.from(
    code.matchAll(COMMENT_OR_STRING),
    (m) => m[0],
  ).filter((token) => /^["'`]/u.test(token));
  return strings
    .filter((token) => DEREF_FILTER.test(token))
    .map(
      (token) =>
        `${path}: filters after a dereference in ${token.slice(0, 60)}`,
    );
};

// --- R174: the schema barrel ---------------------------------------------------------------------

const SCHEMAS = "packages/sanity-schemas/src";

// Every file under a folder of the repo, as paths from the repo root.
const walk = (dir) =>
  readdirSync(path.join(repoRoot, dir), { withFileTypes: true }).flatMap(
    (entry) =>
      entry.isDirectory()
        ? walk(path.posix.join(dir, entry.name))
        : [path.posix.join(dir, entry.name)],
  );

// The `.ts` files of the schema package, as paths from `src/`, tests out.
const schemaSources = () =>
  walk(SCHEMAS)
    .map((file) => file.slice(SCHEMAS.length + 1))
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"));

// The `.ts` files of the Studio package's migrations folder, tests included: `{ path, code }`.
const migrationFiles = () =>
  readdirSync(path.join(repoRoot, MIGRATIONS))
    .filter((name) => name.endsWith(".ts"))
    .map((name) => ({ path: name, code: read(`${MIGRATIONS}/${name}`) }));

// `export {a, b} from './x'` and `export type {T} from './x'`: module path -> exported names.
const barrelExports = (barrel) => {
  const byModule = new Map();
  // A commented-out export is not an export.
  for (const m of stripComments(barrel).matchAll(
    /export\s+(?:type\s+)?\{([^}]*)\}\s*from\s*'\.\/([^']+)'/gu,
  )) {
    const names = m[1]
      .split(",")
      .map((item) =>
        item
          .trim()
          .replace(/^type\s+/u, "")
          .split(/\s+as\s+/u)
          .at(-1),
      )
      .filter(Boolean);
    byModule.set(m[2], [...(byModule.get(m[2]) ?? []), ...names]);
  }
  return byModule;
};

const schemaTypeNames = (barrel) => {
  const body =
    /export const schemaTypes\s*=\s*\[([\s\S]*?)\n\]/u.exec(
      stripComments(barrel),
    )?.[1] ?? "";
  return body
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
};

// Names a module exports: every `export const|function|type|interface <Name>`.
const exportedNames = (code) =>
  Array.from(
    stripComments(code).matchAll(
      /^export\s+(?:async\s+)?(?:const|function|type|interface)\s+([A-Za-z_$][\w$]*)/gmu,
    ),
    (m) => m[1],
  );

const barrelBreaks = ({ barrel, schemaFiles, helperFiles }) => {
  const exports = barrelExports(barrel);
  const types = schemaTypeNames(barrel);
  const breaks = [];
  for (const [file, code] of Object.entries(schemaFiles)) {
    const module = file.replace(/\.ts$/u, "");
    for (const m of stripComments(code).matchAll(
      /^export const ([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=\s*defineType\(/gmu,
    )) {
      if (!exports.get(module)?.includes(m[1]))
        breaks.push(`${m[1]}: not exported by name from the barrel`);
      if (!types.includes(m[1])) breaks.push(`${m[1]}: not in schemaTypes`);
    }
  }
  for (const [file, code] of Object.entries(helperFiles)) {
    const module = file.replace(/\.ts$/u, "");
    // A file counts when the barrel exports at least one of its names; a name the file keeps to
    // itself (`hasText` of `call-to-action`) stays its own.
    const own = exportedNames(code);
    if (!own.some((name) => exports.get(module)?.includes(name)))
      breaks.push(`${module}: no name of it is exported from the barrel`);
  }
  return breaks;
};

// --- R56: a migration with logic has a test -------------------------------------------------------

// The logic of a migration is a module of the migrations folder (`migrationNames`); its test sits beside it as
// `<name>.test.ts` and imports it, so a test of another module under that name does not count.
const migrationTestBreaks = (migrations, files) =>
  migrations.flatMap((name) => {
    const test = files.find((file) => file.path === `${name}.test.ts`);
    if (!test) return [`${name}: no ${name}.test.ts`];
    // An import statement, not any text: the string `"from './a'"` in an assertion is no import. Nothing
    // between `import` and `from` holds a quote, so the match cannot run on into a later string.
    return new RegExp(
      `^\\s*import\\b[^'";]*?\\bfrom\\s*['"]\\./${name}['"]`,
      "mu",
    ).test(stripComments(test.code))
      ? []
      : [`${name}: ${name}.test.ts does not import ./${name}`];
  });

// --- R57: both studios in step ---------------------------------------------------------------------

const STUDIO_APPS = ["apps/studio", "apps/studio-staging"];

// `sanity.config.ts` may differ in what makes a studio itself: its dataset and the origin "Voorbeeld" opens.
// Comments out, those two values blanked, and the rest of the text is the same line for line. A config holds
// exactly one literal of each: a second `dataset: '...'` (a client built beside the config) is a value that
// differs in a place this check would not see, so it is a break of its own.
const OWN_VALUE = /\b(dataset|webOrigin)\s*:\s*(['"`])[^'"`]*\2/gu;

const ownValueBreaks = (side, code) =>
  ["dataset", "webOrigin"].flatMap((key) => {
    const count = Array.from(stripComments(code).matchAll(OWN_VALUE)).filter(
      (m) => m[1] === key,
    ).length;
    return count === 1
      ? []
      : [`${side} sanity.config.ts holds ${count} ${key} literals, want 1`];
  });

const configLines = (code) =>
  stripComments(code)
    .replace(OWN_VALUE, "$1: <studio's own>")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

const firstDifference = (left, right) => {
  const at = left.findIndex((line, i) => line !== right[i]);
  const index = at === -1 ? Math.min(left.length, right.length) : at;
  return left.length === right.length && at === -1
    ? null
    : `line ${index + 1}: \`${left[index] ?? "(end)"}\` against \`${right[index] ?? "(end)"}\``;
};

const studioStepBreaks = (production, staging) => {
  const structure = firstDifference(
    production.structure.split("\n"),
    staging.structure.split("\n"),
  );
  const config = firstDifference(
    configLines(production.config),
    configLines(staging.config),
  );
  return [
    ...ownValueBreaks("production", production.config),
    ...ownValueBreaks("staging", staging.config),
    ...(structure ? [`structure.ts is not identical: ${structure}`] : []),
    ...(config
      ? [`sanity.config.ts differs beyond dataset and webOrigin: ${config}`]
      : []),
  ];
};

// --- R173: one schema file per type -----------------------------------------------------------------

// A schema file is a file with a `defineType(` in its code; a comment that names one does not make it a schema.
const definesType = (code) => /\bdefineType\(/u.test(stripComments(code));

// A schema file holds one `defineType` and its exported name is the file's name (`qaPair.ts` exports `qaPair`):
// a second type in a file is found by nobody who looks for it by name.
const oneTypePerFileBreaks = (schemaFiles) =>
  Object.entries(schemaFiles).flatMap(([file, code]) => {
    const clean = stripComments(code);
    const calls = Array.from(clean.matchAll(/\bdefineType\(/gu)).length;
    const stem = path.posix.basename(file, ".ts");
    const exported = Array.from(
      clean.matchAll(
        /^export const ([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=\s*defineType\(/gmu,
      ),
      (m) => m[1],
    );
    return [
      ...(calls === 1 ? [] : [`${file}: ${calls} types in one file, want one`]),
      ...(calls === 1 && exported[0] !== stem
        ? [
            `${file}: its type is exported as ${exported[0] ?? "(nothing)"}, want ${stem}`,
          ]
        : []),
    ];
  });

// --- R01: no inline lint directive, and the config that refuses one -----------------------------------
// ESLint with `noInlineConfig` only warns on a leftover directive and `eslint .` exits 0 on a warning,
// so this test is the red check. A directive is a comment that opens with `eslint-disable` or
// `eslint-enable` (line or block form), or a block comment that opens with `eslint`, `global`,
// `globals` or `exported`; a mention in the middle of a comment, or in a string, is not one.

const INLINE_DIRECTIVE =
  /^(?:\/\/\s*eslint-(?:disable|enable)\b|\/\*\s*(?:eslint(?:-[a-z-]+)?|globals?|exported)\b)/u;

const inlineDirectives = (code) =>
  Array.from(code.matchAll(COMMENT_OR_STRING), (m) => m[0]).filter((token) =>
    INLINE_DIRECTIVE.test(token),
  );

// The config ESLint computes for one file, read from the workspace's own ESLint: a `noInlineConfig` in a
// block that is scoped with `files` would not show up for a file outside it. `overrideConfig` is for the
// samples of this test only.
const inlineConfigRefused = async (dir, file, overrideConfig) => {
  const { ESLint } = createRequire(path.join(repoRoot, dir, "package.json"))(
    "eslint",
  );
  const eslint = new ESLint(
    overrideConfig
      ? { cwd: repoRoot, overrideConfigFile: true, overrideConfig }
      : { cwd: path.join(repoRoot, dir) },
  );
  const config = await eslint.calculateConfigForFile(path.join(repoRoot, file));
  return config?.linterOptions?.noInlineConfig === true;
};

const LINTED_FILE = /\.(?:[cm]?[jt]s|[jt]sx)$/u;

// Written by a tool that puts the header there itself, and ignored by its workspace's ESLint config.
const GENERATED = ["apps/api/src/test-helpers/workerd-test-env.d.ts"];

// --- R225: no 3-D --------------------------------------------------------------------------------------

const BANNED_PACKAGE = /^(?:three|@react-three\/[\w-]+|d3-org-chart)$/u;

const bannedDependencies = (manifest) =>
  [
    "dependencies",
    "devDependencies",
    "peerDependencies",
    "optionalDependencies",
  ]
    .flatMap((section) => Object.keys(manifest[section] ?? {}))
    .filter((name) => BANNED_PACKAGE.test(name));

// The workspace file lists catalog entries and overrides as YAML keys, quoted or not.
const bannedYamlKeys = (yaml) =>
  Array.from(
    yaml.matchAll(/^\s*['"]?([^\s:'"]+?)(?:@[^\s:'"]*)?['"]?\s*:/gmu),
    (m) => m[1],
  ).filter((name) => BANNED_PACKAGE.test(name));

const bannedImports = (code) =>
  Array.from(
    stripComments(code).matchAll(
      /(?:from\s*|import\s*\(?\s*|require\s*\(\s*)["']([^"']+)["']/gu,
    ),
    (m) =>
      m[1]
        .split("/")
        .slice(0, m[1].startsWith("@") ? 2 : 1)
        .join("/"),
  ).filter((name) => BANNED_PACKAGE.test(name));

// =================================================================================================

describe("R55 a migration has a facade in both studio folders, and a facade only re-exports", () => {
  const good = `/** doc */\nimport {fooMigration} from '@kcvv/sanity-studio/migrations'\n\nexport default fooMigration\n`;
  const facade = (name) => good.replaceAll("fooMigration", name);

  it("accepts the facade shape and reports every other shape", () => {
    assert.deepEqual(facadeCodeBreaks(good), []);
    assert.deepEqual(facadeCodeBreaks(good.replace(/\n$/u, ";\n")), []);
    // A wrapped import is one statement.
    assert.deepEqual(
      facadeCodeBreaks(
        "import {\n  fooMigration,\n} from '@kcvv/sanity-studio/migrations'\nexport default fooMigration\n",
      ),
      [],
    );
    // Logic in a facade.
    assert.ok(facadeCodeBreaks(`${good}const x = 1\n`).length > 0);
    assert.ok(
      facadeCodeBreaks(
        good.replace("export default fooMigration", "export default () => 1"),
      ).length > 0,
    );
    // Another package, another name, a second import, a default import.
    assert.ok(
      facadeCodeBreaks(
        good.replace("@kcvv/sanity-studio/migrations", "./logic"),
      ).length > 0,
    );
    assert.ok(
      facadeCodeBreaks(
        good.replace(
          "export default fooMigration",
          "export default barMigration",
        ),
      ).length > 0,
    );
    assert.ok(facadeCodeBreaks(`import x from 'y'\n${good}`).length > 0);
    assert.ok(
      facadeCodeBreaks(good.replace("{fooMigration}", "fooMigration")).length >
        0,
    );
    assert.ok(facadeCodeBreaks("// only a comment\n").length > 0);
    // A comment is not a statement.
    assert.deepEqual(
      facadeCodeBreaks(`// const x = 1\n${good}/* import y */`),
      [],
    );
  });

  it("reports a missing facade, a facade of no migration, a folder with no index.ts and a facade of another migration", () => {
    const barrel = barrelMigrations(
      "export {\n  default as m1Migration,\n  migrateM1,\n} from './m1'\n// export {default as m3Migration} from './m3'\nexport {default as m2Migration} from './m2'",
    );
    assert.deepEqual(
      [...barrel],
      [
        ["m1Migration", "m1"],
        ["m2Migration", "m2"],
      ],
    );
    const both = { m1: facade("m1Migration"), m2: facade("m2Migration") };
    const folders = { a: both, b: both };
    const base = { migrations: ["m1", "m2"], barrel };
    assert.deepEqual(facadeBreaks({ ...base, facades: folders }), []);
    assert.deepEqual(
      facadeBreaks({ ...base, facades: { ...folders, b: { m1: both.m1 } } }),
      ["b/m2: no facade"],
    );
    assert.deepEqual(
      facadeBreaks({
        migrations: ["m1"],
        barrel,
        facades: { a: { m1: both.m1, gone: both.m2 }, b: { m1: both.m1 } },
      }),
      [
        "a/gone: a facade of no migration",
        "a/gone: re-exports m2Migration, which is the migration m2",
      ],
    );
    assert.deepEqual(
      facadeBreaks({
        migrations: ["m1"],
        barrel,
        facades: { a: { m1: null } },
      }),
      ["a/m1: no index.ts"],
    );
    // The staging folder re-exports another migration under the same name.
    assert.deepEqual(
      facadeBreaks({
        ...base,
        facades: { a: both, b: { m1: both.m1, m2: both.m1 } },
      }),
      ["b/m2: re-exports m1Migration, which is the migration m1"],
    );
    // A facade of a name the barrel does not know.
    assert.equal(
      facadeBreaks({
        ...base,
        facades: { a: { m1: facade("zzz"), m2: both.m2 } },
      }).length,
      1,
    );
  });

  it("finds a migration by its default export, not the barrel, a helper or a test", () => {
    const files = [
      { path: "index.ts", code: "export {default as a} from './a'" },
      { path: "article-label.ts", code: "export const label = 1" },
      { path: "a.ts", code: "export default defineMigration({})" },
      { path: "a.test.ts", code: "export default 1" },
      { path: "b.ts", code: "const m = 1\nexport {m as default}" },
      { path: "c.ts", code: "// export default 1\nexport const c = 1" },
    ];
    assert.deepEqual(migrationNames(files), ["a", "b"]);
  });

  it("every migration has a facade in both studio folders and each facade only re-exports", () => {
    const files = migrationFiles();
    const migrations = migrationNames(files);
    assert.ok(migrations.length > 10, `read ${migrations.length} migrations`);
    const barrel = barrelMigrations(read(`${MIGRATIONS}/index.ts`));
    assert.ok(
      barrel.size >= migrations.length,
      `read ${barrel.size} barrel names`,
    );
    const facades = Object.fromEntries(
      FACADE_FOLDERS.map((folder) => [
        folder,
        Object.fromEntries(
          readdirSync(path.join(repoRoot, folder)).map((name) => {
            const file = `${folder}/${name}/index.ts`;
            return [
              name,
              existsSync(path.join(repoRoot, file)) ? read(file) : null,
            ];
          }),
        ),
      ]),
    );
    assert.deepEqual(facadeBreaks({ migrations, facades, barrel }), []);
  });
});

describe("R58 a readOnly field has a named writer", () => {
  const schema =
    "defineField({name: 'psdId', readOnly: true}),\ndefineField({name: 'season', readOnly: true}),\ndefineField({name: 'note'}),";
  const writers = { "team.ts": ["w.ts"] };

  it("reports a read-only field no writer names, an unlisted schema and a missing writer file", () => {
    assert.deepEqual(readOnlyFields(schema), ["psdId", "season"]);
    // `readOnly` before `name`: the name is the field's own, not the one above it.
    assert.deepEqual(
      readOnlyFields(
        "defineField({name: 'psdId', readOnly: true}),\ndefineField({readOnly: true, name: 'season', type: 'string'}),",
      ),
      ["psdId", "season"],
    );
    assert.deepEqual(
      readOnlyFields(
        "defineField({name: 'psdId'}),\ndefineField({readOnly: true, name: 'season'}),",
      ),
      ["season"],
    );
    // A double-quoted name reads like a single-quoted one.
    assert.deepEqual(
      readOnlyFields('defineField({name: "psdId", readOnly: true})'),
      ["psdId"],
    );
    // A nested object's `name` is not the field's; a `}` in a string does not close the object.
    assert.deepEqual(
      readOnlyFields(
        "defineField({readOnly: true, options: {name: 'inner'}, description: 'a } b', name: 'outer'})",
      ),
      ["outer"],
    );
    assert.deepEqual(
      readOnlyFields(
        "defineField({name: 'a', readOnly: ({document}) => !document})",
      ),
      ["a"],
    );
    assert.deepEqual(
      readOnlyFields("defineField({name: 'a', readOnly: false})"),
      [],
    );
    assert.deepEqual(
      readOnlyFields("// readOnly: true\ndefineField({name: 'a'})"),
      [],
    );
    assert.deepEqual(
      writerBreaks({
        schemas: { "team.ts": schema },
        writers,
        writerCode: { "w.ts": "const row = {psdId: 1}" },
      }),
      ["team.ts: season is read-only and no writer names it"],
    );
    // A name in a comment, or inside a longer word, is not a writer.
    assert.equal(
      writerBreaks({
        schemas: { "team.ts": schema },
        writers,
        writerCode: { "w.ts": "// season\nconst a = {psdId: 1, seasons: 2}" },
      }).length,
      1,
    );
    assert.deepEqual(
      writerBreaks({
        schemas: { "team.ts": schema },
        writers,
        writerCode: { "w.ts": "{psdId: 1, season: 2}" },
      }),
      [],
    );
    assert.deepEqual(
      writerBreaks({
        schemas: { "other.ts": schema },
        writers,
        writerCode: {},
      }),
      ["other.ts: read-only fields (psdId, season) and no writer listed"],
    );
    assert.deepEqual(
      writerBreaks({
        schemas: { "team.ts": "defineField({name: 'a', readOnly: true})" },
        writers,
        writerCode: {},
      }),
      [
        "team.ts: writer w.ts does not exist",
        "team.ts: a is read-only and no writer names it",
      ],
    );
    assert.deepEqual(
      writerBreaks({
        schemas: { "x.ts": "defineField({name: 'a'})" },
        writers: {},
        writerCode: {},
      }),
      [],
    );
  });

  it("every read-only field of the schemas is named by a writer", () => {
    const schemas = Object.fromEntries(
      readdirSync(path.join(repoRoot, SCHEMAS))
        .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
        .map((name) => [name, read(`${SCHEMAS}/${name}`)]),
    );
    const withFields = Object.entries(schemas).filter(
      ([, code]) => readOnlyFields(code).length > 0,
    );
    assert.ok(
      withFields.length >= 5,
      `read ${withFields.length} schemas with read-only fields`,
    );
    const writerCode = Object.fromEntries(
      [...new Set(Object.values(WRITERS).flat())]
        .filter((file) => existsSync(path.join(repoRoot, file)))
        .map((file) => [file, read(file)]),
    );
    assert.deepEqual(
      writerBreaks({ schemas, writers: WRITERS, writerCode }),
      [],
    );
    // Each listed schema still has read-only fields, so the table does not outlive a field.
    assert.deepEqual(
      Object.keys(WRITERS).filter(
        (file) => !withFields.some(([name]) => name === file),
      ),
      [],
    );
  });
});

// --- R155: the PSD sync writes PSD-owned fields only --------------------------------------------

// The keys at the top of an object literal (`{ ... }`), nested braces, brackets, parentheses and
// strings skipped. A spread has no key and reads as `...`.
const topLevelKeys = (literal) => {
  const inner = literal.slice(1, -1);
  const parts = Array.from(
    inner.matchAll(
      /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`|[{}[\]()]|,/gu,
    ),
  ).reduce(
    (acc, m) => {
      if (m[0].length > 1) return acc;
      if ("{[(".includes(m[0])) return { ...acc, depth: acc.depth + 1 };
      if ("}])".includes(m[0])) return { ...acc, depth: acc.depth - 1 };
      return acc.depth === 0
        ? {
            ...acc,
            parts: [...acc.parts, inner.slice(acc.from, m.index)],
            from: m.index + 1,
          }
        : acc;
    },
    { depth: 0, parts: [], from: 0 },
  );
  return [...parts.parts, inner.slice(parts.from)]
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => /^(\.\.\.)|^["']?(\w+)["']?\s*(?::|$)/u.exec(part))
    .map((m) => (m?.[1] ? "..." : (m?.[2] ?? "?")));
};

// The `{...}` literal that opens at the first `{` at or after `from`.
const literalFrom = (code, from) => {
  const open = code.indexOf("{", from);
  const range = objectRanges(code).find(([start]) => start === open);
  return range ? code.slice(range[0], range[1]) : "";
};

// The fields the sync writes, by document type: the members of the document interfaces `upsertPlayer` and
// `upsertStaff` take, the literal `upsertTeam` builds, and the literals of every `.set({...})` (the
// archive flag and the portrait). A key the sync writes to a document it did not name is not read.
const syncWrites = (mutationCode) => {
  const code = stripComments(mutationCode);
  const members = (name) => {
    const at = code.indexOf(`export interface ${name} {`);
    return at < 0
      ? []
      : Array.from(
          literalFrom(code, at).matchAll(/^\s*(\w+)\??:/gmu),
          (m) => m[1],
        );
  };
  // The literal `upsertPlayer` and `upsertStaff` hand to the generic `upsert`, which `.set`s whatever it
  // gets: a key there is written whether or not the document interface declares it.
  const payload = (type) => {
    const at = code.indexOf(`upsert("${type}"`);
    return at < 0 ? [] : topLevelKeys(literalFrom(code, at));
  };
  const shared = Array.from(code.matchAll(/\.set\(\s*\{/gu)).flatMap((m) =>
    topLevelKeys(literalFrom(code, m.index)),
  );
  const psdFields = code.search(/const psdFields = \{/u);
  return {
    "player.ts": [
      ...members("SanityPlayerDoc"),
      ...payload("player"),
      ...shared,
    ],
    "staffMember.ts": [
      ...members("SanityStaffDoc"),
      ...payload("staffMember"),
      ...shared,
    ],
    // The portrait literals are a member's: a team has no portrait.
    "team.ts": psdFields < 0 ? [] : topLevelKeys(literalFrom(code, psdFields)),
  };
};

// A field the sync writes is read-only in the Studio (R58 holds that something writes it; this holds the
// other direction: nothing the sync writes is an editor's). One field is both: a team's `staff` is
// PSD's membership and the editor's order, and the sync keeps that order (#2892).
const SYNC_AND_EDITOR_FIELDS = { "team.ts": ["staff"] };

const syncWriteBreaks = ({ written, schemas, allowed }) =>
  Object.entries(written).flatMap(([file, fields]) => {
    const readOnly = readOnlyFields(schemas[file] ?? "");
    return [...new Set(fields)]
      .filter(
        (field) =>
          !readOnly.includes(field) && !(allowed[file] ?? []).includes(field),
      )
      .map(
        (field) => `${file}: the sync writes ${field}, which is not read-only`,
      );
  });

// The `readOnly` arrow function of the field called `name`: the field's own object is found first (the smallest
// object literal that holds its `name`), so a field with no callback never borrows the next field's.
const readOnlyCallback = (code, name) => {
  const at = code.search(new RegExp(`name:\\s*'${name}'`, "u"));
  const [open, close] = objectRanges(code)
    .filter(([start, end]) => start < at && at < end)
    .sort((x, y) => x[1] - x[0] - (y[1] - y[0]))[0] ?? [0, 0];
  const own = code.slice(open, close);
  return (
    /readOnly:\s*(\(\{document\}\)\s*=>[^,\n]+(?:\([^)]*\))?[^,\n]*?)(?:,|\s*\}$)/u.exec(
      own,
    )?.[1] ?? null
  );
};

describe("R155 the PSD sync writes PSD-owned fields only", () => {
  const mutation = `export interface SanityPlayerDoc {
  psdId: string;
  firstName: string | null;
  bio: string | null; // an editorial field
}
export interface SanityStaffDoc {
  psdId: string;
}
const x = tx.patch(id, (p) => p.set({ archived: true }));
const live = {
  upsertPlayer: (doc) =>
    upsert("player", doc.psdId, { psdId: doc.psdId, notes: null }),
};
const psdFields = { psdId: doc.psdId, ...(a ? { tagline: 1 } : {}), players: [{ _key: id }], staff };`;

  it("reads the written fields of each document, and a spread as a key of its own", () => {
    assert.deepEqual(
      topLevelKeys("{ a, b: { c: 1 }, 'd': [1, 2], ...e, f: g(1, 2) }"),
      ["a", "b", "d", "...", "f"],
    );
    assert.deepEqual(syncWrites(mutation), {
      "player.ts": ["psdId", "firstName", "bio", "psdId", "notes", "archived"],
      "staffMember.ts": ["psdId", "archived"],
      "team.ts": ["psdId", "...", "players", "staff"],
    });
  });

  it("reports a written field that is not read-only, and a field the sync and an editor both own", () => {
    const schemas = {
      "player.ts":
        "defineField({name: 'psdId', readOnly: true}), defineField({name: 'firstName', readOnly: true}), defineField({name: 'archived', readOnly: true}), defineField({name: 'bio'})",
      "staffMember.ts":
        "defineField({name: 'psdId', readOnly: true}), defineField({name: 'archived', readOnly: true})",
      "team.ts":
        "defineField({name: 'psdId', readOnly: true}), defineField({name: 'players', readOnly: true}), defineField({name: 'archived', readOnly: true}), defineField({name: 'staff'})",
    };
    assert.deepEqual(
      syncWriteBreaks({ written: syncWrites(mutation), schemas, allowed: {} }),
      [
        "player.ts: the sync writes bio, which is not read-only",
        "player.ts: the sync writes notes, which is not read-only",
        "team.ts: the sync writes ..., which is not read-only",
        "team.ts: the sync writes staff, which is not read-only",
      ],
    );
    assert.deepEqual(
      syncWriteBreaks({
        written: { "team.ts": ["psdId", "staff"] },
        schemas,
        allowed: SYNC_AND_EDITOR_FIELDS,
      }),
      [],
    );
  });

  it("counts a read-only function as read-only, and still reports a field with no readOnly key", () => {
    const written = { "staffMember.ts": ["firstName"] };
    const conditional =
      "defineField({name: 'firstName', readOnly: ({document}) => Boolean(document?.psdId), validation: (r) => r.required()})";
    assert.deepEqual(
      syncWriteBreaks({
        written,
        schemas: { "staffMember.ts": conditional },
        allowed: {},
      }),
      [],
    );
    assert.deepEqual(
      syncWriteBreaks({
        written,
        schemas: { "staffMember.ts": "defineField({name: 'firstName'})" },
        allowed: {},
      }),
      ["staffMember.ts: the sync writes firstName, which is not read-only"],
    );
  });

  it("reads the readOnly callback of the named field only, never one of the field below", () => {
    const code =
      "defineField({name: 'a', type: 'string', validation: (r) => r.required()}),\n" +
      "defineField({name: 'b', readOnly: ({document}) => Boolean(document?.psdId), description: 'x'}),";
    assert.equal(readOnlyCallback(code, "a"), null);
    assert.equal(
      readOnlyCallback(code, "b"),
      "({document}) => Boolean(document?.psdId)",
    );
  });

  it("a staff member's name is read-only while the document has a psdId, and editable without one", () => {
    const code = stripComments(read(`${SCHEMAS}/staffMember.ts`));
    ["firstName", "lastName"].forEach((name) => {
      const callback = readOnlyCallback(code, name);
      assert.ok(callback, `${name} has no readOnly function`);
      const readOnly = new Function(`return ${callback}`)();
      assert.equal(readOnly({ document: { psdId: "1234" } }), true);
      assert.equal(readOnly({ document: {} }), false);
      assert.equal(readOnly({ document: undefined }), false);
    });
  });

  it("every field the sync writes to a player, a staff member or a team is read-only in its schema", () => {
    const written = syncWrites(read("apps/api/src/sanity/mutation.ts"));
    assert.ok(
      Object.values(written).every((fields) => fields.length >= 6),
      `read ${JSON.stringify(written)}`,
    );
    const schemas = Object.fromEntries(
      Object.keys(written).map((file) => [file, read(`${SCHEMAS}/${file}`)]),
    );
    assert.deepEqual(
      syncWriteBreaks({ written, schemas, allowed: SYNC_AND_EDITOR_FIELDS }),
      [],
    );
  });
});

describe("R164 a GROQ query never filters straight after a dereference", () => {
  it("reports `->[` in a string, in every quote, and not in a comment or an arrow function", () => {
    const head = '*[_type=="team"]';
    const count = (code) => groqBreaks("a.ts", code).length;
    assert.equal(
      count(`const q = "${head}{players[]->[defined(psdImage)]}"`),
      1,
    );
    assert.equal(count(`const q = groq\`${head}{players[]->[active]}\``), 1);
    assert.equal(count(`const q = '${head}{a[]-> [x]}'`), 1);
    assert.equal(count(`const q = "${head}{players[]->{name, img}}"`), 0);
    assert.equal(count(`const q = "${head}{author->name}"`), 0);
    assert.equal(
      count(`// players[]->[x]\nconst q = "${head}"; const f = (a) =>[a]`),
      0,
    );
    // Without a `head` the string is still read: a fragment filters nothing too.
    assert.equal(count('const q = "count(players[]->[defined(psdImage)])"'), 1);
  });

  it("no GROQ string of the repo filters after a dereference", () => {
    const files = listTracked(repoRoot).filter(
      (file) =>
        /^(?:apps|packages|scripts\/sanity-ops)\//u.test(file) &&
        /\.(?:tsx?|mjs)$/u.test(file) &&
        !/\.test\.[cm]?[jt]sx?$/u.test(file),
    );
    assert.ok(files.length > 500, `read ${files.length} files`);
    assert.deepEqual(
      files.flatMap((file) => groqBreaks(file, read(file))),
      [],
    );
  });
});

describe("R174 every schema, validator and preview file is exported by name from the schema barrel, and every schema is in schemaTypes", () => {
  const barrel = [
    "export {thing} from './thing'",
    "export {validateThing, type ThingContext} from './validation/thing'",
    "export type {Other} from './validation/other'",
    "import {thing} from './thing'",
    "export const schemaTypes = [",
    "  thing,",
    "]",
  ].join("\n");
  const schemaFiles = {
    "thing.ts": "export const thing = defineType({name: 'thing'})",
  };
  const helperFiles = {
    "validation/thing.ts":
      "export const validateThing = () => 1\nexport interface ThingContext {}",
    "validation/other.ts": "export type Other = string",
  };

  it("reports a schema that is not exported or not in schemaTypes, and a helper name the barrel lacks", () => {
    assert.deepEqual(barrelBreaks({ barrel, schemaFiles, helperFiles }), []);
    assert.deepEqual(
      barrelBreaks({
        barrel: barrel.replace("  thing,\n", ""),
        schemaFiles,
        helperFiles,
      }),
      ["thing: not in schemaTypes"],
    );
    assert.deepEqual(
      barrelBreaks({
        barrel: barrel.replace("export {thing} from './thing'\n", ""),
        schemaFiles,
        helperFiles,
      }),
      ["thing: not exported by name from the barrel"],
    );
    assert.deepEqual(
      barrelBreaks({
        barrel,
        schemaFiles,
        helperFiles: {
          ...helperFiles,
          "preview/new-preview.ts": "export const newPreview = 1",
        },
      }),
      ["preview/new-preview: no name of it is exported from the barrel"],
    );
    // A name a file keeps to itself is fine while another of its names is exported.
    assert.deepEqual(
      barrelBreaks({
        barrel,
        schemaFiles,
        helperFiles: {
          ...helperFiles,
          "validation/thing.ts": `${helperFiles["validation/thing.ts"]}\nexport const second = 1`,
        },
      }),
      [],
    );
    // Only the defineType export is a schema; a second schema in one file is read too.
    assert.equal(
      barrelBreaks({
        barrel,
        schemaFiles: {
          "thing.ts": `${schemaFiles["thing.ts"]}\nexport const two = defineType({})`,
        },
        helperFiles,
      }).length,
      2,
    );
  });

  it("reads a commented-out export as no export, and a typed schema declaration as a schema", () => {
    assert.deepEqual(
      barrelBreaks({
        barrel: barrel.replace(
          "export {thing} from './thing'",
          "// export {thing} from './thing'",
        ),
        schemaFiles,
        helperFiles,
      }),
      ["thing: not exported by name from the barrel"],
    );
    assert.deepEqual(
      barrelBreaks({
        barrel: barrel.replace(
          "export {validateThing, type ThingContext} from './validation/thing'",
          "/* export {validateThing} from './validation/thing' */",
        ),
        schemaFiles,
        helperFiles,
      }),
      ["validation/thing: no name of it is exported from the barrel"],
    );
    assert.deepEqual(
      barrelBreaks({
        barrel,
        schemaFiles: {
          "typed.ts":
            "export const typed: SchemaTypeDefinition = defineType({})",
        },
        helperFiles,
      }),
      [
        "typed: not exported by name from the barrel",
        "typed: not in schemaTypes",
      ],
    );
  });

  it("every schema, validator and preview file of the package is in the barrel", () => {
    // Every `.ts` under the package source, in any sub-folder, tests and the barrel left out.
    const files = schemaSources()
      .filter((name) => name !== "index.ts")
      .map((name) => [name, read(`${SCHEMAS}/${name}`)]);
    const schemaFiles = Object.fromEntries(
      files.filter(([, code]) => /\bdefineType\(/u.test(code)),
    );
    const helperFiles = Object.fromEntries(
      files.filter(([name]) => /^(?:validation|preview)\//u.test(name)),
    );
    assert.ok(
      Object.keys(schemaFiles).length > 25,
      `read ${Object.keys(schemaFiles).length} schema files`,
    );
    assert.ok(
      Object.keys(helperFiles).length > 25,
      `read ${Object.keys(helperFiles).length} helper files`,
    );
    assert.deepEqual(
      barrelBreaks({
        barrel: read(`${SCHEMAS}/index.ts`),
        schemaFiles,
        helperFiles,
      }),
      [],
    );
  });
});

describe("R56 every migration with logic has a test", () => {
  const files = [
    { path: "a.ts", code: "export default 1" },
    {
      path: "a.test.ts",
      code: "import migration from './a'\nit('x', () => {})",
    },
  ];

  it("reports a migration with no test beside it and a test that does not import it", () => {
    assert.deepEqual(migrationTestBreaks(["a"], files), []);
    assert.deepEqual(migrationTestBreaks(["a", "b"], files), [
      "b: no b.test.ts",
    ]);
    assert.deepEqual(
      migrationTestBreaks(
        ["a"],
        [files[0], { path: "a.test.ts", code: "import other from './other'" }],
      ),
      ["a: a.test.ts does not import ./a"],
    );
    // An import named in a comment is no import.
    assert.deepEqual(
      migrationTestBreaks(
        ["a"],
        [files[0], { path: "a.test.ts", code: "// import m from './a'" }],
      ),
      ["a: a.test.ts does not import ./a"],
    );
    // A longer name is another module.
    assert.deepEqual(
      migrationTestBreaks(
        ["a"],
        [files[0], { path: "a.test.ts", code: "import m from './a-b'" }],
      ),
      ["a: a.test.ts does not import ./a"],
    );
    assert.deepEqual(
      migrationTestBreaks(
        ["a"],
        [files[0], { path: "a.test.ts", code: 'import {x} from "./a"' }],
      ),
      [],
    );

    // The text of an import in a string or an assertion is no import, and neither is a later string after an
    // import of another module.
    assert.deepEqual(
      migrationTestBreaks(
        ["a"],
        [
          files[0],
          { path: "a.test.ts", code: "expect(src).toContain(\"from './a'\")" },
        ],
      ),
      ["a: a.test.ts does not import ./a"],
    );
    assert.deepEqual(
      migrationTestBreaks(
        ["a"],
        [
          files[0],
          {
            path: "a.test.ts",
            code: "import {y} from './b'\nconst s = \"from './a'\"",
          },
        ],
      ),
      ["a: a.test.ts does not import ./a"],
    );
    // A wrapped import and the type-only form are still imports, in either quote style.
    assert.deepEqual(
      migrationTestBreaks(
        ["a"],
        [
          files[0],
          { path: "a.test.ts", code: "import type {\n  X,\n} from './a'" },
        ],
      ),
      [],
    );
    assert.deepEqual(
      migrationTestBreaks(
        ["a"],
        [
          files[0],
          { path: "a.test.ts", code: 'const x = 1\nimport m from "./a";' },
        ],
      ),
      [],
    );
  });

  it("every migration of the Studio package has a test that imports it", () => {
    const files = migrationFiles();
    const migrations = migrationNames(files);
    assert.ok(migrations.length > 10, `read ${migrations.length} migrations`);
    assert.deepEqual(migrationTestBreaks(migrations, files), []);
  });
});

describe("R57 both studios' structure.ts are identical and their sanity.config.ts stay in step", () => {
  const config = (dataset, origin, extra = "") =>
    `// "Voorbeeld" opens ${origin}\nconst Preview = createPreviewAction({webOrigin: '${origin}'})\nexport default defineConfig({\n  dataset: '${dataset}',\n${extra}})\n`;
  const production = {
    structure: "export const s = 1\n",
    config: config("production", "https://www.kcvvelewijt.be"),
  };

  it("reports a structure that differs and a config that differs beyond its dataset and origin", () => {
    // The dataset, the origin and the comments are the studio's own.
    assert.deepEqual(
      studioStepBreaks(production, {
        structure: production.structure,
        config: config("staging", "http://localhost:3000"),
      }),
      [],
    );
    assert.equal(
      studioStepBreaks(production, {
        structure: "export const s = 2\n",
        config: production.config,
      })[0],
      "structure.ts is not identical: line 1: `export const s = 1` against `export const s = 2`",
    );
    // An extra line in one config, a changed value other than the two, a changed key.
    assert.equal(
      studioStepBreaks(production, {
        structure: production.structure,
        config: config("staging", "x", "  title: 'Staging',\n"),
      }).length,
      1,
    );
    assert.equal(
      studioStepBreaks(
        { ...production, config: config("production", "x", "  title: 'A',\n") },
        {
          structure: production.structure,
          config: config("staging", "x", "  title: 'B',\n"),
        },
      ).length,
      1,
    );
    // A trailing line only one side has.
    assert.equal(
      studioStepBreaks(production, {
        structure: `${production.structure}export const t = 1\n`,
        config: production.config,
      }).length,
      1,
    );
    // Blanking the dataset must not blank a longer key: `datasetName` is no dataset, so each side holds none.
    assert.deepEqual(
      studioStepBreaks(
        { ...production, config: "datasetName: 'a'\n" },
        { structure: production.structure, config: "datasetName: 'b'\n" },
      ).filter((line) => line.includes("literals")),
      [
        "production sanity.config.ts holds 0 dataset literals, want 1",
        "production sanity.config.ts holds 0 webOrigin literals, want 1",
        "staging sanity.config.ts holds 0 dataset literals, want 1",
        "staging sanity.config.ts holds 0 webOrigin literals, want 1",
      ],
    );
    // A second dataset literal, in a client built beside the config, is no value this check may blank.
    const second = (dataset) =>
      config(
        dataset,
        "x",
        "  client: client.withConfig({dataset: 'production'}),\n",
      );
    assert.deepEqual(
      studioStepBreaks(
        { ...production, config: second("production") },
        { structure: production.structure, config: second("staging") },
      ),
      [
        "production sanity.config.ts holds 2 dataset literals, want 1",
        "staging sanity.config.ts holds 2 dataset literals, want 1",
      ],
    );
  });

  it("the two studio apps hold the same structure.ts and a sanity.config.ts that differs only in dataset and origin", () => {
    const [prod, stag] = STUDIO_APPS.map((dir) => ({
      structure: read(`${dir}/structure.ts`),
      config: read(`${dir}/sanity.config.ts`),
    }));
    assert.ok(prod.structure.length > 100, "read structure.ts");
    assert.ok(configLines(prod.config).length > 10, "read sanity.config.ts");
    assert.deepEqual(studioStepBreaks(prod, stag), []);
  });
});

describe("R173 the schema package has one file per document or object type", () => {
  const one = "export const thing = defineType({name: 'thing'})";

  it("reports a file with two types and a type exported under another name than its file", () => {
    assert.deepEqual(oneTypePerFileBreaks({ "thing.ts": one }), []);
    assert.deepEqual(
      oneTypePerFileBreaks({
        "blocks/thing.ts": one,
      }),
      [],
    );
    assert.deepEqual(
      oneTypePerFileBreaks({
        "thing.ts": `${one}\nexport const other = defineType({name: 'other'})`,
      }),
      ["thing.ts: 2 types in one file, want one"],
    );
    assert.deepEqual(
      oneTypePerFileBreaks({
        "thing.ts": "export const other = defineType({name: 'thing'})",
      }),
      ["thing.ts: its type is exported as other, want thing"],
    );
    // A typed declaration is still the type of the file.
    assert.deepEqual(
      oneTypePerFileBreaks({
        "thing.ts": "export const thing: Def = defineType({name: 'thing'})",
      }),
      [],
    );
    // A `defineType` in a comment is not a type.
    assert.deepEqual(
      oneTypePerFileBreaks({
        "thing.ts": `// defineType(x)\n${one}`,
      }),
      [],
    );
    // A schema file is picked by a `defineType(` in its code: a helper that names one in a comment is no schema.
    assert.equal(
      definesType("// see defineType(x)\nexport const helper = 1"),
      false,
    );
    assert.equal(
      definesType("/* defineType(x) */\nexport const helper = 1"),
      false,
    );
    assert.equal(definesType(one), true);
    // A type kept in a variable is read too.
    assert.deepEqual(
      oneTypePerFileBreaks({
        "thing.ts": `${one}\nconst hidden = defineType({name: 'hidden'})`,
      }),
      ["thing.ts: 2 types in one file, want one"],
    );
  });

  it("every schema file of the package holds one type, named like the file", () => {
    const schemaFiles = Object.fromEntries(
      schemaSources()
        .map((name) => [name, read(`${SCHEMAS}/${name}`)])
        .filter(([, code]) => definesType(code)),
    );
    assert.ok(
      Object.keys(schemaFiles).length > 25,
      `read ${Object.keys(schemaFiles).length} schema files`,
    );
    assert.deepEqual(oneTypePerFileBreaks(schemaFiles), []);
  });
});

describe("R225 no three, no @react-three, and d3-org-chart stays retired", () => {
  it("reports a banned dependency in every section, a YAML key and an import", () => {
    assert.deepEqual(
      bannedDependencies({ dependencies: { three: "1", react: "1" } }),
      ["three"],
    );
    assert.deepEqual(
      bannedDependencies({ devDependencies: { "@react-three/fiber": "1" } }),
      ["@react-three/fiber"],
    );
    assert.deepEqual(
      bannedDependencies({ peerDependencies: { "d3-org-chart": "1" } }),
      ["d3-org-chart"],
    );
    assert.deepEqual(
      bannedDependencies({ optionalDependencies: { three: "1" } }),
      ["three"],
    );
    assert.deepEqual(
      bannedDependencies({
        dependencies: { "three-stdlib": "1", "@threejs/x": "1", d3: "1" },
      }),
      [],
    );
    assert.deepEqual(
      bannedYamlKeys(
        'catalog:\n  "three": 1\n  "@react-three/drei": 2\n  d3-org-chart: 3\noverrides:\n  "three@<1": "2"\n',
      ),
      ["three", "@react-three/drei", "d3-org-chart", "three"],
    );
    assert.deepEqual(bannedYamlKeys('catalog:\n  "three-stdlib": 1\n'), []);
    // A side-effect import loads the package too; the package root is read, so three-stdlib stays fine.
    assert.deepEqual(
      bannedImports('import "three";\nimport"@react-three/fiber/native"'),
      ["three", "@react-three/fiber"],
    );
    assert.deepEqual(bannedImports('import "three-stdlib";'), []);
    assert.deepEqual(
      bannedImports(
        'import * as T from "three";\nimport {a} from "@react-three/fiber/native";\nconst x = await import("d3-org-chart");\nconst y = require("three")',
      ),
      ["three", "@react-three/fiber", "d3-org-chart", "three"],
    );
    assert.deepEqual(
      bannedImports('// import "three"\nimport a from "three-stdlib";'),
      [],
    );
  });

  it("no manifest, workspace file or import of the repo names them", () => {
    const tracked = listTracked(repoRoot);
    const manifests = tracked.filter((file) =>
      /(?:^|\/)package\.json$/u.test(file),
    );
    assert.ok(manifests.length >= 8, `read ${manifests.length} manifests`);
    assert.deepEqual(
      manifests.flatMap((file) =>
        bannedDependencies(JSON.parse(read(file))).map(
          (name) => `${file}: ${name}`,
        ),
      ),
      [],
    );
    assert.deepEqual(bannedYamlKeys(read("pnpm-workspace.yaml")), []);
    const sources = tracked.filter(
      (file) =>
        /\.(?:tsx?|mjs)$/u.test(file) &&
        !file.endsWith("check-code-rules.test.mjs"),
    );
    assert.ok(sources.length > 1000, `read ${sources.length} sources`);
    assert.deepEqual(
      sources.flatMap((file) =>
        bannedImports(read(file)).map((name) => `${file}: ${name}`),
      ),
      [],
    );
  });
});

// --- R201, the part that runs on a docs-only change -------------------------------------------------
// `apps/web/src/app/__tests__/route-rules.test.ts` checks every page rendered from a PSD id against the
// firewall regex of `docs/agents/vercel-firewall.md`, but CI skips the web tests for a change of
// Markdown only. This test runs always: the documented regex still covers the two PSD segments the
// doc names ("Why these two paths").

const firewallRegex = (doc) => {
  const source = /matches regex\s*→\s*`([^`]+)`/u.exec(doc)?.[1];
  // Inside a Markdown table cell a pipe is written `\|`.
  return source ? new RegExp(source.replace(/\\\|/gu, "|"), "u") : null;
};
const PSD_SEGMENT_URLS = ["/tegenstander/1/", "/wedstrijd/1/"];

describe("R201 the documented firewall regex still covers the PSD segments", () => {
  it("reports a regex that drops a PSD segment and a doc with no regex", () => {
    const cell = (inner) =>
      `| If | Request Path → matches regex → \`${inner}\` |`;
    const covers = (doc) =>
      PSD_SEGMENT_URLS.every((url) => firewallRegex(doc)?.test(url));
    assert.equal(covers(cell("^/(tegenstander\\|wedstrijd)/")), true);
    assert.equal(covers(cell("^/(wedstrijd)/")), false);
    assert.equal(covers(cell("^/(tegenstander\\|ploegen)/")), false);
    assert.equal(covers("no rule here"), false);
  });

  it("the regex of the firewall doc matches /tegenstander/ and /wedstrijd/", () => {
    const rule = firewallRegex(read("docs/agents/vercel-firewall.md"));
    assert.ok(rule, "the doc names no regex");
    assert.deepEqual(
      PSD_SEGMENT_URLS.filter((url) => !rule.test(url)),
      [],
    );
  });
});

describe("R01 no inline lint directive in any workspace", () => {
  it("reports a directive comment and ignores a mention or a string", () => {
    assert.equal(inlineDirectives("// eslint-disable-next-line x").length, 1);
    assert.equal(inlineDirectives("a(); // eslint-disable-line x").length, 1);
    assert.equal(inlineDirectives("/* eslint-disable */").length, 1);
    assert.equal(inlineDirectives("/*eslint-enable*/").length, 1);
    assert.equal(
      inlineDirectives("{/* eslint-disable-next-line x */}").length,
      1,
    );
    assert.equal(inlineDirectives("/* eslint eqeqeq: 'off' */").length, 1);
    assert.equal(inlineDirectives("/* global foo */").length, 1);
    assert.equal(inlineDirectives("/* exported foo */").length, 1);
    assert.deepEqual(
      inlineDirectives("// the eslint-disable word, quoted"),
      [],
    );
    assert.deepEqual(inlineDirectives("// global rate limit"), []);
    assert.deepEqual(inlineDirectives("/**\n * global limit\n */"), []);
    assert.deepEqual(
      inlineDirectives('const a = "// eslint-disable-line";'),
      [],
    );
    assert.deepEqual(inlineDirectives("const a = `/* eslint-disable */`;"), []);
  });

  it("tells a config that refuses directives everywhere from one that scopes it", async () => {
    const sample = "scripts/check-doc-paths.mjs";
    assert.equal(
      await inlineConfigRefused(".", sample, [
        { linterOptions: { noInlineConfig: true } },
      ]),
      true,
    );
    assert.equal(
      await inlineConfigRefused(".", sample, [
        { linterOptions: { noInlineConfig: false } },
      ]),
      false,
    );
    assert.equal(
      await inlineConfigRefused(".", sample, [
        { files: ["**/*.test.mjs"], linterOptions: { noInlineConfig: true } },
      ]),
      false,
    );
    assert.equal(await inlineConfigRefused(".", sample, [{}]), false);
  });

  const files = listTracked(repoRoot);
  const configs = files.filter((file) =>
    /(^|\/)eslint\.config\.mjs$/u.test(file),
  );

  it("the scan reads the ESLint configs and the linted sources", () => {
    assert.equal(configs.length, 8);
    assert.ok(files.filter((file) => LINTED_FILE.test(file)).length > 1000);
  });

  it("ESLint computes noInlineConfig true for a source file and a test file of every workspace", async () => {
    const samples = configs.flatMap((config) => {
      const dir = path.dirname(config);
      const own = files.filter(
        (file) =>
          file.startsWith(`${dir}/`) &&
          /\.(?:[cm]?[jt]s|[jt]sx)$/u.test(file) &&
          !GENERATED.includes(file) &&
          !file.endsWith("eslint.config.mjs"),
      );
      const isTest = (file) => /\.(?:test|spec)\./u.test(file);
      return [own.find((file) => !isTest(file)), own.find(isTest)]
        .filter(Boolean)
        .map((file) => ({ dir, file }));
    });
    assert.ok(samples.length >= configs.length);
    const loose = [];
    for (const { dir, file } of samples) {
      if (!(await inlineConfigRefused(dir, file))) loose.push(file);
    }
    assert.deepEqual(loose, []);
  });

  it("no tracked source file holds an eslint-disable, eslint-enable, eslint or global directive", () => {
    assert.deepEqual(
      files
        .filter((file) => LINTED_FILE.test(file) && !GENERATED.includes(file))
        .flatMap((file) =>
          inlineDirectives(read(file)).map(
            (directive) => `${file}: ${directive.split("\n")[0]}`,
          ),
        ),
      [],
    );
  });
});
