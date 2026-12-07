// Two rules about how a test is written, shared by every workspace that runs Vitest (#4008, ledger rows
// R129 and R16, check 3 of #3941): each `eslint.config.mjs` imports this file, like
// `scripts/no-mock-own-module.mjs`.
//
// shortcut: both rules read the syntax. `process.env` held in a variable (`const env = process.env;
// env.X = 1`) is not seen, and a timeout constant that is imported (not declared in the file) is not
// resolved to its number. Upgrade with type information when a site needs it.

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

/** A member read `<object>.<name>` or `<object>["<name>"]`, whatever the object. */
const isMemberNamed = (node, name) =>
  node?.type === "MemberExpression" &&
  (node.computed ? node.property.type === "Literal" : true) &&
  nameOf(node.property) === name;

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

const WRITERS = {
  Object: ["assign", "defineProperty", "defineProperties"],
  Reflect: ["set", "deleteProperty", "defineProperty"],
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
        if (isInsideProcessEnv(node.left)) report(node);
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
          WRITERS[callee.object.name]?.includes(nameOf(callee.property)) &&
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
  return null;
};

/** The name of a non-computed property key (`timeout` and `"timeout"` are one key), else `null`. */
const keyOf = (property) =>
  property.type === "Property" && !property.computed
    ? nameOf(property.key)
    : null;

const hasTimeoutKey = (node) =>
  node?.type === "ObjectExpression" &&
  node.properties.some((property) => keyOf(property) === "timeout");

/** Whether reading the file alone shows a number: a literal, arithmetic on them, or a `const` of those. */
const isNumeric = (node, scope, depth = 0) => {
  if (!node || depth > 5) return false;
  if (node.type === "Literal") return typeof node.value === "number";
  if (node.type === "UnaryExpression")
    return isNumeric(node.argument, scope, depth + 1);
  if (node.type === "BinaryExpression")
    return (
      isNumeric(node.left, scope, depth + 1) &&
      isNumeric(node.right, scope, depth + 1)
    );
  if (node.type !== "Identifier") return false;
  for (let s = scope; s; s = s.upper) {
    const variable = s.set.get(node.name);
    if (variable) {
      const [definition] = variable.defs;
      return (
        definition?.node.type === "VariableDeclarator" &&
        definition.node.id === definition.name &&
        isNumeric(definition.node.init, s, depth + 1)
      );
    }
  }
  return false;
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
        const root = rootName(callee);
        const method =
          callee.type === "MemberExpression" && !callee.computed
            ? nameOf(callee.property)
            : null;
        if (TIMEOUT_OWNERS.has(root) && ["setTimeout", "slow"].includes(method))
          return report(node);
        if (!TEST_CALLEES.has(root)) return;
        // `test.describe.configure({ timeout })`.
        if (method === "configure" && hasTimeoutKey(args[0]))
          return report(node);
        // `test(name, fn, timeout)`, `test(name, { timeout }, fn)`, `beforeAll(fn, timeout)`: a number (or
        // a `const` of one) or an options object with a `timeout` key, after the name. Any other argument
        // is the body or an option that is no timeout (`{ retry: 2 }`, `{ box: true }`).
        const sawTimeout = args
          .slice(1)
          .some(
            (arg) =>
              hasTimeoutKey(arg) ||
              isNumeric(arg, context.sourceCode.getScope(node)),
          );
        if (sawTimeout) report(node);
      },
      Property: (node) => {
        if (TIMEOUT_CONFIG_KEYS.has(keyOf(node))) report(node);
      },
    };
  },
};

/** The rules, to spread into a workspace's `kcvv` plugin object: `rules: { ...TEST_PLUGIN_RULES, … }`. */
export const TEST_PLUGIN_RULES = {
  "no-process-env-write": noProcessEnvWrite,
  "no-test-timeout": noTestTimeout,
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
