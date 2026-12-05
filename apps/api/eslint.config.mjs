import { builtinRules } from "eslint/use-at-your-own-risk";
import tseslint from "typescript-eslint";
import { noMockOwnModule } from "../../scripts/no-mock-own-module.mjs";

// `no-restricted-syntax` registered under its own rule ID (as apps/web does),
// so a later config block can never replace this rule's options (#3717).
const kcvvPlugin = {
  rules: {
    "no-let": builtinRules.get("no-restricted-syntax"),
    "no-mock-own-module": noMockOwnModule,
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
// loses updates. `index-manifest.ts` only defines `writeManifest`.
const WRITE_MANIFEST_SELECTORS = ['Identifier[name="writeManifest"]'].map(
  (selector) => ({
    selector,
    message:
      "`writeManifest` is called from `apps/api/src/search/sanity-index-sync.ts` only: the manifest array has one writer (docs/agents/api-ops.md). Rule: #3971.",
  }),
);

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
  {
    ignores: ["node_modules/**", "dist/**", ".wrangler/**", "coverage/**"],
  },
);
