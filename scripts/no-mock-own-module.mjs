// A test fakes an edge, never a module this repo owns (#3968, ledger row R141, check 3 of #3941).
//
// `vi.mock(path)` and `vi.doMock(path)` replace a module for the whole test file. When the path is
// one of ours, the test no longer runs the code it claims to cover, and a refactor that keeps the
// behaviour still breaks it. The edges that may be faked are third parties: the Sanity client
// library, the network, a widget that loads someone else's script (Turnstile, the map embed).
// Render the real child, and fake the edge below it. The rule and the edges: docs/agents/testing-ops.md.
//
// One rule shared by every workspace that runs Vitest: each `eslint.config.mjs` imports this file.
//
// shortcut: "own" is decided by the specifier text (`./`, `../`, `/`, `@/`, `@kcvv/`, and the web
// test aliases), not by resolving it. A new path alias must be added to OWN_SPECIFIER. Only the
// `vi` object is read; `const { mock } = vi` or `vitest.mock(...)` is not.
const OWN_SPECIFIER =
  /^(\.{1,2}(\/|$)|\/|@\/|@kcvv\/|@test-fixtures\/|@test-storybook\/)/;

// The string a mock names: `"./a"`, a template without expressions, or `import("./a")`.
const specifierOf = (argument) => {
  if (argument?.type === "ImportExpression")
    return specifierOf(argument.source);
  if (argument?.type === "Literal" && typeof argument.value === "string")
    return argument.value;
  if (argument?.type === "TemplateLiteral" && argument.expressions.length === 0)
    return argument.quasis[0].value.cooked;
  return null;
};

const isViMockCall = ({ callee }) =>
  callee.type === "MemberExpression" &&
  callee.object.type === "Identifier" &&
  callee.object.name === "vi" &&
  !callee.computed &&
  (callee.property.name === "mock" || callee.property.name === "doMock");

/** @type {import("eslint").Rule.RuleModule} */
export const noMockOwnModule = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      ownModule:
        "`vi.{{method}}` of `{{specifier}}`: a test never fakes a module this repo owns. Run the real module and fake the edge below it (the Sanity client library, the network, a third-party widget). Rule: docs/agents/testing-ops.md, #3968.",
    },
  },
  create: (context) => ({
    CallExpression: (node) => {
      if (!isViMockCall(node)) return;
      const specifier = specifierOf(node.arguments[0]);
      if (specifier === null || !OWN_SPECIFIER.test(specifier)) return;
      context.report({
        node: node.arguments[0],
        messageId: "ownModule",
        data: { method: node.callee.property.name, specifier },
      });
    },
  }),
};
