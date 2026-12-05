// `createPreviewAction(...)` is called once, at module level, in each studio's `sanity.config.ts`
// (#3971, ledger row R121, packages/sanity-studio/CLAUDE.md).
//
// The factory builds a React component. Called inside the `actions` function it would build a new
// component on every call and remount the "Voorbeeld" button; called twice at module level there are
// two buttons or a dead one; never called, the studio has no preview button at all and nothing says
// so. ESLint cannot count calls with a selector, so this small rule counts them: every call inside a
// function is red, every module-level call after the first is red, and a file with no module-level
// call is red. One rule shared by both studios; each `eslint.config.mjs` applies it to
// `sanity.config.ts` only.
//
// shortcut: a call is `createPreviewAction(...)` or `x.createPreviewAction(...)`; an alias
// (`const make = createPreviewAction`) is not followed, upgrade when a studio starts doing that.
const FUNCTIONS = new Set([
  "ArrowFunctionExpression",
  "FunctionExpression",
  "FunctionDeclaration",
]);
const NAME = "createPreviewAction";

const isPreviewActionCall = (node) => {
  const { callee } = node;
  return (
    callee?.name === NAME ||
    (callee?.type === "MemberExpression" &&
      (callee.property?.name === NAME || callee.property?.value === NAME))
  );
};

export const studioPreviewActionOnce = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      inFunction:
        "`createPreviewAction(...)` is called once, at module level in `sanity.config.ts`: a call inside a function remounts the action on every render (packages/sanity-studio/CLAUDE.md). Rule: #3971.",
      second:
        "`createPreviewAction(...)` is called once, at module level in `sanity.config.ts`: this is a second call (packages/sanity-studio/CLAUDE.md). Rule: #3971.",
      missing:
        '`sanity.config.ts` calls `createPreviewAction(...)` once, at module level: this file never does, so the studio has no "Voorbeeld" button (packages/sanity-studio/CLAUDE.md). Rule: #3971.',
    },
  },
  create: (context) => {
    const moduleCalls = [];
    return {
      CallExpression: (node) => {
        if (!isPreviewActionCall(node)) return;
        const insideFunction = context.sourceCode
          .getAncestors(node)
          .some((ancestor) => FUNCTIONS.has(ancestor.type));
        if (insideFunction) context.report({ node, messageId: "inFunction" });
        else moduleCalls.push(node);
      },
      "Program:exit": (program) => {
        if (moduleCalls.length === 0) {
          context.report({ node: program, messageId: "missing" });
        }
        moduleCalls
          .slice(1)
          .forEach((node) => context.report({ node, messageId: "second" }));
      },
    };
  },
};
