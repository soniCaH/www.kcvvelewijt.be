import tseslint from "typescript-eslint";
import { builtinRules } from "eslint/use-at-your-own-risk";
import {
  NO_EMOJI_PLUGIN_RULES,
  noEmojiConfig,
} from "../../scripts/no-emoji-rule.mjs";
import {
  NO_DOMAIN_WORD_PLUGIN_RULES,
  noDomainWordConfig,
} from "../../scripts/no-game-identifier-rule.mjs";
import {
  NO_LEGACY_NAME_PLUGIN_RULES,
  noLegacyNameConfig,
} from "../../scripts/no-legacy-name-rule.mjs";
import {
  EFFECT_NOT_SOURCE,
  EFFECT_PLUGIN_RULES,
  SCHEMA_IMPORT_ALIAS,
  effectRulesConfig,
  rule,
} from "../../scripts/effect-rules.mjs";
import { noMockOwnModule } from "../../scripts/no-mock-own-module.mjs";
import {
  TEST_PLUGIN_RULES,
  testRulesConfig,
} from "../../scripts/test-rules.mjs";

// `no-restricted-syntax` registered under its own rule ID (as apps/web does),
// so a later config block can never replace this rule's options (#3717).
const kcvvPlugin = {
  rules: {
    "no-let": builtinRules.get("no-restricted-syntax"),
    // R73: no emoji as an icon (#4000); the rule is in `scripts/no-emoji-rule.mjs`.
    ...NO_EMOJI_PLUGIN_RULES,
    // R109: no identifier holds "footbalisto" (#4005); the rule is in `scripts/no-legacy-name-rule.mjs`.
    ...NO_LEGACY_NAME_PLUGIN_RULES,
    // R106: no `game` in an identifier outside the raw PSD layer (#4006); the rule is in `scripts/no-game-identifier-rule.mjs`.
    ...NO_DOMAIN_WORD_PLUGIN_RULES,
    "no-mock-own-module": noMockOwnModule,
    // R129 and R16 (#4008): how a test sets env and its timeout; the rules are in `scripts/test-rules.mjs`.
    ...TEST_PLUGIN_RULES,
    // `func-style` skips `export default function`, so that shape gets its own selector.
    "no-default-function": builtinRules.get("no-restricted-syntax"),
    // The Effect rules (#3977): the shared ones are in `scripts/effect-rules.mjs`, the contract's own below.
    ...EFFECT_PLUGIN_RULES,
    "no-js-extension-import": builtinRules.get("no-restricted-syntax"),
    "no-bare-status-third-arg": builtinRules.get("no-restricted-syntax"),
    "no-schema-class": builtinRules.get("no-restricted-syntax"),
    "http-api-group-in-api-folder": builtinRules.get("no-restricted-syntax"),
    // R107 (#4004): a guarded list, so a rule id of its own (the count per file is per rule id).
    "no-snake-case-key": builtinRules.get("no-restricted-syntax"),
  },
};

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
    "CallExpression[callee.type='CallExpression'][callee.callee.property.name=/TaggedError/] > ObjectExpression:nth-child(3) > Property:matches([key.name='status'], [key.value='status'])",
    "An HTTP error's status is `{ httpApiStatus: <code> }`, never a bare `{ status }`: Effect 4 ignores it and the class answers 500 (packages/api-contract/CLAUDE.md). Rule: #3977, ledger row R19.",
  ),
];

// R227 (docs/adr/0001-the-api-contract-is-plain-structs.md): a contract shape is `S.Struct` plus a type of the same
// name. An `S.Class` schema accepts only an instance, so a handler that answers with a plain object gets an HTTP 500
// from the server's encoder. `S.TaggedError` stays: errors are classes by design.
const NO_SCHEMA_CLASS_SELECTORS = [
  rule(
    "CallExpression > MemberExpression.callee[object.name=/^(S|Schema)$/][property.name=/^(Class|TaggedClass|ErrorClass)$/]",
    "A contract shape is `export const X = S.Struct({ ... }); export type X = typeof X.Type;`, never `S.Class`, `S.TaggedClass` or `S.ErrorClass`: a class schema accepts only an instance, and a plain answer is an HTTP 500 on a cold cache (docs/adr/0001-the-api-contract-is-plain-structs.md). Rule: #3978, ledger row R227.",
  ),
];

// R17 (packages/api-contract/CLAUDE.md): no `S.Unknown` at all. The `S.Array(S.Unknown)` wrapper of resilient
// per-item decoding is a use of `apps/api`'s PSD schemas only, which is why the shared selector is not used here.
const NO_SCHEMA_UNKNOWN_SELECTORS = [
  rule(
    "MemberExpression[object.name='S'][property.name='Unknown']",
    "No `S.Unknown` in the contract: every field is typed. The `S.Array(S.Unknown)` wrapper belongs to the PSD schemas of apps/api only (packages/api-contract/CLAUDE.md). Rule: #3977, ledger row R17.",
  ),
];

// R20 (packages/api-contract/CLAUDE.md): an HttpApi group is declared in the contract's `src/api/` folder.
const HTTP_API_GROUP_SELECTORS = [
  rule(
    "CallExpression[callee.object.name='HttpApiGroup'][callee.property.name='make']",
    "An HttpApi group lives in `packages/api-contract/src/api/`: declare it there and merge it into `PsdApi` (packages/api-contract/CLAUDE.md). Rule: #3977, ledger row R20.",
  ),
];

// R107 (docs/domain-reference.md, #3959): a contract field is `camelCase`. A key with an `_` run between two letters
// or digits (`home_team`, `home__team`) is reported where fields are declared, also when the object is behind
// `as const` or `satisfies` (up to two wrappers):
//   - an `S.Struct` / `S.TaggedStruct` object;
//   - the fields of a class-style schema: `S.TaggedError<E>()("E", { ... })`, `S.TaggedClass`, `S.Class`
//     (a call of a call);
//   - a shared field bag that is spread into a struct: a `const` object that is named `<Name>Fields` or holds a value
//     rooted in `S` (`S.String`, `S.optional(...)`, `S.Array(...).pipe(...)`).
// `_tag` (a leading underscore) is not a snake_case word, and a computed key (`[field_name]`) names a variable, not a
// field. Limit: esquery has no sibling lookup and no scope, so a spread is not followed. A bag in another file, built
// by a function, or one with another name whose values are all plain identifiers (`{ home_team: MatchTeam }`) is not
// found: name a bag `<Name>Fields`. The 16 old keys of `match.ts` and `ranking.ts` are a guarded list in
// `eslint-suppressions.json`: renaming one is a wire change with a cache-version bump.
const SNAKE_CASE_KEY = "[A-Za-z0-9]_+[A-Za-z0-9]";
const SNAKE_CASE_PROPERTY = `Property:not([computed=true]):matches([key.name=/${SNAKE_CASE_KEY}/], [key.value=/${SNAKE_CASE_KEY}/])`;
const SNAKE_CASE_MESSAGE =
  "A contract field is `camelCase`, never `snake_case` (docs/domain-reference.md). The 16 old keys are a guarded list in eslint-suppressions.json: renaming one is a wire change with a cache-version bump, so a new key is named in camelCase from the start. Rule: #4004, ledger row R107.";
const SCHEMA_VALUE =
  ":matches(MemberExpression[object.name='S'], CallExpression[callee.object.name='S'], CallExpression[callee.object.callee.object.name='S'])";
const WRAPPER = ":matches(TSAsExpression, TSSatisfiesExpression)";
// Where an object of fields sits: the argument of a struct call, of a class-style call, or a field bag.
const FIELD_HOLDERS = [
  "CallExpression[callee.object.name='S'][callee.property.name=/^(?:Struct|TaggedStruct)$/]",
  "CallExpression[callee.type='CallExpression'][callee.callee.object.name='S'][callee.callee.property.name=/^(?:TaggedError|TaggedErrorClass|TaggedClass|ErrorClass|Class)$/]",
  `VariableDeclarator:matches([id.name=/Fields$/], :has(Property > ${SCHEMA_VALUE}))`,
];
const NO_SNAKE_CASE_KEY_SELECTORS = FIELD_HOLDERS.flatMap((holder) =>
  ["", `${WRAPPER} > `, `${WRAPPER} > ${WRAPPER} > `].map((wrappers) =>
    rule(
      `${holder} > ${wrappers}ObjectExpression > ${SNAKE_CASE_PROPERTY}`,
      SNAKE_CASE_MESSAGE,
    ),
  ),
);

// The contract's own source: a test fakes services and may build a group.
const CONTRACT_SOURCE = ["src/**/*.ts"];

export default tseslint.config(
  ...tseslint.configs.recommended,
  // R01 (docs/agents/prose-rules-ledger.md): no `eslint-disable` or other inline directive; fix the
  // site. ESLint only warns on a leftover one, so `scripts/check-code-rules.test.mjs` holds it red.
  { linterOptions: { noInlineConfig: true } },
  // R73: no emoji as an icon, in any string, template text or JSX text (#4000). Tests are free.
  noEmojiConfig({ kcvv: kcvvPlugin }),
  // R109: no identifier holds "footbalisto", tests included; the list is empty (#4005).
  noLegacyNameConfig({ kcvv: kcvvPlugin }),
  // R106: the domain word is Match, tests included; the list is empty (#4006).
  noDomainWordConfig({ kcvv: kcvvPlugin }),
  ...testRulesConfig({
    kcvv: kcvvPlugin,
    // R16 (#4008): a timeout on purpose, one reason per file. A new one is red, and this list only shrinks
    // (`scripts/eslint-allow-lists.json`).
    timeoutAllowList: {
      "src/lint/eslint-rule-harness.ts":
        "loads the ESLint config once, in `beforeAll`, outside every test's own timeout",
    },
  }),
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
  effectRulesConfig({
    kcvv: kcvvPlugin,
    workspace: "api-contract",
    files: CONTRACT_SOURCE,
  }),
  {
    files: CONTRACT_SOURCE,
    ignores: EFFECT_NOT_SOURCE,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/schema-import-alias": ["error", ...SCHEMA_IMPORT_ALIAS],
      "kcvv/no-schema-unknown": ["error", ...NO_SCHEMA_UNKNOWN_SELECTORS],
      "kcvv/no-js-extension-import": ["error", ...JS_EXTENSION_SELECTORS],
      "kcvv/no-bare-status-third-arg": ["error", ...BARE_STATUS_SELECTORS],
      "kcvv/no-schema-class": ["error", ...NO_SCHEMA_CLASS_SELECTORS],
    },
  },
  {
    files: CONTRACT_SOURCE,
    ignores: EFFECT_NOT_SOURCE,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-snake-case-key": ["error", ...NO_SNAKE_CASE_KEY_SELECTORS],
    },
  },
  {
    files: CONTRACT_SOURCE,
    ignores: [...EFFECT_NOT_SOURCE, "src/api/**"],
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
