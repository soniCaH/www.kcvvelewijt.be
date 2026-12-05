// `document.actions` spreads `prev` first (#3971, ledger row R120, apps/studio/CLAUDE.md).
//
// The Studio builds its Document Actions from Sanity's own list. An `actions` function that does not
// start from `prev` throws away Publish, Delete and every action a plugin adds: the editors lose a
// button and nothing fails. One rule shared by both studios (`apps/studio`, `apps/studio-staging`):
// each `eslint.config.mjs` imports this file and applies it to `sanity.config.ts`.
//
// What it reads: the `actions` property of a `document` object. Its value must be an inline function
// whose first parameter is a plain name, and everything that function returns must start from that
// name: an array whose first element is `...prev` (or `...prev.map(...)`), or an expression such as
// `prev.filter(...)`. A returned value inside a nested function does not count (it runs elsewhere).
//
// A block body must end in a `return`: a body that can fall through returns `undefined`
// for the types it does not handle, and Sanity then shows no actions at all.
//
// shortcut: the last statement is the test, so an `if`/`else` that returns in both branches is reported
// too (end it with a final `return`). A conditional, a reference (`actions: myActions`) or a function
// bound elsewhere is reported, not followed: write the function inline; upgrade to resolving the
// binding when a studio has a real reason to build its actions list outside `sanity.config.ts`. Only
// `document.actions` is read: an `actions` property under another key is not.
const FUNCTIONS = new Set([
  "ArrowFunctionExpression",
  "FunctionExpression",
  "FunctionDeclaration",
]);
const WRAPPERS = new Set([
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSNonNullExpression",
  "ChainExpression",
]);

const keyName = (property) => property?.key?.name ?? property?.key?.value;

// `prev`, `prev.map(...)`, `prev.filter(...).map(...)`: the name the expression starts from.
const rootName = (node) => {
  if (!node) return null;
  if (node.type === "Identifier") return node.name;
  if (node.type === "CallExpression") return rootName(node.callee);
  if (node.type === "MemberExpression") return rootName(node.object);
  if (WRAPPERS.has(node.type)) return rootName(node.expression);
  return null;
};

const unwrap = (node) =>
  node && WRAPPERS.has(node.type) ? unwrap(node.expression) : node;

// Every value a function returns: a concise body, or each `return` outside a nested function.
const returned = (node) => {
  if (Array.isArray(node)) return node.flatMap(returned);
  if (!node || typeof node.type !== "string") return [];
  if (node.type === "ReturnStatement") return [node.argument];
  if (FUNCTIONS.has(node.type)) return [];
  return Object.entries(node)
    .filter(([key]) => key !== "parent")
    .flatMap(([, value]) => returned(value));
};

const startsFrom = (name, expression) => {
  const node = unwrap(expression);
  if (node?.type === "ArrayExpression") {
    const [first] = node.elements;
    return first?.type === "SpreadElement" && rootName(first.argument) === name;
  }
  return rootName(node) === name;
};

export const studioActionsSpreadPrev = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      notInline:
        "`document.actions` is an inline function `(prev) => [...prev, …]`: a reference or another value cannot be checked and may drop Sanity's own actions (apps/studio/CLAUDE.md). Rule: #3971.",
      fallsThrough:
        "`document.actions` ends in a `return`: a body that can fall through returns `undefined` for the types it does not handle, and the Studio shows no actions there (apps/studio/CLAUDE.md). Rule: #3971.",
      notFirst:
        "`document.actions` spreads `prev` first: `(prev) => [...prev, MyAction]`. Without it Publish, Delete and the plugin actions are gone (apps/studio/CLAUDE.md). Rule: #3971.",
    },
  },
  create: (context) => ({
    Property: (node) => {
      if (keyName(node) !== "actions") return;
      const owner = node.parent?.parent;
      if (owner?.type !== "Property" || keyName(owner) !== "document") return;
      const fn = node.value;
      const [param] = FUNCTIONS.has(fn?.type) ? fn.params : [];
      if (!FUNCTIONS.has(fn?.type) || param?.type !== "Identifier") {
        context.report({ node, messageId: "notInline" });
        return;
      }
      if (fn.body.type === "BlockStatement") {
        const last = fn.body.body.at(-1);
        if (last?.type !== "ReturnStatement") {
          context.report({ node, messageId: "fallsThrough" });
          return;
        }
      }
      const results =
        fn.body.type === "BlockStatement" ? returned(fn.body) : [fn.body];
      if (
        results.length === 0 ||
        !results.every((result) => startsFrom(param.name, result))
      ) {
        context.report({ node, messageId: "notFirst" });
      }
    },
  }),
};
