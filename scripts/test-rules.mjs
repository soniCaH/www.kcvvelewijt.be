// Two rules about how a test is written, shared by every workspace that runs Vitest (#4008, ledger rows
// R129 and R16, check 3 of #3941): each `eslint.config.mjs` imports this file, like
// `scripts/no-mock-own-module.mjs`.
//
// shortcut: both rules read the syntax, not the values. `process.env` held in a variable
// (`const env = process.env; env.X = 1`) is not seen, and a timeout held in a variable is judged by where it
// sits (the third argument of a test call), not by its number. Upgrade with scope analysis when a site needs it.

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
const HOOKS = new Set(["beforeAll", "beforeEach", "afterAll", "afterEach"]);
const TIMEOUT_CONFIG_KEYS = new Set([
  "testTimeout",
  "hookTimeout",
  "teardownTimeout",
]);

const isNamed = (node, name) =>
  node?.type === "Identifier" && node.name === name;

// `process.env`, `globalThis.process.env` or `global.process.env`.
const isProcessEnv = (node) =>
  node?.type === "MemberExpression" &&
  !node.computed &&
  isNamed(node.property, "env") &&
  (isNamed(node.object, "process") ||
    (node.object.type === "MemberExpression" &&
      !node.object.computed &&
      isNamed(node.object.property, "process") &&
      (isNamed(node.object.object, "globalThis") ||
        isNamed(node.object.object, "global"))));

// `process.env` itself or any property read off it: `process.env.X`, `process.env["X"]`.
const isInsideProcessEnv = (node) =>
  isProcessEnv(node) ||
  (node?.type === "MemberExpression" && isProcessEnv(node.object));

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
          isNamed(callee.object, "Object") &&
          ["assign", "defineProperty", "defineProperties"].includes(
            callee.property.name,
          ) &&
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

const isFunction = (node) =>
  node?.type === "ArrowFunctionExpression" ||
  node?.type === "FunctionExpression";

const hasTimeoutKey = (node) =>
  node?.type === "ObjectExpression" &&
  node.properties.some(
    (property) =>
      property.type === "Property" &&
      (isNamed(property.key, "timeout") ||
        (property.key.type === "Literal" && property.key.value === "timeout")),
  );

const keyName = ({ key }) => (key.type === "Identifier" ? key.name : key.value);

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
        if (
          callee.type === "MemberExpression" &&
          !callee.computed &&
          ["setTimeout", "slow"].includes(callee.property.name) &&
          ["test", "it", "vi", "vitest", "jest"].includes(root)
        ) {
          report(node);
          return;
        }
        if (!TEST_CALLEES.has(root)) return;
        // `test(name, fn, timeout)`, `test(name, { timeout }, fn)`; a hook is `beforeAll(fn, timeout)`.
        const extra = HOOKS.has(root)
          ? args.slice(1).filter((arg) => !isFunction(arg))
          : args.slice(2).filter((arg) => !isFunction(arg));
        if (extra.length > 0 || hasTimeoutKey(args[1])) report(node);
      },
      Property: (node) => {
        if (!node.computed && TIMEOUT_CONFIG_KEYS.has(keyName(node)))
          report(node);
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
