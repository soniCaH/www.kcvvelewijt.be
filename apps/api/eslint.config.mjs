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
import tseslint from "typescript-eslint";
import {
  EFFECT_NOT_SOURCE,
  EFFECT_PLUGIN_RULES,
  NO_DIRECT_TIME,
  NO_OR_DIE_IN_HANDLER,
  NO_SCHEMA_UNKNOWN,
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
    "no-json-cast": builtinRules.get("no-restricted-syntax"),
    // The zero-break prose rules of the BFF (#3971). One id each, so no later block can replace one.
    "no-club-id-literal": builtinRules.get("no-restricted-syntax"),
    "no-cors": builtinRules.get("no-restricted-syntax"),
    "no-normalise-club-name-outside-transforms": builtinRules.get(
      "no-restricted-syntax",
    ),
    "no-write-manifest-outside-sweep": builtinRules.get("no-restricted-syntax"),
    // The Effect shape bans (#3977): the shared rules are in `scripts/effect-rules.mjs`, the old sites
    // are on `eslint-suppressions.json`.
    ...EFFECT_PLUGIN_RULES,
    "no-raw-kv-access": builtinRules.get("no-restricted-syntax"),
    "report-outcome-in-kv-cache-only": builtinRules.get("no-restricted-syntax"),
    "no-job-outcome-in-sync-try": builtinRules.get("no-restricted-syntax"),
    "no-timeout-override-in-get-or-fetch": builtinRules.get(
      "no-restricted-syntax",
    ),
  },
};

// The BFF's own source: a test fakes data and may name a club id or a writer.
const API_SOURCE = ["src/**/*.ts"];
const API_NOT_SOURCE = ["**/*.test.ts"];

// R22 (docs/agents/code-patterns.md): the BFF has no club-id literal, `deriveOwnClubId(games)` finds
// it. Whole number only: `12350` or `91235` is another number.
const CLUB_ID = "(?<![0-9])1235(?![0-9])";
const CLUB_ID_SELECTORS = [
  "Literal[value=1235]",
  `Literal[value=/${CLUB_ID}/]`,
  `TemplateElement[value.raw=/${CLUB_ID}/]`,
].map((selector) => ({
  selector,
  message:
    "No club-id literal `1235` in apps/api: the BFF derives its own club id with `deriveOwnClubId(games)` (docs/agents/code-patterns.md). Rule: #3971.",
}));

// R25 (apps/api/CLAUDE.md): no browser ever calls this worker, so no CORS. A `cors` member, import
// or call, or an `Access-Control-Allow-*` header literal, is red.
const CORS_MESSAGE =
  "No CORS on the worker: no browser calls it, and `HttpMiddleware.cors()` was removed on purpose (apps/api/CLAUDE.md). Rule: #3971.";
const CORS_SELECTORS = [
  "MemberExpression[property.name=/^cors$/i]",
  "MemberExpression[property.value=/^cors$/i]",
  "CallExpression[callee.name=/^cors$/i]",
  "ImportSpecifier[imported.name=/^cors$/i]",
  "ImportDefaultSpecifier[local.name=/^cors$/i]",
  "ImportNamespaceSpecifier[local.name=/^cors$/i]",
  "ImportDeclaration[source.value=/(?:^|\\x2F)cors$/i]",
  "Literal[value=/^access-control-allow-/i]",
  "TemplateElement[value.raw=/^access-control-allow-/i]",
].map((selector) => ({ selector, message: CORS_MESSAGE }));

// R117 (apps/api/CLAUDE.md): `normaliseClubName()` runs at the emission site in psd/transforms.ts,
// never at decode time, and nothing else re-cases a club name. Every other source file is red.
const NORMALISE_SELECTORS = ["Identifier[name=/^normali[sz]eClubName$/]"].map(
  (selector) => ({
    selector,
    message:
      "`normaliseClubName()` runs at the emission site in `apps/api/src/psd/transforms.ts` only: never at decode time, and no other file re-cases a club name (apps/api/CLAUDE.md). Rule: #3971.",
  }),
);

// R139 (docs/agents/api-ops.md): the search-index manifest array has exactly one writer, the sweep.
// Workers KV has no read-your-writes, so a second writer (a read-modify-write from `vectorize.ts`)
// loses updates. `writeManifest` is private to `index-manifest.ts` (#4161); this guards the two
// exported ways to reach the array: `reconcileManifest`, and `manifestKey` (a raw `kv.set` on it).
const WRITE_MANIFEST_SELECTORS = [
  {
    selector: 'Identifier[name="reconcileManifest"]',
    message:
      "`reconcileManifest` is called from `apps/api/src/search/sanity-index-sync.ts` only: the manifest array has one writer (docs/agents/api-ops.md). Rule: #3971, #4161.",
  },
  {
    selector: 'Identifier[name="manifestKey"]',
    message:
      "`manifestKey` is for `apps/api/src/search/index-manifest.ts` and tests only: a raw write to the manifest key is a second writer (docs/agents/api-ops.md). Rule: #4161.",
  },
];

const GATE_DO = "src/psd/gate-do.ts";

// R23 (apps/api/CLAUDE.md): every KV access goes through `KvCacheService`; `kv-cache.ts` is the one file
// that reaches the `PSD_CACHE` binding.
const RAW_KV_SELECTORS = [
  rule(
    ":matches(MemberExpression[property.name='PSD_CACHE'], MemberExpression[computed=true][property.value='PSD_CACHE'])",
    "Never reach `env.PSD_CACHE` directly: every KV access goes through `KvCacheService` (`src/cache/kv-cache.ts` is the one file that touches the binding). Rule: #3977, ledger row R23.",
  ),
  rule(
    "ObjectPattern > Property:matches([key.name='PSD_CACHE'], [key.value='PSD_CACHE'])",
    "Never destructure the `PSD_CACHE` binding: every KV access goes through `KvCacheService` (`src/cache/kv-cache.ts`). Rule: #3977, ledger row R23.",
  ),
];

// R115 (apps/api/CLAUDE.md): `gate.reportOutcome` is called from `cache/kv-cache.ts`; `psd/gate.ts` is the
// service that forwards it to the Durable Object. A scheduled job reports through `psd/job-alert.ts`.
const REPORT_OUTCOME_SELECTORS = [
  rule(
    "CallExpression[callee.property.name='reportOutcome']",
    "`gate.reportOutcome` is called from `src/cache/kv-cache.ts` and nowhere else: a scheduled job's failure must not open a PSD incident (apps/api/CLAUDE.md). Rule: #3977, ledger row R115.",
  ),
];

// R116 (apps/api/CLAUDE.md): `reportScheduledJobOutcome`, and `reportJobOutcome` of `worker.ts` that wraps it, run after the job, never inside the job's own `try`:
// a throw from the report would then be read as the job failing. A `try` whose only statement is the report is
// a boundary of its own for the report: the sync's catch never sees it.
const JOB_OUTCOME_CALL =
  "CallExpression:matches([callee.name=/^report(Scheduled)?JobOutcome$/], [callee.property.name=/^report(Scheduled)?JobOutcome$/])";
const REPORT_ONLY_TRY = "TryStatement > BlockStatement.block[body.length=1]";
const JOB_OUTCOME_SELECTORS = [
  rule(
    `TryStatement > BlockStatement.block ${JOB_OUTCOME_CALL}:not(${REPORT_ONLY_TRY} > ExpressionStatement > ${JOB_OUTCOME_CALL}, ${REPORT_ONLY_TRY} > ExpressionStatement > AwaitExpression > ${JOB_OUTCOME_CALL})`,
    "`reportScheduledJobOutcome` and its `reportJobOutcome` wrapper are never called inside the sync's own `try`: a failing report would count as the job failing (apps/api/CLAUDE.md). Rule: #3977, ledger row R116.",
  ),
];

// R138 (docs/agents/api-ops.md): the two timeouts of `getOrFetch` are for tests.
const GET_OR_FETCH_TIMEOUT_SELECTORS = [
  rule(
    "CallExpression[callee.property.name='getOrFetch'] > ObjectExpression > Property:matches([key.name=/^(backgroundTimeoutMs|fetchTimeoutMs)$/], [key.value=/^(backgroundTimeoutMs|fetchTimeoutMs)$/])",
    "No production caller overrides `backgroundTimeoutMs` or `fetchTimeoutMs` on `getOrFetch`: they are for tests (docs/agents/api-ops.md). Rule: #3977, ledger row R138.",
  ),
];

// A cast on parsed JSON asserts a shape nobody checked: `JSON.parse(x) as T`,
// `<T>JSON.parse(x)`, `(await r.json()) as T`, `await r.json<T>()`. A bare
// `as unknown` is honest and stays allowed, but `as unknown as T` is not (#3877).
const NOT_UNKNOWN = '[typeAnnotation.type!="TSUnknownKeyword"]';
const UNKNOWN = '[typeAnnotation.type="TSUnknownKeyword"]';
const JSON_CAST_MESSAGE =
  "No cast or type argument on parsed JSON: decode it with `S.decodeUnknown*(S.fromJsonString(schema))`, or `S.decodeUnknown*(schema)` on the result of `.json()`. A bare `as unknown` is fine. Rule: #3877.";
const OUTER_CASTS = [
  `TSAsExpression${NOT_UNKNOWN}`,
  `TSTypeAssertion${NOT_UNKNOWN}`,
];
// What the cast wraps: directly, or behind a bare `as unknown`.
const THROUGH = ["", `TSAsExpression${UNKNOWN} > `];
const JSON_SOURCES = [
  'CallExpression[callee.object.name="JSON"][callee.property.name="parse"]',
  'AwaitExpression > CallExpression[callee.property.name="json"]',
  'AwaitExpression > CallExpression[callee.property.name="catch"][callee.object.callee.property.name="json"]',
];
const JSON_CAST_SELECTORS = [
  ...OUTER_CASTS.flatMap((outer) =>
    THROUGH.flatMap((through) =>
      JSON_SOURCES.map((source) => `${outer} > ${through}${source}`),
    ),
  ),
  'CallExpression[callee.property.name="json"][typeArguments.params.length>0]',
].map((selector) => ({ selector, message: JSON_CAST_MESSAGE }));

export default tseslint.config(
  ...tseslint.configs.recommended,
  // R01 (docs/agents/prose-rules-ledger.md): no `eslint-disable` or other inline directive; fix the
  // site. ESLint only warns on a leftover one, so `scripts/check-code-rules.test.mjs` holds it red.
  { linterOptions: { noInlineConfig: true } },
  // R73: no emoji as an icon, in any string, template text or JSX text (#4000). Tests are free.
  noEmojiConfig({ kcvv: kcvvPlugin }),
  // R109: no identifier holds "footbalisto", tests included; the list is empty (#4005).
  noLegacyNameConfig({ kcvv: kcvvPlugin }),
  // R106: the domain word is Match, tests included; the raw PSD layer (`src/psd/**`) is the one allow list (#4006).
  noDomainWordConfig({ kcvv: kcvvPlugin, ignores: ["src/psd/**"] }),
  ...testRulesConfig({
    kcvv: kcvvPlugin,
    // R16 (#4008): a timeout on purpose, one reason per file. A new one is red, and this list only shrinks
    // (`scripts/eslint-allow-lists.json`).
    timeoutAllowList: {
      "src/lint/eslint-rule-harness.ts":
        "loads the ESLint config once, in `beforeAll`, outside every test's own timeout",
      "src/lint/no-json-cast-rule.test.ts":
        "loads the ESLint config once, in `beforeAll`",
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
  {
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-json-cast": ["error", ...JSON_CAST_SELECTORS],
    },
  },
  {
    files: API_SOURCE,
    ignores: API_NOT_SOURCE,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-club-id-literal": ["error", ...CLUB_ID_SELECTORS],
      "kcvv/no-cors": ["error", ...CORS_SELECTORS],
    },
  },
  {
    files: API_SOURCE,
    ignores: [...API_NOT_SOURCE, "src/psd/transforms.ts"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-normalise-club-name-outside-transforms": [
        "error",
        ...NORMALISE_SELECTORS,
      ],
    },
  },
  {
    files: API_SOURCE,
    ignores: [
      ...API_NOT_SOURCE,
      "src/search/index-manifest.ts",
      "src/search/sanity-index-sync.ts",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-write-manifest-outside-sweep": [
        "error",
        ...WRITE_MANIFEST_SELECTORS,
      ],
    },
  },
  effectRulesConfig({ kcvv: kcvvPlugin, workspace: "api", files: API_SOURCE }),
  {
    files: API_SOURCE,
    ignores: EFFECT_NOT_SOURCE,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-global-fetch": "error",
      "kcvv/no-timeout-override-in-get-or-fetch": [
        "error",
        ...GET_OR_FETCH_TIMEOUT_SELECTORS,
      ],
      "kcvv/no-job-outcome-in-sync-try": ["error", ...JOB_OUTCOME_SELECTORS],
    },
  },
  {
    // #3944 rule 4: one file reads the clock directly, the Durable Object that builds the gate.
    files: API_SOURCE,
    ignores: [...EFFECT_NOT_SOURCE, GATE_DO],
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/no-direct-time": ["error", ...NO_DIRECT_TIME] },
  },
  {
    files: API_SOURCE,
    ignores: [...EFFECT_NOT_SOURCE, "src/cache/kv-cache.ts"],
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/no-raw-kv-access": ["error", ...RAW_KV_SELECTORS] },
  },
  {
    files: API_SOURCE,
    ignores: [...EFFECT_NOT_SOURCE, "src/cache/kv-cache.ts", "src/psd/gate.ts"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/report-outcome-in-kv-cache-only": [
        "error",
        ...REPORT_OUTCOME_SELECTORS,
      ],
    },
  },
  {
    // The handler groups (#3956, R118): services are read once in the group's build function, and an
    // error stays typed.
    files: ["src/handlers/**/*.ts"],
    ignores: EFFECT_NOT_SOURCE,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-service-yield-outside-group": "error",
      "kcvv/no-or-die-in-handler": ["error", ...NO_OR_DIE_IN_HANDLER],
    },
  },
  {
    // `service.ts` declares PSD schemas beside the service.
    files: [
      "src/psd/schemas.ts",
      "src/psd/schemas-player-team.ts",
      "src/psd/service.ts",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/schema-import-alias": ["error", ...SCHEMA_IMPORT_ALIAS],
      "kcvv/no-schema-unknown": ["error", ...NO_SCHEMA_UNKNOWN],
    },
  },
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      ".wrangler/**",
      "coverage/**",
      // Written by `wrangler types` (its first line is an `eslint-disable` header); never hand-edited.
      "src/test-helpers/workerd-test-env.d.ts",
    ],
  },
);
