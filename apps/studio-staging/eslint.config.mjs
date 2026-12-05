import studio from "@sanity/eslint-config-studio";
import { builtinRules } from "eslint/use-at-your-own-risk";
import { studioActionsSpreadPrev } from "../../scripts/studio-actions-spread-prev.mjs";

// `no-restricted-syntax` registered under its own rule ID (as apps/web does),
// so a later config block can never replace this rule's options (#3717).
const kcvvPlugin = {
  rules: {
    "no-let": builtinRules.get("no-restricted-syntax"),
    "no-default-function": builtinRules.get("no-restricted-syntax"),
    // The zero-break prose rules of the studio apps (#3971). One id each, so no block can replace one.
    "no-react-import": builtinRules.get("no-restricted-imports"),
    "no-tsx-file": builtinRules.get("no-restricted-syntax"),
    "no-define-schema-outside-schemas": builtinRules.get(
      "no-restricted-imports",
    ),
    "no-env-dataset": builtinRules.get("no-restricted-syntax"),
    "document-actions-spread-prev": studioActionsSpreadPrev,
    "preview-action-once-at-module-level": builtinRules.get(
      "no-restricted-syntax",
    ),
    "no-production-site": builtinRules.get("no-restricted-syntax"),
  },
};

// R119 (apps/studio/CLAUDE.md): a studio app composes `@kcvv/sanity-studio`, it holds no React. The
// components live in that package. No `react` or `@sanity/ui` import here, and no `.tsx` file.
const REACT_MESSAGE =
  "A studio app holds no React: components and inputs live in `@kcvv/sanity-studio`, this app only wires them together (apps/studio/CLAUDE.md). Rule: #3971.";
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

// R27 (apps/studio/CLAUDE.md): schemas are defined in `packages/sanity-schemas` only.
const DEFINE_SCHEMA = {
  paths: ["sanity", "@sanity/types"].map((name) => ({
    name,
    importNames: ["defineType", "defineField"],
    message:
      "`defineType` / `defineField` live in `packages/sanity-schemas` only: a studio app composes the schemas, it never defines one (apps/studio/CLAUDE.md). Rule: #3971.",
  })),
};

// R29 (apps/studio/CLAUDE.md): the dataset is a literal in `sanity.config.ts` and `sanity.cli.ts`.
// An untracked `.env.local` must not be able to bind the studio to the other dataset, so neither
// file reads `process.env` or `import.meta.env`, also through `globalThis.process` or a
// destructured `const { env } = process`. A `process` handed in through a function call is not seen.
const ENV_SELECTORS = [
  'MemberExpression[object.name="process"][property.name="env"]',
  'MemberExpression[object.name="process"][property.value="env"]',
  'VariableDeclarator[init.name="process"]',
  'MemberExpression[object.type="MetaProperty"][property.name="env"]',
  'MemberExpression[object.type="MetaProperty"][property.value="env"]',
  // `globalThis.process` (or `global`, `self`, `window`) is `process` by another name.
  'MemberExpression[object.name=/^(?:globalThis|global|self|window)$/][property.name="process"]',
].map((selector) => ({
  selector,
  message:
    "The dataset is hardcoded, never read from env: no `process.env` or `import.meta.env` in this file, so an untracked `.env.local` cannot rebind the studio (apps/studio/CLAUDE.md). Rule: #3971.",
}));

// R121 (packages/sanity-studio/CLAUDE.md): `createPreviewAction(...)` builds a component. Called inside
// the `actions` function it would remount on every call, so it runs once, at module level.
const PREVIEW_ACTION = 'CallExpression[callee.name="createPreviewAction"]';
const PREVIEW_ACTION_SELECTORS = [
  `:function ${PREVIEW_ACTION}`,
  `:function CallExpression[callee.property.name="createPreviewAction"]`,
  // A second call at module level: the first statement that holds one is the only one allowed.
  `Program > :matches(VariableDeclaration, ExpressionStatement, ExportNamedDeclaration, ExportDefaultDeclaration):has(${PREVIEW_ACTION}) ~ :matches(VariableDeclaration, ExpressionStatement, ExportNamedDeclaration, ExportDefaultDeclaration):has(${PREVIEW_ACTION})`,
  `VariableDeclarator:has(${PREVIEW_ACTION}) ~ VariableDeclarator:has(${PREVIEW_ACTION})`,
].map((selector) => ({
  selector,
  message:
    "`createPreviewAction(...)` is called once, at module level in `sanity.config.ts`: a call inside a function remounts the action on every render (packages/sanity-studio/CLAUDE.md). Rule: #3971.",
}));

// R30 (apps/studio-staging/CLAUDE.md): the staging studio never points at the production site. Its
// "Voorbeeld" origin is the web app run locally against the staging dataset.
const PRODUCTION_SITE = "(?<![\\w-])kcvvelewijt\\.be(?![\\w-])";
const PRODUCTION_SITE_SELECTORS = [
  `Literal[value=/${PRODUCTION_SITE}/]`,
  `TemplateElement[value.raw=/${PRODUCTION_SITE}/]`,
].map((selector) => ({
  selector,
  message:
    "The staging studio never points at the production site (`kcvvelewijt.be`): its origin is the web app run locally against the staging dataset (apps/studio-staging/CLAUDE.md). Rule: #3971.",
}));

export default [
  ...studio,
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
    // R119: no React in a studio app.
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-react-import": ["error", REACT_IMPORTS],
    },
  },
  {
    // R119: no `.tsx` file. ESLint has no rule on a file name, so a `.tsx` file is the thing that
    // cannot lint clean: its `Program` is red.
    files: ["**/*.tsx"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-tsx-file": [
        "error",
        {
          selector: "Program",
          message:
            "A studio app holds no `.tsx` file: components live in `@kcvv/sanity-studio` (apps/studio/CLAUDE.md). Rule: #3971.",
        },
      ],
    },
  },
  {
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-define-schema-outside-schemas": ["error", DEFINE_SCHEMA],
    },
  },
  {
    files: ["sanity.config.ts", "sanity.cli.ts"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-env-dataset": ["error", ...ENV_SELECTORS],
    },
  },
  {
    files: ["sanity.config.ts"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/document-actions-spread-prev": "error",
      "kcvv/preview-action-once-at-module-level": [
        "error",
        ...PREVIEW_ACTION_SELECTORS,
      ],
    },
  },
  {
    files: ["**/*.ts"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-production-site": ["error", ...PRODUCTION_SITE_SELECTORS],
    },
  },
];
