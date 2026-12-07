// The lint rules of the Sanity packages that read a schema's validation and preview (#4000, ledger rows R32,
// R123 and R34). One file for the twin `eslint.config.mjs` of `packages/sanity-schemas` and
// `packages/sanity-studio`; each config decides which files a rule covers. Every rule is proven on a bad and a good
// sample in `apps/web/test/lint/sanity-package-rules.test.ts`.
//
// The newline trap of `eslint.config.mjs` applies: esquery does not parse a selector holding a newline and fails
// silently, so every selector below is a one-line string.

const entries = (selectors, message) =>
  selectors.map((selector) => ({ selector, message }));

// A chain such as `Rule.required().min(1).error("...")` is one expression: its top is the member call that is not the
// object of another member access. A selector cannot walk up, so the rules below match the top of a chain and look
// down. A call by name (`defineField({...})`) is no chain, so a field that holds a `required()` is not matched twice.
const CHAIN_TOP =
  'CallExpression[callee.type="MemberExpression"]:not(MemberExpression > CallExpression.object)';
const REQUIRED =
  'CallExpression[callee.property.name="required"][arguments.length=0]';

// R32 (packages/sanity-schemas/CLAUDE.md): every `required()` carries a teaching message. `.error(...)` blocks a
// publish; `.warning(...)` is the same required rule that only warns (an alt text an editor may skip). A chain with
// neither is red. Known limit: the message is read in the same chain as the `required()` call, not through a
// variable that holds the rule.
export const REQUIRED_NEEDS_MESSAGE = entries(
  [
    `${CHAIN_TOP}:has(${REQUIRED}):not(:has(CallExpression[callee.property.name=/^(?:error|warning)$/]))`,
  ],
  "A `required()` rule carries a teaching message: `.error('Verplicht. <what breaks on the site without it>')`, or `.warning(...)` when it must not block (packages/sanity-schemas/CLAUDE.md). Rule: #4000, ledger row R32.",
);

// R123 (packages/sanity-schemas/CLAUDE.md): the `.error(...)` text of a required rule starts with `Verplicht.`, then
// the consequence. A string and the first chunk of a template are read; a message held in a variable is not.
const NOT_VERPLICHT = "/^(?!Verplicht\\.)/";
const ERROR_OF_REQUIRED = `CallExpression[callee.property.name="error"]:has(${REQUIRED})`;
export const ERROR_STARTS_WITH_VERPLICHT = entries(
  [
    `${ERROR_OF_REQUIRED}[arguments.0.value=${NOT_VERPLICHT}]`,
    `${ERROR_OF_REQUIRED}[arguments.0.quasis.0.value.raw=${NOT_VERPLICHT}]`,
  ],
  "The `.error(...)` text of a required rule starts with `Verplicht.`, followed by what breaks on the site without the value (packages/sanity-schemas/CLAUDE.md). Rule: #4000, ledger row R123.",
);

// R34 (packages/sanity-schemas/CLAUDE.md, ruled in #3959): an inline `prepare` has at most three statements. A longer
// one is a named function in `src/preview/<schema>-preview.ts`, beside its `select`. Statements are counted, not lines:
// an arrow that returns an object literal is one statement however tall it is.
export const MAX_PREPARE_STATEMENTS = 3;
export const PREPARE_AT_MOST_THREE_STATEMENTS = entries(
  [
    `Property:matches([key.name="prepare"], [key.value="prepare"]) > :function > BlockStatement[body.length>${MAX_PREPARE_STATEMENTS}]`,
  ],
  `An inline \`prepare\` has at most ${MAX_PREPARE_STATEMENTS} statements: a longer one moves to \`src/preview/<schema>-preview.ts\` beside its \`select\` (packages/sanity-schemas/CLAUDE.md). Rule: #4000, ledger row R34.`,
);
