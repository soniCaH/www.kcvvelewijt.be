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
  },
};

// A cast on parsed JSON asserts a shape nobody checked: `JSON.parse(x) as T`,
// `<T>JSON.parse(x)`, `(await r.json()) as T`, `await r.json<T>()`. A bare
// `as unknown` is honest and stays allowed, but `as unknown as T` is not (#3877).
const NOT_UNKNOWN = '[typeAnnotation.type!="TSUnknownKeyword"]';
const UNKNOWN = '[typeAnnotation.type="TSUnknownKeyword"]';
const JSON_CAST_MESSAGE =
  "No cast or type argument on parsed JSON: decode it with `S.decodeUnknown*(S.parseJson(schema))`, or `S.decodeUnknown*(schema)` on the result of `.json()`. A bare `as unknown` is fine. Rule: #3877.";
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
    ignores: ["node_modules/**", "dist/**", ".wrangler/**", "coverage/**"],
  },
);
