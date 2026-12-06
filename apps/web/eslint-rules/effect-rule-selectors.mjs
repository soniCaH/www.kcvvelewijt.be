// The selectors and messages of the Effect rules of apps/web (#3977), one `kcvv/*` rule id each.
// `eslint.config.mjs` registers the ids and decides which files each one covers; this file holds what each
// one looks for. The bans on the old service shapes are shared with the other workspaces and live in
// `scripts/effect-rules.mjs`. Every selector is proven on a bad sample in `test/lint/effect-rules.test.ts`.
//
// The newline trap of `eslint.config.mjs` applies: esquery does not parse a selector holding a newline and
// fails silently, so every pattern below is a one-line string.

import { rule } from "../../../scripts/effect-rules.mjs";

// `runPromise(...)`, `Effect.runPromise(...)` and `<runtime>.runPromise(...)`: a read run to a promise.
const RUN_PROMISE =
  "CallExpression:matches([callee.name='runPromise'], [callee.property.name='runPromise'])";

// R09 (apps/web/CLAUDE.md → Effect & Server Component Patterns): a Server Component never wraps `runPromise`
// in `try/catch` for the read itself. The named exception, an `AppLayer` construction failure, is the allow list
// of four files in the `ignores` of this rule's block in `eslint.config.mjs` (held there by
// `test/lint/effect-rules.test.ts`); a route handler is out of scope. The two other old sites are on
// `eslint-suppressions.json`.
export const NO_TRY_AROUND_RUN_PROMISE = [
  rule(
    `TryStatement[handler] > BlockStatement.block ${RUN_PROMISE}`,
    "Never wrap `runPromise` in `try/catch` in a Server Component: resolve the failure inside the effect (`degradeSection`, `degradeIfPermanent`, or the subject's own `Effect.orDie`). The one exception is an `AppLayer` construction failure, which no in-effect guard sees (apps/web/CLAUDE.md). Rule: #3977, ledger row R09.",
  ),
];

// R10 (apps/web/CLAUDE.md): never a bare per-fetch `Effect.catch(() => Effect.succeed([]))`: it hides a broken
// subject behind an empty page. A section read goes through `degradeSection`, which logs the cause. The empty
// array may carry a type (`[] as T[]`, `[] satisfies T[]`, `succeed<T[]>([])`), and the handler may be a block
// that returns it. `catchTag` names the failure it survives and stays legal.
const SUCCEED_EMPTY =
  "CallExpression[callee.object.name='Effect'][callee.property.name='succeed']:matches([arguments.0.type='ArrayExpression'][arguments.0.elements.length=0], [arguments.0.type=/^TS(As|Satisfies)Expression$/][arguments.0.expression.type='ArrayExpression'][arguments.0.expression.elements.length=0])";
const EMPTY_VALUE =
  ":matches(ArrayExpression[elements.length=0], :matches(TSAsExpression, TSSatisfiesExpression)[expression.type='ArrayExpression'][expression.elements.length=0])";
const CATCH_HANDLER =
  "CallExpression[callee.object.name='Effect'][callee.property.name=/^(catch|catchAll|catchCause|catchCauseIf)$/] > :matches(ArrowFunctionExpression, FunctionExpression)";
const OR_ELSE_HANDLER =
  "CallExpression[callee.object.name='Effect'][callee.property.name='orElseSucceed'] > :matches(ArrowFunctionExpression, FunctionExpression)";
const BARE_CATCH_MESSAGE =
  "Never a bare per-fetch `Effect.catch(() => Effect.succeed([]))`: it hides a broken subject behind an empty page. A section read goes through `degradeSection` (`lib/effect/degrade.ts`), which degrades and logs the cause (apps/web/CLAUDE.md). Rule: #3977, ledger row R10.";
export const NO_BARE_CATCH_TO_EMPTY = [
  rule(`${CATCH_HANDLER} > ${SUCCEED_EMPTY}`, BARE_CATCH_MESSAGE),
  rule(
    `${CATCH_HANDLER} > BlockStatement > ReturnStatement > ${SUCCEED_EMPTY}`,
    BARE_CATCH_MESSAGE,
  ),
  rule(`${OR_ELSE_HANDLER} > ${EMPTY_VALUE}`, BARE_CATCH_MESSAGE),
  rule(
    `${OR_ELSE_HANDLER} > BlockStatement > ReturnStatement > ${EMPTY_VALUE}`,
    BARE_CATCH_MESSAGE,
  ),
];

// R126 (apps/web/CLAUDE.md): a `try/catch` around a read calls `unstable_rethrow` first, and never tests for a
// `NEXT_` digest (`DYNAMIC_SERVER_USAGE` has none). Two halves: the digest test is banned outright (a called
// `.digest(…)` is a hash, not the property of a Next error), and a catch of a `try` that holds a `runPromise` starts with `unstable_rethrow(error)`.
// Only the protected block counts: a read in the catch or the `finally` is not guarded by that catch.
const AROUND_A_READ = `TryStatement:has(> BlockStatement.block:has(${RUN_PROMISE}))`;
const RETHROW_MESSAGE =
  "A `catch` around a read calls `unstable_rethrow(error)` first: Next's own signals (a bailout, `notFound()`, a redirect) must pass through (apps/web/CLAUDE.md). Rule: #3977, ledger row R126.";
export const UNSTABLE_RETHROW_FIRST = [
  rule(
    "CatchClause Literal[value=/^NEXT_(?!PUBLIC_)/]",
    "Never test for a `NEXT_` digest: `DYNAMIC_SERVER_USAGE` has none. Call `unstable_rethrow(error)` first (apps/web/CLAUDE.md). Rule: #3977, ledger row R126.",
  ),
  rule(
    "CatchClause TemplateElement[value.raw=/^NEXT_(?!PUBLIC_)/]",
    "Never test for a `NEXT_` digest: `DYNAMIC_SERVER_USAGE` has none. Call `unstable_rethrow(error)` first (apps/web/CLAUDE.md). Rule: #3977, ledger row R126.",
  ),
  rule(
    "CatchClause MemberExpression[property.name='digest']:not(CallExpression > MemberExpression.callee)",
    "Never read a Next error's `digest` to decide what to rethrow: call `unstable_rethrow(error)` first (apps/web/CLAUDE.md). Rule: #3977, ledger row R126.",
  ),
  rule(
    `${AROUND_A_READ} > CatchClause > BlockStatement[body.length=0]`,
    RETHROW_MESSAGE,
  ),
  rule(
    `${AROUND_A_READ} > CatchClause > BlockStatement > :first-child:not(ExpressionStatement[expression.callee.name='unstable_rethrow'])`,
    RETHROW_MESSAGE,
  ),
];

// R131 (apps/web/CLAUDE.md): `src/lib/env/client.ts` is a plain module of literal reads. An `effect` import would
// ship Schema in every client bundle.
export const NO_EFFECT_IN_CLIENT_ENV = [
  rule(
    "ImportDeclaration[source.value=/^(effect|@effect)(\\x2F|$)/], ExportNamedDeclaration[source.value=/^(effect|@effect)(\\x2F|$)/], ExportAllDeclaration[source.value=/^(effect|@effect)(\\x2F|$)/], ImportExpression[source.value=/^(effect|@effect)(\\x2F|$)/]",
    "`src/lib/env/client.ts` imports no `effect`: it is a plain module of literal reads, and Schema would ship in every client bundle (apps/web/CLAUDE.md). Rule: #3977, ledger row R131.",
  ),
];
