import tseslint from "typescript-eslint";
import { builtinRules } from "eslint/use-at-your-own-risk";
import {
  NO_LIVE_LAYER_NAME,
  NO_OWN_ERROR_CLASS,
  NO_SCHEMA_UNKNOWN,
  SCHEMA_IMPORT_ALIAS,
  effectServiceShape,
  noPromiseInEffectService,
  noThrowInEffectService,
} from "../../scripts/effect-rules.mjs";
import { noMockOwnModule } from "../../scripts/no-mock-own-module.mjs";

// `no-restricted-syntax` registered under its own rule ID (as apps/web does),
// so a later config block can never replace this rule's options (#3717).
const kcvvPlugin = {
  rules: {
    "no-let": builtinRules.get("no-restricted-syntax"),
    "no-mock-own-module": noMockOwnModule,
    // `func-style` skips `export default function`, so that shape gets its own selector.
    "no-default-function": builtinRules.get("no-restricted-syntax"),
    // The Effect rules (#3977): the shared ones are in `scripts/effect-rules.mjs`, the contract's own below.
    "effect-service-shape": effectServiceShape,
    "no-throw-in-effect-service": noThrowInEffectService,
    "no-promise-in-effect-service": noPromiseInEffectService,
    "no-live-layer-name": builtinRules.get("no-restricted-syntax"),
    "no-own-error-class": builtinRules.get("no-restricted-syntax"),
    "schema-import-alias": builtinRules.get("no-restricted-syntax"),
    "no-schema-unknown": builtinRules.get("no-restricted-syntax"),
    "no-js-extension-import": builtinRules.get("no-restricted-syntax"),
    "no-bare-status-third-arg": builtinRules.get("no-restricted-syntax"),
    "http-api-group-in-api-folder": builtinRules.get("no-restricted-syntax"),
  },
};

const rule = (selector, message) => ({ selector, message });

// R18 (packages/api-contract/CLAUDE.md): `moduleResolution: bundler`, so no `.js` extension on an import.
const JS_EXTENSION_SELECTORS = [
  rule(
    ":matches(ImportDeclaration, ExportNamedDeclaration, ExportAllDeclaration, ImportExpression)[source.value=/\\.js$/]",
    "No `.js` extension in an api-contract import: `moduleResolution` is `bundler` (packages/api-contract/CLAUDE.md). Rule: #3977, ledger row R18.",
  ),
];

// R19 (packages/api-contract/CLAUDE.md): an HTTP error's status is `{ httpApiStatus }` in the third argument of
// `S.TaggedError`. A bare `{ status }` type-checks and is inert: every error answers the default 500.
const BARE_STATUS_SELECTORS = [
  rule(
    "CallExpression[callee.type='CallExpression'][callee.callee.property.name=/TaggedError/] > ObjectExpression:nth-child(3) > Property[key.name='status']",
    "An HTTP error's status is `{ httpApiStatus: <code> }`, never a bare `{ status }`: Effect 4 ignores it and the class answers 500 (packages/api-contract/CLAUDE.md). Rule: #3977, ledger row R19.",
  ),
];

// R20 (packages/api-contract/CLAUDE.md): an HttpApi group is declared in the contract's `src/api/` folder.
const HTTP_API_GROUP_SELECTORS = [
  rule(
    "CallExpression[callee.object.name='HttpApiGroup'][callee.property.name='make']",
    "An HttpApi group lives in `packages/api-contract/src/api/`: declare it there and merge it into `PsdApi` (packages/api-contract/CLAUDE.md). Rule: #3977, ledger row R20.",
  ),
];

// The contract's own source: a test fakes services and may build a group.
const CONTRACT_SOURCE = ["src/**/*.ts"];
const CONTRACT_NOT_SOURCE = ["**/*.test.ts"];

export default tseslint.config(
  ...tseslint.configs.recommended,
  {
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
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
    // Arrow functions only (#3866, rule: #3865): a `function` declaration becomes
    // `const name = () => …`. Own rule IDs, own block, like `kcvv/no-let` above.
    plugins: { kcvv: kcvvPlugin },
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
    files: CONTRACT_SOURCE,
    ignores: CONTRACT_NOT_SOURCE,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/effect-service-shape": ["error", { workspace: "api-contract" }],
      "kcvv/no-throw-in-effect-service": "error",
      "kcvv/no-promise-in-effect-service": "error",
      "kcvv/no-live-layer-name": ["error", ...NO_LIVE_LAYER_NAME],
      "kcvv/no-own-error-class": ["error", ...NO_OWN_ERROR_CLASS],
      "kcvv/schema-import-alias": ["error", ...SCHEMA_IMPORT_ALIAS],
      "kcvv/no-schema-unknown": ["error", ...NO_SCHEMA_UNKNOWN],
      "kcvv/no-js-extension-import": ["error", ...JS_EXTENSION_SELECTORS],
      "kcvv/no-bare-status-third-arg": ["error", ...BARE_STATUS_SELECTORS],
    },
  },
  {
    files: CONTRACT_SOURCE,
    ignores: [...CONTRACT_NOT_SOURCE, "src/api/**"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/http-api-group-in-api-folder": [
        "error",
        ...HTTP_API_GROUP_SELECTORS,
      ],
    },
  },
  {
    ignores: ["node_modules/**", "dist/**", "coverage/**"],
  },
);
