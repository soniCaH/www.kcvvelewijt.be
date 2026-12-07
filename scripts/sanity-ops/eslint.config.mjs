import tseslint from "typescript-eslint";
import { builtinRules } from "eslint/use-at-your-own-risk";
import {
  NO_EMOJI_PLUGIN_RULES,
  noEmojiConfig,
} from "../no-emoji-rule.mjs";
import { noMockOwnModule } from "../no-mock-own-module.mjs";
import { TEST_PLUGIN_RULES, testRulesConfig } from "../test-rules.mjs";

// `no-restricted-syntax` registered under its own rule ID (as apps/web does),
// so a later config block can never replace this rule's options (#3717).
const kcvvPlugin = {
  rules: {
    "no-let": builtinRules.get("no-restricted-syntax"),
    // R73: no emoji as an icon (#4000); the rule is in `scripts/no-emoji-rule.mjs`.
    ...NO_EMOJI_PLUGIN_RULES,
    "no-mock-own-module": noMockOwnModule,
    // R129 and R16 (#4008): how a test sets env and its timeout; the rules are in `scripts/test-rules.mjs`.
    ...TEST_PLUGIN_RULES,
    "no-default-function": builtinRules.get("no-restricted-syntax"),
    "no-sanity-client-build": builtinRules.get("no-restricted-imports"),
  },
};

// R113 (scripts/sanity-ops/README.md): one Sanity client, built in `src/shared/sanity-client.ts`. A
// script imports `client` from there and never builds its own. A type import (`SanityClient`) is
// fine: the names below are the functions that build one.
const CLIENT_MESSAGE =
  "A Sanity client is built only in `src/shared/sanity-client.ts`: import `client` from `../shared/sanity-client`, never build a second one (scripts/sanity-ops/README.md). Rule: #3971.";
const CLIENT_BUILDERS = {
  paths: [
    { name: "@sanity/client", importNames: ["createClient"] },
    { name: "sanity", importNames: ["createClient"] },
    { name: "next-sanity", importNames: ["createClient"] },
    { name: "sanity/cli", importNames: ["getCliClient"] },
  ].map((entry) => ({ ...entry, message: CLIENT_MESSAGE })),
};

export default tseslint.config(
  ...tseslint.configs.recommended,
  // R01 (docs/agents/prose-rules-ledger.md): no `eslint-disable` or other inline directive; fix the
  // site. ESLint only warns on a leftover one, so `scripts/check-code-rules.test.mjs` holds it red.
  { linterOptions: { noInlineConfig: true } },
  // R73: no emoji as an icon, in any string, template text or JSX text (#4000). Tests are free.
  noEmojiConfig({ kcvv: kcvvPlugin }),
  ...testRulesConfig({ kcvv: kcvvPlugin }),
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
    files: ["src/**/*.ts"],
    ignores: ["src/shared/sanity-client.ts"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-sanity-client-build": ["error", CLIENT_BUILDERS],
    },
  },
  {
    ignores: ["node_modules/**"],
  },
);
