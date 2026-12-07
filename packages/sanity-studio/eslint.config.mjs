import studio from "@sanity/eslint-config-studio";
import { builtinRules } from "eslint/use-at-your-own-risk";
import { EMOJI_FREE, NO_EMOJI } from "../../scripts/no-emoji-rule.mjs";
import {
  ERROR_STARTS_WITH_VERPLICHT,
  PREPARE_AT_MOST_THREE_STATEMENTS,
  REQUIRED_NEEDS_MESSAGE,
} from "../../scripts/sanity-schema-rules.mjs";
import { noMockOwnModule } from "../../scripts/no-mock-own-module.mjs";

// `no-restricted-syntax` registered under its own rule ID (as apps/web does),
// so a later config block can never replace this rule's options (#3717).
const kcvvPlugin = {
  rules: {
    "no-let": builtinRules.get("no-restricted-syntax"),
    // R73: no emoji as an icon (#4000); the selectors are in `scripts/no-emoji-rule.mjs`.
    "no-emoji": builtinRules.get("no-restricted-syntax"),
    // R32, R123 and R34: selectors in `scripts/sanity-schema-rules.mjs` (#4000).
    "required-needs-message": builtinRules.get("no-restricted-syntax"),
    "error-starts-with-verplicht": builtinRules.get("no-restricted-syntax"),
    "prepare-at-most-three-statements": builtinRules.get(
      "no-restricted-syntax",
    ),
    "no-mock-own-module": noMockOwnModule,
    "no-default-function": builtinRules.get("no-restricted-syntax"),
    // The zero-break prose rules of the Sanity packages (#3971). One id each.
    "no-mutating-validator": builtinRules.get("no-restricted-syntax"),
    "no-default-export-in-barrel": builtinRules.get("no-restricted-syntax"),
    "no-guidance-abstraction": builtinRules.get("no-restricted-syntax"),
    "no-guidance-file": builtinRules.get("no-restricted-syntax"),
    "no-define-schema-outside-schemas": builtinRules.get(
      "no-restricted-imports",
    ),
  },
};

// R31 (packages/sanity-schemas/CLAUDE.md): a validator never changes anything. It may be async only
// to read the dataset (`context.getClient().fetch(...)`): a write through a client, or a raw
// `fetch(...)` to somewhere else, runs on every keystroke of every editor and is red here.
// A write is a mutating method called on a client chain: a `getClient(...)` call or a `client` /
// `*Client` name somewhere in the receiver, so `Object.create(null)` and `seen.delete(key)` pass.
// shortcut: a client held in a variable with another name (`const c = ctx.getClient(); c.delete(id)`)
// is not seen; widen the name pattern when a validator starts doing that.
const VALIDATOR_MESSAGE =
  "A validator never changes anything: no write through a client (`create`, `patch`, `commit`, `delete`, `transaction`) and no raw `fetch(...)`. It may be async only to read the dataset with `getClient().fetch(...)` (packages/sanity-schemas/CLAUDE.md). Rule: #3971.";
const CLIENT_WRITE =
  'CallExpression[callee.property.name=/^(?:create|createOrReplace|createIfNotExists|patch|commit|delete|transaction|mutate)$/] > MemberExpression.callee :matches(CallExpression[callee.property.name="getClient"], CallExpression[callee.name="getClient"], Identifier[name=/^(?:client|\\w+Client)$/])';
const RAW_FETCH = [
  'CallExpression[callee.name="fetch"]',
  'CallExpression[callee.object.name=/^(?:globalThis|window|self)$/][callee.property.name="fetch"]',
];
const VALIDATOR_BODIES = [
  'CallExpression[callee.property.name="custom"] > :function',
  'Property[key.name="validation"] > :function',
];
// Every file of `src/validation/` is a validator; elsewhere a validator is the function handed to
// `.custom(...)` or the `validation:` function of a field, wherever the schema file puts it.
const VALIDATOR_FOLDER_SELECTORS = [CLIENT_WRITE, ...RAW_FETCH].map(
  (selector) => ({ selector, message: VALIDATOR_MESSAGE }),
);
const VALIDATOR_INLINE_SELECTORS = VALIDATOR_BODIES.flatMap((body) =>
  [CLIENT_WRITE, ...RAW_FETCH].map((selector) => ({
    selector: `${body} ${selector}`,
    message: VALIDATOR_MESSAGE,
  })),
);

// R35 (packages/sanity-studio/CLAUDE.md): a barrel exports by name. `export { default as X } from`
// re-exports a default as a name and passes; `export default`, `export { x as default }` and
// `export * as default from` are red.
const BARREL_MESSAGE =
  "A barrel has no default export: export by name (packages/sanity-studio/CLAUDE.md). Rule: #3971.";
const BARREL_SELECTORS = [
  "ExportDefaultDeclaration",
  'ExportSpecifier[exported.name="default"]',
  'ExportSpecifier[exported.value="default"]',
  'ExportAllDeclaration[exported.name="default"]',
  'ExportAllDeclaration[exported.value="default"]',
].map((selector) => ({ selector, message: BARREL_MESSAGE }));

// R122 (packages/sanity-schemas/CLAUDE.md): guidance is inline `description` and `.error(...)` copy.
// No `withPlaceholder`, no `sectionIntro`, no `*-guidance` module (imported, re-exported or a file).
const GUIDANCE_MESSAGE =
  "No guidance abstraction (`withPlaceholder`, `sectionIntro`, `*-guidance.ts`): guidance is inline `description` and `.error(...)` copy (packages/sanity-schemas/CLAUDE.md). Rule: #3971.";
const GUIDANCE_MODULE = "-guidance(?:\\.[cm]?[jt]sx?)?$";
const GUIDANCE_SELECTORS = [
  "Identifier[name=/^(?:withPlaceholder|sectionIntro)$/]",
  `ImportDeclaration[source.value=/${GUIDANCE_MODULE}/]`,
  `ExportNamedDeclaration[source.value=/${GUIDANCE_MODULE}/]`,
  `ExportAllDeclaration[source.value=/${GUIDANCE_MODULE}/]`,
].map((selector) => ({ selector, message: GUIDANCE_MESSAGE }));

// Test files build fixtures and fake clients: the rules below read source, not tests.
const NOT_SOURCE = ["**/*.test.ts", "**/*.test.tsx"];

// R27 (packages/sanity-studio/CLAUDE.md): schemas are defined in `packages/sanity-schemas` only.
// A test builds fixture types with them, so tests are left out.
const DEFINE_SCHEMA = {
  paths: ["sanity", "@sanity/types"].map((name) => ({
    name,
    importNames: ["defineType", "defineField"],
    message:
      "`defineType` / `defineField` live in `packages/sanity-schemas` only: this package grafts UI onto those schemas, it never defines one (packages/sanity-studio/CLAUDE.md). Rule: #3971.",
  })),
};

// Twin of the other Sanity package's eslint.config.mjs (sanity-studio ↔ sanity-schemas) — change both.
export default [
  ...studio,
  // R01 (docs/agents/prose-rules-ledger.md): no `eslint-disable` or other inline directive; fix the
  // site. ESLint only warns on a leftover one, so `scripts/check-code-rules.test.mjs` holds it red.
  { linterOptions: { noInlineConfig: true } },
  {
    // R73: no emoji as an icon, in any string, template text or JSX text (#4000). Tests are free.
    files: ["**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts}"],
    ignores: EMOJI_FREE,
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/no-emoji": ["error", ...NO_EMOJI] },
  },
  {
    // ponytail: pinned instead of "detect" — eslint-plugin-react's version
    // sniffer calls the `context.getFilename()` API that ESLint 10 removed.
    // Bump this when React majors; drop it when the plugin supports v10.
    settings: {
      react: {
        version: "19.2",
      },
    },
  },
  {
    files: ["**/*.ts?(x)"],
    rules: {
      "typescript/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
    },
  },
  {
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "no-nested-ternary": "error",
      // A test fakes an edge, never a module this repo owns (#3968): docs/agents/testing-ops.md.
      "kcvv/no-mock-own-module": "error",
      "kcvv/no-let": [
        "error",
        {
          selector: 'VariableDeclaration[kind="let"]',
          message:
            "No `let` — use `const` (a `let` + `try/catch` becomes a helper that returns; a counter becomes `reduce`/`map`). Rule: #3717.",
        },
      ],
    },
  },
  {
    // Arrow functions only: a `function` declaration becomes `const name = () => …` (#3867, rule: #3865).
    // `func-style` skips `export default function`, so that shape gets its own selector.
    rules: {
      "func-style": ["error", "expression"],
      "kcvv/no-default-function": [
        "error",
        {
          selector: "ExportDefaultDeclaration > FunctionDeclaration",
          message:
            "No `export default function` — write `const Name = () => …;` then `export default Name;`. Rule: #3865.",
        },
      ],
    },
  },
  {
    // R27: no schema definition in the studio package.
    files: ["src/**/*.{ts,tsx}"],
    ignores: NOT_SOURCE,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-define-schema-outside-schemas": ["error", DEFINE_SCHEMA],
    },
  },
  {
    // R31: a validator written inline in a schema or a Studio file.
    files: ["src/**/*.{ts,tsx}"],
    ignores: NOT_SOURCE,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-mutating-validator": ["error", ...VALIDATOR_INLINE_SELECTORS],
    },
  },
  {
    // R31: the validators of `src/validation/`, whole files (this block comes after the inline one,
    // so its options win there).
    files: ["src/validation/**/*.ts"],
    ignores: NOT_SOURCE,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-mutating-validator": ["error", ...VALIDATOR_FOLDER_SELECTORS],
    },
  },
  {
    // R32, R123 and R34: what a schema says about its validation and its preview (#4000). Source only:
    // a test builds fixture schemas. `src/preview/` is where a long `prepare` lives.
    files: ["src/**/*.{ts,tsx}"],
    ignores: NOT_SOURCE,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/required-needs-message": ["error", ...REQUIRED_NEEDS_MESSAGE],
      "kcvv/error-starts-with-verplicht": [
        "error",
        ...ERROR_STARTS_WITH_VERPLICHT,
      ],
      "kcvv/prepare-at-most-three-statements": [
        "error",
        ...PREPARE_AT_MOST_THREE_STATEMENTS,
      ],
    },
  },
  {
    // R35: a barrel is an `index.ts`.
    files: ["src/**/index.ts"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-default-export-in-barrel": ["error", ...BARREL_SELECTORS],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: NOT_SOURCE,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-guidance-abstraction": ["error", ...GUIDANCE_SELECTORS],
    },
  },
  {
    // R122: ESLint has no rule on a file name, so a `*-guidance.ts` file is one whose `Program` is red.
    files: ["src/**/*-guidance.{ts,tsx}"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-guidance-file": [
        "error",
        {
          selector: "Program",
          message: GUIDANCE_MESSAGE,
        },
      ],
    },
  },
];
