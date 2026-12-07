// The lint rules of the Sanity packages that read a schema's validation and preview (#4000, ledger rows R32,
// R123 and R34). One file for the twin `eslint.config.mjs` of `packages/sanity-schemas` and
// `packages/sanity-studio`. Every rule is proven on a bad and a good sample in
// `apps/web/test/lint/sanity-package-rules.test.ts`.
//
// A chain such as `Rule.required().min(1).error("...")` is one expression. R32 and R123 read it along its
// spine, the calls joined by `.`, in order: a callback handed to `.custom(...)` is no part of it, so an
// `.error(...)` inside one is not the message of the `required()`. Known limit: the message is read in the
// same chain as the `required()` call, not through a variable that holds the rule or the message.
//
// The newline trap of `eslint.config.mjs` applies to the selector below: esquery does not parse a selector
// holding a newline and fails silently, so it is a one-line string.

import { builtinRules } from "eslint/use-at-your-own-risk";

/** The calls of the chain that ends in `top`, first call first: `{ name, call }`. */
const spine = (top) => {
  const calls = [];
  let node = top;
  while (
    node?.type === "CallExpression" &&
    node.callee.type === "MemberExpression"
  ) {
    const { property } = node.callee;
    const name =
      property.type === "Identifier" ? property.name : property.value;
    calls.unshift({ name, call: node });
    node = node.callee.object;
  }
  return calls;
};

/** The top of a chain: a member call that is not the object of another member access. */
const isChainTop = (node) =>
  node.callee.type === "MemberExpression" &&
  !(node.parent?.type === "MemberExpression" && node.parent.object === node);

const isRequired = ({ name, call }) =>
  name === "required" && call.arguments.length === 0;

// A message call names a text: a string with characters in it, a template that is not empty, or any other
// expression (a variable is not read, but it is a text). `.error()` and `.error("")` say nothing.
const isMessage = ({ name, call }) => {
  if (name !== "error" && name !== "warning") return false;
  const [arg] = call.arguments;
  if (!arg) return false;
  if (arg.type === "Literal" && typeof arg.value === "string")
    return arg.value.length > 0;
  if (arg.type === "TemplateLiteral")
    return arg.expressions.length > 0 || arg.quasis[0].value.cooked !== "";
  return true;
};

// A string and the first chunk of a template are read; anything else is not text we can see.
const messageText = (call) => {
  const [arg] = call.arguments;
  if (arg?.type === "Literal" && typeof arg.value === "string")
    return arg.value;
  if (arg?.type === "TemplateLiteral") return arg.quasis[0].value.cooked ?? "";
  return null;
};

const chainRule = (message, check) => ({
  meta: { type: "problem", schema: [] },
  create: (context) => ({
    CallExpression: (node) => {
      if (!isChainTop(node)) return;
      const calls = spine(node);
      if (!calls.some(isRequired)) return;
      check(calls).forEach((at) => context.report({ node: at, message }));
    },
  }),
});

// R32 (packages/sanity-schemas/CLAUDE.md): every `required()` carries a teaching message. `.error(...)` blocks a
// publish; `.warning(...)` is the same required rule that only warns (an alt text an editor may skip). The
// message comes after the `required()` in the chain; a chain with none after it is red.
const REQUIRED_MESSAGE =
  "A `required()` rule carries a teaching message after it: `.error('Verplicht. <what breaks on the site without it>')`, or `.warning(...)` when it must not block (packages/sanity-schemas/CLAUDE.md). Rule: #4000, ledger row R32.";
export const requiredNeedsMessage = chainRule(REQUIRED_MESSAGE, (calls) => {
  const at = calls.findIndex(isRequired);
  return calls.slice(at + 1).some(isMessage) ? [] : [calls.at(-1).call];
});

// R123 (packages/sanity-schemas/CLAUDE.md): the `.error(...)` text of a required rule starts with `Verplicht.`,
// then the consequence. A rule holds one message and each `.error(...)` replaces it, so in a chain that holds a
// `required()` the last `.error(...)` is the message an empty value shows, wherever the `required()` sits.
// A constraint with its own message goes in its own rule: `[r.required().error('Verplicht. …'), r.max(5).error('…')]`.
const VERPLICHT_MESSAGE =
  "The `.error(...)` text of a required rule starts with `Verplicht.`, followed by what breaks on the site without the value (packages/sanity-schemas/CLAUDE.md). Rule: #4000, ledger row R123.";
export const errorStartsWithVerplicht = chainRule(
  VERPLICHT_MESSAGE,
  (calls) => {
    const last = calls.findLast(({ name }) => name === "error");
    const text = last ? messageText(last.call) : null;
    return text !== null && !text.startsWith("Verplicht.") ? [last.call] : [];
  },
);

// R34 (packages/sanity-schemas/CLAUDE.md, ruled in #3959): an inline `prepare` has at most three statements. A
// longer one is a named function in `src/preview/<schema>-preview.ts`, beside its `select`. Statements are
// counted, not lines: an arrow that returns an object literal is one statement however tall it is.
export const MAX_PREPARE_STATEMENTS = 3;
export const PREPARE_AT_MOST_THREE_STATEMENTS = [
  {
    selector: `Property:matches([key.name="prepare"], [key.value="prepare"]) > :function > BlockStatement[body.length>${MAX_PREPARE_STATEMENTS}]`,
    message: `An inline \`prepare\` has at most ${MAX_PREPARE_STATEMENTS} statements: a longer one moves to \`src/preview/<schema>-preview.ts\` beside its \`select\` (packages/sanity-schemas/CLAUDE.md). Rule: #4000, ledger row R34.`,
  },
];

/** Every rule of this file, to spread into a Sanity package's `kcvv` plugin object. */
export const SANITY_SCHEMA_PLUGIN_RULES = {
  "required-needs-message": requiredNeedsMessage,
  "error-starts-with-verplicht": errorStartsWithVerplicht,
  "prepare-at-most-three-statements": builtinRules.get("no-restricted-syntax"),
};

/** The config block of a Sanity package's schema source. `kcvv` is the package's plugin object. */
export const sanitySchemaRulesConfig = ({ kcvv, ignores }) => ({
  files: ["src/**/*.{ts,tsx}"],
  ignores,
  plugins: { kcvv },
  rules: {
    "kcvv/required-needs-message": "error",
    "kcvv/error-starts-with-verplicht": "error",
    "kcvv/prepare-at-most-three-statements": [
      "error",
      ...PREPARE_AT_MOST_THREE_STATEMENTS,
    ],
  },
});
