// The selectors and messages of the Effect rules of apps/web (#3977), one `kcvv/*` rule id each.
// `eslint.config.mjs` registers the ids and decides which files each one covers; this file holds what each
// one looks for. The bans on the old service shapes are shared with the other workspaces and live in
// `scripts/effect-rules.mjs`. Every selector is proven on a bad sample in `test/lint/effect-rules.test.ts`.
//
// The newline trap of `eslint.config.mjs` applies: esquery does not parse a selector holding a newline and
// fails silently, so every pattern below is a one-line string.

const rule = (selector, message) => ({ selector, message });

// R09 (apps/web/CLAUDE.md → Effect & Server Component Patterns): a Server Component never wraps `runPromise`
// in `try/catch` for the read itself. The two named exceptions (the `AppLayer` construction failure, and a
// route that answers its own 500) are old sites on `eslint-suppressions.json`: a third is a decision for review.
export const NO_TRY_AROUND_RUN_PROMISE = [
  rule(
    "TryStatement > BlockStatement.block CallExpression[callee.name='runPromise']",
    "Never wrap `runPromise` in `try/catch` in a Server Component: resolve the failure inside the effect (`degradeSection`, `degradeIfPermanent`, or the subject's own `Effect.orDie`). The one exception is an `AppLayer` construction failure, which no in-effect guard sees (apps/web/CLAUDE.md). Rule: #3977, ledger row R09.",
  ),
];

// R10 (apps/web/CLAUDE.md): never a bare per-fetch `Effect.catch(() => Effect.succeed([]))`: it hides a broken
// subject behind an empty page. A section read goes through `degradeSection`, which logs the cause.
const CATCH_NAMES =
  "/^(catch|catchAll|catchCause|catchCauseIf|orElseSucceed)$/";
export const NO_BARE_CATCH_TO_EMPTY = [
  rule(
    `CallExpression[callee.object.name='Effect'][callee.property.name=${CATCH_NAMES}] > :matches(ArrowFunctionExpression, FunctionExpression)[body.type='CallExpression'][body.callee.property.name='succeed'][body.arguments.0.type='ArrayExpression'][body.arguments.0.elements.length=0]`,
    "Never a bare per-fetch `Effect.catch(() => Effect.succeed([]))`: it hides a broken subject behind an empty page. A section read goes through `degradeSection` (`lib/effect/degrade.ts`), which degrades and logs the cause (apps/web/CLAUDE.md). Rule: #3977, ledger row R10.",
  ),
  rule(
    `CallExpression[callee.object.name='Effect'][callee.property.name='orElseSucceed'] > :matches(ArrowFunctionExpression, FunctionExpression)[body.type='ArrayExpression'][body.elements.length=0]`,
    "Never a bare per-fetch `Effect.orElseSucceed(() => [])`: it hides a broken subject behind an empty page. A section read goes through `degradeSection` (`lib/effect/degrade.ts`), which degrades and logs the cause (apps/web/CLAUDE.md). Rule: #3977, ledger row R10.",
  ),
];

// R126 (apps/web/CLAUDE.md): a `try/catch` around a read calls `unstable_rethrow` first, and never tests for a
// `NEXT_` digest (`DYNAMIC_SERVER_USAGE` has none). Two halves: the digest test is banned outright, and a catch
// of a `try` that holds a `runPromise` starts with `unstable_rethrow(error)`.
const AROUND_A_READ =
  "TryStatement:has(CallExpression[callee.name='runPromise'])";
const RETHROW_MESSAGE =
  "A `catch` around a read calls `unstable_rethrow(error)` first: Next's own signals (a bailout, `notFound()`, a redirect) must pass through (apps/web/CLAUDE.md). Rule: #3977, ledger row R126.";
export const UNSTABLE_RETHROW_FIRST = [
  rule(
    "Literal[value=/^NEXT_(?!PUBLIC_)/]",
    "Never test for a `NEXT_` digest: `DYNAMIC_SERVER_USAGE` has none. Call `unstable_rethrow(error)` first (apps/web/CLAUDE.md). Rule: #3977, ledger row R126.",
  ),
  rule(
    "TemplateElement[value.raw=/^NEXT_(?!PUBLIC_)/]",
    "Never test for a `NEXT_` digest: `DYNAMIC_SERVER_USAGE` has none. Call `unstable_rethrow(error)` first (apps/web/CLAUDE.md). Rule: #3977, ledger row R126.",
  ),
  rule(
    "MemberExpression[property.name='digest']",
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
