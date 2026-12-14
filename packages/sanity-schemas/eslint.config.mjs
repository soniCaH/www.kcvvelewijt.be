import studio from "@sanity/eslint-config-studio";
import { builtinRules } from "eslint/use-at-your-own-risk";
import {
  NO_EMOJI_PLUGIN_RULES,
  noEmojiConfig,
} from "../../scripts/no-emoji-rule.mjs";
import {
  SANITY_SCHEMA_PLUGIN_RULES,
  sanitySchemaRulesConfig,
} from "../../scripts/sanity-schema-rules.mjs";

// `no-restricted-syntax` registered under its own rule ID (as apps/web does),
// so a later config block can never replace this rule's options (#3717).
const kcvvPlugin = {
  rules: {
    "no-let": builtinRules.get("no-restricted-syntax"),
    // R73: no emoji as an icon (#4000); the rule is in `scripts/no-emoji-rule.mjs`.
    ...NO_EMOJI_PLUGIN_RULES,
    // R32, R123 and R34 (#4000): the rules are in `scripts/sanity-schema-rules.mjs`.
    ...SANITY_SCHEMA_PLUGIN_RULES,
    "no-default-function": builtinRules.get("no-restricted-syntax"),
    // A staff function is a "role", never a "position" (R112, #3970).
    "no-staff-position-field": builtinRules.get("no-restricted-syntax"),
    // The zero-break prose rules of the Sanity packages (#3971). One id each.
    "no-mutating-validator": builtinRules.get("no-restricted-syntax"),
    "no-default-export-in-barrel": builtinRules.get("no-restricted-syntax"),
    "no-guidance-abstraction": builtinRules.get("no-restricted-syntax"),
    "no-guidance-file": builtinRules.get("no-restricted-syntax"),
    "no-react-import": builtinRules.get("no-restricted-imports"),
    "no-tsx-file": builtinRules.get("no-restricted-syntax"),
    "field-name-camel-case": builtinRules.get("no-restricted-syntax"),
    "no-generic-image-field": builtinRules.get("no-restricted-syntax"),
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

// R28 (packages/sanity-schemas/README.md): the schema package stays React-free. Presentation grafts
// (custom inputs, preview components) live in `@kcvv/sanity-studio`. `@sanity/icons` stays: an icon
// is a decorator, not a component this package renders.
const REACT_MESSAGE =
  "The schema package stays React-free: custom inputs and preview components live in `@kcvv/sanity-studio` (packages/sanity-schemas/README.md). Rule: #3971.";
const REACT_IMPORTS = {
  paths: ["react", "react-dom", "@sanity/ui"].map((name) => ({
    name,
    message: REACT_MESSAGE,
  })),
  patterns: [
    {
      group: ["react/*", "react-dom/*", "@sanity/ui/*"],
      message: REACT_MESSAGE,
    },
  ],
};

// R108 (docs/domain-reference.md): a Sanity field name is `camelCase`: a lowercase first letter,
// then letters and digits. Read on `defineField({ name })` and on the inline `fields: [{ name }]`
// of an object type.
const NOT_CAMEL_CASE = "/^(?![a-z][a-zA-Z0-9]*$)/";
// A key is written `name` or `"name"`: both are read.
const key = (word) => `:matches([key.name="${word}"], [key.value="${word}"])`;
const FIELD_NAME_SELECTORS = [
  `CallExpression[callee.name="defineField"] > ObjectExpression > Property${key("name")} > Literal[value=${NOT_CAMEL_CASE}]`,
  `Property${key("fields")} > ArrayExpression > ObjectExpression > Property${key("name")} > Literal[value=${NOT_CAMEL_CASE}]`,
].map((selector) => ({
  selector,
  message:
    "A Sanity field name is `camelCase`: a lowercase first letter, then letters and digits, no `_` or `-` (docs/domain-reference.md → Naming Conventions). Rule: #3971.",
}));

// R33 (#4001): an image field name says what the picture is, never a generic one.
const GENERIC_IMAGE_NAME = "/^(image|mainImage|picture|img)$/";
// This esquery has no `:has(> …)`, so the `type` key is matched as a sibling, in either order.
const IMAGE_TYPE = `Property${key("type")}[value.value="image"]`;
const GENERIC_NAME = `Property${key("name")}[value.value=${GENERIC_IMAGE_NAME}]`;
const GENERIC_IMAGE_FIELD_SELECTORS = [
  'CallExpression[callee.name="defineField"] > ObjectExpression',
  `Property${key("fields")} > ArrayExpression > ObjectExpression`,
]
  .flatMap((field) => [
    `${field} > ${IMAGE_TYPE} ~ ${GENERIC_NAME}`,
    `${field} > ${GENERIC_NAME} ~ ${IMAGE_TYPE}`,
  ])
  .map((selector) => ({
    selector,
    message:
      "An image field name says what the picture is (`coverImage`, `bannerImage`, ...), never `image`, `mainImage`, `picture` or `img` (packages/sanity-schemas/CLAUDE.md → image fields). Rule: #4001.",
  }));

// Twin of the other Sanity package's eslint.config.mjs (sanity-studio ↔ sanity-schemas) — change both.
export default [
  ...studio,
  // R01 (docs/agents/prose-rules-ledger.md): no `eslint-disable` or other inline directive; fix the
  // site. ESLint only warns on a leftover one, so `scripts/check-code-rules.test.mjs` holds it red.
  { linterOptions: { noInlineConfig: true } },
  // R73: no emoji as an icon, in any string, template text or JSX text (#4000). Tests are free.
  noEmojiConfig({ kcvv: kcvvPlugin }),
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
    // R112: a staff function is a "role": "position" is for players only (GLOSSARY.md → Role).
    // Proven on a bad sample in `apps/web/test/lint/code-shape-rules.test.ts`.
    files: ["src/staffMember.ts", "src/organigramNode.ts"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-staff-position-field": [
        "error",
        {
          selector: 'Property[key.name="name"] > Literal[value=/^position/]',
          message:
            'A staff function is a "role": a field named `position*` on a staff schema is wrong — "position" is for players only (GLOSSARY.md → Role, docs/domain-reference.md). Rule: #3970.',
        },
      ],
    },
  },
  {
    // R28: no React in the schema package.
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-react-import": ["error", REACT_IMPORTS],
    },
  },
  {
    // R28: JSX needs no `react` import, so a `.tsx` file is the other way React gets in. ESLint has no
    // rule on a file name, so such a file is one whose `Program` is red.
    files: ["**/*.tsx"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-tsx-file": [
        "error",
        {
          selector: "Program",
          message: REACT_MESSAGE,
        },
      ],
    },
  },
  {
    // R108: the schema definitions.
    files: ["src/**/*.ts"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/field-name-camel-case": ["error", ...FIELD_NAME_SELECTORS],
      "kcvv/no-generic-image-field": [
        "error",
        ...GENERIC_IMAGE_FIELD_SELECTORS,
      ],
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
  // R32, R123 and R34: what a schema says about its validation and its preview (#4000). Source only:
  // a test builds fixture schemas.
  sanitySchemaRulesConfig({ kcvv: kcvvPlugin, ignores: NOT_SOURCE }),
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
