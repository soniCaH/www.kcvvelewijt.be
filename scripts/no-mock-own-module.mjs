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
// `vi` and `sb` (Storybook's `sb.mock`) objects are read; `const { mock } = vi` or `vitest.mock(...)`
// is not, and neither is a first argument that is a plain variable. A template literal is judged by
// its fixed start (`@/lib/${name}` is ours), a `as const` or `satisfies` cast is looked through.
const OWN_SPECIFIER =
  /^(\.{1,2}(\/|$)|\/|@\/|@kcvv\/|@test-fixtures\/|@test-storybook\/)/;

// The string a mock names: `"./a"`, `import("./a")`, a template (its fixed start when it has
// expressions), with a `as const`, `satisfies` or `!` wrapper looked through.
export const specifierOf = (argument) => {
  if (argument?.type === "ImportExpression")
    return specifierOf(argument.source);
  if (
    argument?.type === "TSAsExpression" ||
    argument?.type === "TSSatisfiesExpression" ||
    argument?.type === "TSNonNullExpression"
  )
    return specifierOf(argument.expression);
  if (argument?.type === "Literal" && typeof argument.value === "string")
    return argument.value;
  if (argument?.type === "TemplateLiteral")
    return argument.quasis[0].value.cooked;
  return null;
};

const MOCKERS = new Set(["vi", "sb"]);

const isMockCall = ({ callee }) =>
  callee.type === "MemberExpression" &&
  callee.object.type === "Identifier" &&
  MOCKERS.has(callee.object.name) &&
  !callee.computed &&
  (callee.property.name === "mock" || callee.property.name === "doMock");

/** @type {import("eslint").Rule.RuleModule} */
export const noMockOwnModule = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      ownModule:
        "`{{caller}}.{{method}}` of `{{specifier}}`: a test never fakes a module this repo owns. Run the real module and fake the edge below it (the network, a third-party widget; Sanity is `SanityService.layerTest`). Rule: docs/agents/testing-ops.md, #3968.",
    },
  },
  create: (context) => ({
    CallExpression: (node) => {
      if (!isMockCall(node)) return;
      const specifier = specifierOf(node.arguments[0]);
      if (specifier === null || !OWN_SPECIFIER.test(specifier)) return;
      context.report({
        node: node.arguments[0],
        messageId: "ownModule",
        data: {
          caller: node.callee.object.name,
          method: node.callee.property.name,
          specifier,
        },
      });
    },
  }),
};
