import studio from "@sanity/eslint-config-studio";
import { builtinRules } from "eslint/use-at-your-own-risk";

// `no-restricted-syntax` registered under its own rule ID (as apps/web does),
// so a later config block can never replace this rule's options (#3717).
const kcvvPlugin = {
  rules: {
    "no-let": builtinRules.get("no-restricted-syntax"),
    "no-default-function": builtinRules.get("no-restricted-syntax"),
    // A staff function is a "role", never a "position" (R112, #3970).
    "no-staff-position-field": builtinRules.get("no-restricted-syntax"),
  },
};

// Twin of the other Sanity package's eslint.config.mjs (sanity-studio ↔ sanity-schemas) — change both.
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
];
