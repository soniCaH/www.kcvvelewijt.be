// Run with `pnpm test:doc-paths` (node:test, no dependencies).
//
// Prose rules that span workspaces, held by a script (#3972): R55 (a Studio migration has a facade
// in both studio folders, and a facade only re-exports), R58 (a `readOnly` field has a named
// writer), R164 (a GROQ query never filters straight after a dereference), R174 (every schema,
// validator and preview file is exported by name from the schema barrel, and every schema is in
// `schemaTypes`) and R225 (no `three`, no `@react-three`, `d3-org-chart` stays retired). Each rule is
// a pure check over file text, proven on a bad and a good sample, then run over the repo (and the
// scan has to read files, or it proves nothing).
//
// Gaps, one line each: R58 reads that a writer file names the field, not that it writes it; R164
// reads GROQ in string literals of `.ts`, `.tsx` and `.mjs` files only; R225 reads manifests and
// imports, not the lockfile.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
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
// `export default` of that import: nothing else.
const facadeCodeBreaks = (code) => {
  const statements = stripComments(code)
    .split(/;|\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  const imported =
    /^import\s*\{\s*([A-Za-z_$][\w$]*)\s*\}\s*from\s*['"]@kcvv\/sanity-studio\/migrations['"]$/u.exec(
      statements[0] ?? "",
    );
  const exported = /^export\s+default\s+([A-Za-z_$][\w$]*)$/u.exec(
    statements[1] ?? "",
  );
  const problems = [];
  if (!imported)
    problems.push(
      "first statement is not the one import from the migrations barrel",
    );
  if (!exported)
    problems.push("second statement is not `export default <the import>`");
  if (imported && exported && imported[1] !== exported[1]) {
    problems.push("the default export is not the imported name");
  }
  if (statements.length !== 2)
    problems.push(`${statements.length} statements, want 2`);
  return problems;
};

const facadeBreaks = ({ migrations, facades }) =>
  Object.entries(facades).flatMap(([folder, entries]) => [
    ...migrations
      .filter((name) => !(name in entries))
      .map((name) => `${folder}/${name}: no facade`),
    ...Object.keys(entries)
      .filter((name) => !migrations.includes(name))
      .map((name) => `${folder}/${name}: a facade of no migration`),
    ...Object.entries(entries).flatMap(([name, code]) =>
      code === null
        ? [`${folder}/${name}: no index.ts`]
        : facadeCodeBreaks(code).map((p) => `${folder}/${name}: ${p}`),
    ),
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
      return /\bname:\s*'([^']+)'/u.exec(own)?.[1] ?? "?";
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

// `export {a, b} from './x'` and `export type {T} from './x'`: module path -> exported names.
const barrelExports = (barrel) => {
  const byModule = new Map();
  for (const m of barrel.matchAll(
    /export\s+(?:type\s+)?\{([^}]*)\}\s*from\s*'\.\/([^']+)'/gu,
  )) {
    const names = m[1]
      .split(",")
      .map((item) =>
        item
          .trim()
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
    /export const schemaTypes\s*=\s*\[([\s\S]*?)\n\]/u.exec(barrel)?.[1] ?? "";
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
      /^export const ([A-Za-z_$][\w$]*)\s*=\s*defineType\(/gmu,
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
      /(?:from\s*|import\s*\(\s*|require\s*\(\s*)["']([^"']+)["']/gu,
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

  it("accepts the facade shape and reports every other shape", () => {
    assert.deepEqual(facadeCodeBreaks(good), []);
    assert.deepEqual(facadeCodeBreaks(good.replace(/\n$/u, ";\n")), []);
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

  it("reports a missing facade, a facade of no migration and a folder with no index.ts", () => {
    const folders = { a: { m1: good, m2: good }, b: { m1: good, m2: good } };
    assert.deepEqual(
      facadeBreaks({ migrations: ["m1", "m2"], facades: folders }),
      [],
    );
    assert.deepEqual(
      facadeBreaks({
        migrations: ["m1", "m2"],
        facades: { ...folders, b: { m1: good } },
      }),
      ["b/m2: no facade"],
    );
    assert.deepEqual(
      facadeBreaks({
        migrations: ["m1"],
        facades: { ...folders, a: { m1: good, gone: good }, b: { m1: good } },
      }),
      ["a/gone: a facade of no migration"],
    );
    assert.deepEqual(
      facadeBreaks({ migrations: ["m1"], facades: { a: { m1: null } } }),
      ["a/m1: no index.ts"],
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
    const files = readdirSync(path.join(repoRoot, MIGRATIONS))
      .filter((name) => name.endsWith(".ts"))
      .map((name) => ({ path: name, code: read(`${MIGRATIONS}/${name}`) }));
    const migrations = migrationNames(files);
    assert.ok(migrations.length > 10, `read ${migrations.length} migrations`);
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
    assert.deepEqual(facadeBreaks({ migrations, facades }), []);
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

  it("every schema, validator and preview file of the package is in the barrel", () => {
    const folder = (dir) =>
      readdirSync(path.join(repoRoot, SCHEMAS, dir))
        .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
        .map((name) => [`${dir}/${name}`, read(`${SCHEMAS}/${dir}/${name}`)]);
    const schemaFiles = Object.fromEntries(
      [
        ...readdirSync(path.join(repoRoot, SCHEMAS))
          .filter(
            (name) =>
              name.endsWith(".ts") &&
              !name.endsWith(".test.ts") &&
              name !== "index.ts",
          )
          .map((name) => [name, read(`${SCHEMAS}/${name}`)]),
        ...folder("blocks"),
      ].filter(([, code]) => /\bdefineType\(/u.test(code)),
    );
    const helperFiles = Object.fromEntries([
      ...folder("validation"),
      ...folder("preview"),
    ]);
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
