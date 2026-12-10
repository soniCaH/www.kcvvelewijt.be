// Rules about how a test is written, shared by every workspace that runs Vitest (#4008, ledger rows
// R129 and R16, check 3 of #3941): each `eslint.config.mjs` imports this file, like
// `scripts/no-mock-own-module.mjs`. A third, `no-mock-sanity-client` (#4126), is wired in `apps/web` only.
//
// shortcut: both rules read the syntax of one file. `process.env` held in a variable (`const env =
// process.env; env.X = 1`) is not seen. A timeout is resolved through a `const` declared in the same file (a
// number, arithmetic on numbers, an options object literal); a constant that is imported, or an options
// object built with a spread or a call, is not resolved. Upgrade with type information when a site needs it.

import { specifierOf } from "./no-mock-own-module.mjs";

const TEST_CALLEES = new Set([
  "it",
  "test",
  "describe",
  "suite",
  "bench",
  "beforeAll",
  "beforeEach",
  "afterAll",
  "afterEach",
]);
// Objects whose `setTimeout()` and `slow()` change a test's own timeout.
const TIMEOUT_OWNERS = new Set([
  "test",
  "it",
  "vi",
  "vitest",
  "jest",
  "testInfo",
]);
const TIMEOUT_CONFIG_KEYS = new Set([
  "testTimeout",
  "hookTimeout",
  "teardownTimeout",
]);

const isNamed = (node, name) =>
  node?.type === "Identifier" && node.name === name;

/** The name a property or member is read by: `env` for `.env` and for `["env"]`, else `null`. */
const nameOf = (node) => {
  if (node.type === "Identifier") return node.name;
  return node.type === "Literal" && typeof node.value === "string"
    ? node.value
    : null;
};

/** The name a member is read by: `env` for `.env` and for `["env"]`; `null` for `[name]`, which is not known. */
const memberName = (node) => {
  if (node?.type !== "MemberExpression") return null;
  return node.computed
    ? node.property.type === "Literal" &&
      typeof node.property.value === "string"
      ? node.property.value
      : null
    : nameOf(node.property);
};

/** A member read `<object>.<name>` or `<object>["<name>"]`, whatever the object. */
const isMemberNamed = (node, name) => memberName(node) === name;

// `process.env`, `process["env"]`, `globalThis.process.env` or `global.process.env`.
const isProcessEnv = (node) =>
  isMemberNamed(node, "env") &&
  (isNamed(node.object, "process") ||
    (isMemberNamed(node.object, "process") &&
      (isNamed(node.object.object, "globalThis") ||
        isNamed(node.object.object, "global"))));

// `process.env` itself or any property read off it: `process.env.X`, `process.env["X"]`.
const isInsideProcessEnv = (node) =>
  isProcessEnv(node) ||
  (node?.type === "MemberExpression" && isProcessEnv(node.object));

const WRITERS = new Map([
  ["Object", ["assign", "defineProperty", "defineProperties"]],
  ["Reflect", ["set", "deleteProperty", "defineProperty"]],
]);

/** Whether a write target, a destructuring pattern included, has a leaf inside `process.env`. */
const writesProcessEnv = (target) => {
  switch (target?.type) {
    case "ObjectPattern":
      return target.properties.some((property) =>
        writesProcessEnv(
          property.type === "RestElement" ? property : property.value,
        ),
      );
    case "ArrayPattern":
      return target.elements.some(writesProcessEnv);
    case "RestElement":
      return writesProcessEnv(target.argument);
    case "AssignmentPattern":
      return writesProcessEnv(target.left);
    default:
      return isInsideProcessEnv(target);
  }
};

/** @type {import("eslint").Rule.RuleModule} */
export const noProcessEnvWrite = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      write:
        "A test never writes `process.env`: set it with `vi.stubEnv(name, value)` and restore it with `vi.unstubAllEnvs()` in `afterEach` (a delete is `vi.stubEnv(name, undefined)`). A global one goes in `test.env` of the Vitest config. Rule: apps/web/CLAUDE.md, #4008.",
    },
  },
  create: (context) => {
    const report = (node) => context.report({ node, messageId: "write" });
    return {
      AssignmentExpression: (node) => {
        if (writesProcessEnv(node.left)) report(node);
      },
      UpdateExpression: (node) => {
        if (isInsideProcessEnv(node.argument)) report(node);
      },
      UnaryExpression: (node) => {
        if (node.operator === "delete" && isInsideProcessEnv(node.argument))
          report(node);
      },
      CallExpression: (node) => {
        const { callee } = node;
        if (
          callee.type === "MemberExpression" &&
          callee.object.type === "Identifier" &&
          WRITERS.get(callee.object.name)?.includes(memberName(callee)) &&
          isProcessEnv(node.arguments[0])
        )
          report(node);
      },
    };
  },
};

// The name a call starts from: `it` in `it(...)`, `it.skip(...)`, `it.each(rows)(...)`, `test.describe(...)`.
const rootName = (callee) => {
  if (callee.type === "Identifier") return callee.name;
  if (callee.type === "MemberExpression") return rootName(callee.object);
  if (callee.type === "CallExpression") return rootName(callee.callee);
  if (callee.type === "TaggedTemplateExpression") return rootName(callee.tag);
  return null;
};

/** The name of a non-computed property key (`timeout` and `"timeout"` are one key), else `null`. */
const keyOf = (property) =>
  property.type === "Property" && !property.computed
    ? nameOf(property.key)
    : null;

/**
 * The value an expression has in this file, with the scope it is read in: the expression itself, or, for an
 * identifier, the initializer of the `const` it names (a few steps deep). `null` when that is not in the file.
 */
const valueOf = (node, scope, depth = 0) => {
  if (!node || depth > 5) return null;
  if (node.type !== "Identifier") return { node, scope };
  for (let s = scope; s; s = s.upper) {
    const variable = s.set.get(node.name);
    if (variable) {
      const [definition] = variable.defs;
      return definition?.node.type === "VariableDeclarator" &&
        definition.node.id === definition.name
        ? valueOf(definition.node.init, s, depth + 1)
        : null;
    }
  }
  return null;
};

const hasTimeoutKey = (node, scope) => {
  const value = valueOf(node, scope)?.node;
  return (
    value?.type === "ObjectExpression" &&
    value.properties.some((property) => keyOf(property) === "timeout")
  );
};

/** Whether reading the file alone shows a number: a literal, arithmetic on them, or a `const` of those. */
const isNumeric = (expression, scope, depth = 0) => {
  const value = valueOf(expression, scope);
  if (!value || depth > 5) return false;
  const { node } = value;
  if (node.type === "Literal") return typeof node.value === "number";
  if (node.type === "UnaryExpression")
    return isNumeric(node.argument, value.scope, depth + 1);
  return (
    node.type === "BinaryExpression" &&
    isNumeric(node.left, value.scope, depth + 1) &&
    isNumeric(node.right, value.scope, depth + 1)
  );
};

/** @type {import("eslint").Rule.RuleModule} */
export const noTestTimeout = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      timeout:
        "Never raise a test's timeout to make room: find the slow step and fix it (collect violations and assert once, put a delay on fake timers, hoist the import). A timeout that is there for a real reason goes on the allow list of this rule in `eslint.config.mjs`, with its reason. Rule: apps/web/CLAUDE.md, #3143, #4008.",
    },
  },
  create: (context) => {
    const report = (node) => context.report({ node, messageId: "timeout" });
    return {
      CallExpression: (node) => {
        const { callee, arguments: args } = node;
        const scope = context.sourceCode.getScope(node);
        const root = rootName(callee);
        const method = memberName(callee);
        if (TIMEOUT_OWNERS.has(root) && ["setTimeout", "slow"].includes(method))
          return report(node);
        if (!TEST_CALLEES.has(root)) return;
        // `test.describe.configure({ timeout })`.
        if (method === "configure" && hasTimeoutKey(args[0], scope))
          return report(node);
        // `test(name, fn, timeout)`, `test(name, { timeout }, fn)`, `beforeAll(fn, timeout)`: a number or an
        // options object with a `timeout` key (each literal, or a `const` of this file), after the name. Any other argument
        // is the body or an option that is no timeout (`{ retry: 2 }`, `{ box: true }`).
        const sawTimeout = args
          .slice(1)
          .some((arg) => hasTimeoutKey(arg, scope) || isNumeric(arg, scope));
        if (sawTimeout) report(node);
      },
      Property: (node) => {
        if (TIMEOUT_CONFIG_KEYS.has(keyOf(node))) report(node);
      },
    };
  },
};

/**
 * `vi.mock("@sanity/client", …)` fakes the library under `SanityService.layer`, so the test that uses it
 * runs a page, route, action or data module through the real `runPromise` and its `ManagedRuntime`:
 * the door #3944 rule 2 closes. A test gives a loader `SanityService.layerTest` instead. The one file
 * that tests the real layer is the allow list of the block that enables this rule.
 *
 * shortcut: only `vi.mock` and `vi.doMock` of the exact specifier are read (a template literal and a
 * `import("@sanity/client")` argument count, a variable does not). A mock of another package that wraps
 * the client is not seen. Upgrade when a site needs it.
 *
 * @type {import("eslint").Rule.RuleModule}
 */
export const noMockSanityClient = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      sanityClient:
        "`vi.{{method}}` of `@sanity/client`: a test never goes through the `ManagedRuntime` behind `runPromise` (#3944 rule 2). Give a loader or a data function `SanityService.layerTest` (`BffService.layerTest` for the BFF) and call it; the thin page, route or action is covered by E2E. Only `lib/sanity/tests/sanity-service.test.ts` tests the real layer. Rule: apps/web/CLAUDE.md, #4126.",
    },
  },
  create: (context) => ({
    CallExpression: ({ callee, arguments: args }) => {
      if (
        callee.type !== "MemberExpression" ||
        callee.computed ||
        !isNamed(callee.object, "vi") ||
        !["mock", "doMock"].includes(callee.property.name) ||
        specifierOf(args[0]) !== "@sanity/client"
      )
        return;
      context.report({
        node: args[0],
        messageId: "sanityClient",
        data: { method: callee.property.name },
      });
    },
  }),
};

/** The rules, to spread into a workspace's `kcvv` plugin object: `rules: { ...TEST_PLUGIN_RULES, … }`. */
export const TEST_PLUGIN_RULES = {
  "no-process-env-write": noProcessEnvWrite,
  "no-test-timeout": noTestTimeout,
  "no-mock-sanity-client": noMockSanityClient,
};

const ANY_FILE = ["**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts}"];
const TEST_FILES = [
  "**/*.{test,spec}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}",
  "**/{test,tests,__tests__}/**",
];

/**
 * The config blocks every Vitest workspace gets. `kcvv` is the workspace's plugin object.
 * `timeoutAllowList` maps a file to the reason its timeout is on purpose; it becomes the `ignores` of the
 * timeout block, and the ratchet pins it (`scripts/eslint-allow-lists.json`), so an entry can only go.
 */
export const testRulesConfig = ({ kcvv, timeoutAllowList = {} }) => [
  {
    files: TEST_FILES,
    plugins: { kcvv },
    rules: { "kcvv/no-process-env-write": "error" },
  },
  {
    files: ANY_FILE,
    ignores: Object.keys(timeoutAllowList),
    plugins: { kcvv },
    rules: { "kcvv/no-test-timeout": "error" },
  },
];
