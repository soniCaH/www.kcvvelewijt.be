// The lint bans on the old Effect shapes (#3977, decisions #3938, #3943, #3944, #3956, #3959).
//
// One file shared by every workspace that writes Effect code: each `eslint.config.mjs` imports the rules it
// needs and decides which files each one covers. The shape they hold is `Context.Service` class with
// `static readonly` layers, id `@kcvv/<workspace>/<ClassName>`, a name that ends in `Service`, every
// own error a `Schema.TaggedError`, and nothing below a handler group asking for a service by tag. The
// rules are proven on a bad and a good sample per ban in each workspace's lint fixture tests, and the old
// sites sit on the workspace's `eslint-suppressions.json` (docs/agents/module-borders.md).
//
// The newline trap of `eslint.config.mjs` applies to the selectors: esquery does not parse a selector holding
// a newline and fails silently, so every selector below is a one-line string.

const rule = (selector, message) => ({ selector, message });

// -- Selectors (for `no-restricted-syntax`, one rule id each) --------------------------------------

// #3943 rule 5: every error of our own is a `Schema.TaggedError`. A class that extends `Error`, or
// `Data.TaggedError(...)` / `Data.Error`, is the old shape: both still compile on Effect 4.
export const NO_OWN_ERROR_CLASS = [
  rule(
    ":matches(ClassDeclaration, ClassExpression)[superClass.name=/^Error$/]",
    "An error of our own is a `Schema.TaggedError` class, never `extends Error` (#3943 rule 5). Rule: #3977.",
  ),
  rule(
    ":matches(ClassDeclaration, ClassExpression) > CallExpression.superClass > MemberExpression.callee[object.name='Data'][property.name=/^(TaggedError|Error)$/]",
    "An error of our own is a `Schema.TaggedError` class, never `Data.TaggedError` (#3943 rule 5). Rule: #3977.",
  ),
  rule(
    ":matches(ClassDeclaration, ClassExpression) > MemberExpression.superClass[object.name='Data'][property.name=/^(TaggedError|Error)$/]",
    "An error of our own is a `Schema.TaggedError` class, never `Data.Error` (#3943 rule 5). Rule: #3977.",
  ),
];

// #3943 rule 2: a layer is `layer`, `layerWithoutDependencies`, `layerTest` or `layerMemory`, a `static
// readonly` member of its service class. `*Live` goes. A name is a layer's when its initialiser builds one:
// `isLive = matches.some(...)` is a boolean and stays legal.
const BUILDS_A_LAYER =
  ":has(MemberExpression[object.name=/^(Layer|HttpApiBuilder)$/])";
const LIVE_MESSAGE =
  "A layer name does not end in `Live`: a service's layers are `static readonly layer` / `layerWithoutDependencies` / `layerTest` / `layerMemory` on its class (#3943 rule 2). Rule: #3977.";
export const NO_LIVE_LAYER_NAME = [
  rule(`VariableDeclarator[id.name=/Live$/]${BUILDS_A_LAYER}`, LIVE_MESSAGE),
  rule(`PropertyDefinition[key.name=/Live$/]${BUILDS_A_LAYER}`, LIVE_MESSAGE),
];

// #3944 rule 4: `Date.now()` and `new Date()` read the clock through `Clock.currentTimeMillis` (or
// `DateTime.now`) in Effect code, and a pure function takes `now` as a required input. One file builds the
// gate: the config block that applies this leaves it out. `new Date(x)` with an argument is a pure conversion.
export const NO_DIRECT_TIME = [
  rule(
    "CallExpression[callee.object.name='Date'][callee.property.name='now']",
    "No `Date.now()` in apps/api: read `Clock.currentTimeMillis` in Effect code, or take `now` as a required argument (#3944 rule 4). One file is exempt: the Durable Object that builds the gate. Rule: #3977.",
  ),
  rule(
    "NewExpression[callee.name='Date'][arguments.length=0]",
    "No `new Date()` in apps/api: read `DateTime.now` / `Clock.currentTimeMillis` in Effect code, or take `now` as a required argument (#3944 rule 4). One file is exempt: the Durable Object that builds the gate. Rule: #3977.",
  ),
  rule(
    "CallExpression[callee.name='Date']",
    "No `Date()` in apps/api: it is the current time as a string. Read the clock through `Clock` (#3944 rule 4). Rule: #3977.",
  ),
];

// R118 (#3959): a handler never calls `Effect.orDie`. A typed error keeps its declared status, a defect is a 500.
export const NO_OR_DIE_IN_HANDLER = [
  rule(
    "MemberExpression[object.name='Effect'][property.name=/^orDie(With)?$/]",
    "No `Effect.orDie` in an HttpApiGroup handler: a typed error keeps its declared status, a defect is a 500 (apps/api/CLAUDE.md, #3959 R118). Rule: #3977.",
  ),
];

// R124 and R17 (packages/api-contract/CLAUDE.md, apps/api/CLAUDE.md): a schema file imports Effect Schema as
// `import { Schema as S } from "effect"`, and declares no `S.Unknown` (the `S.Array(S.Unknown)` wrapper of
// resilient per-item decoding is the one use).
export const SCHEMA_IMPORT_ALIAS = [
  rule(
    "ImportDeclaration[source.value='effect'] > ImportSpecifier[imported.name='Schema']:not([local.name='S'])",
    'Import Effect Schema as `import { Schema as S } from "effect"`, no other alias (packages/api-contract/CLAUDE.md). Rule: #3977, ledger row R124.',
  ),
  rule(
    "ImportDeclaration[source.value=/^(effect\\x2FSchema|@effect\\x2Fschema|zod|valibot|yup|joi|ajv|superstruct|io-ts|arktype|@sinclair\\x2Ftypebox)(\\x2F|$)/]",
    'A schema file uses Effect Schema, imported as `import { Schema as S } from "effect"`: no other schema library (packages/api-contract/CLAUDE.md). Rule: #3977, ledger row R124.',
  ),
  rule(
    "ImportDeclaration[source.value='effect'] > ImportNamespaceSpecifier",
    'Import Effect Schema as `import { Schema as S } from "effect"`, not as a namespace (packages/api-contract/CLAUDE.md). Rule: #3977, ledger row R124.',
  ),
];
export const NO_SCHEMA_UNKNOWN = [
  rule(
    "MemberExpression[object.name='S'][property.name='Unknown']:not(CallExpression[callee.object.name='S'][callee.property.name='Array'] > MemberExpression)",
    "No `S.Unknown` in a contract or PSD schema: declare only the fields that are read. The one use is the `S.Array(S.Unknown)` wrapper that decodes items one by one (apps/api/CLAUDE.md). Rule: #3977, ledger row R17.",
  ),
];

// -- Rule modules -----------------------------------------------------------------------------------

const isMember = (node, objectPattern, property) =>
  node?.type === "MemberExpression" &&
  !node.computed &&
  node.object.type === "Identifier" &&
  objectPattern.test(node.object.name) &&
  node.property.name === property;

const isContextService = (node) =>
  isMember(node, /^(Context|ServiceMap)$/, "Service");

// `Context.Service<Self, Shape>()("id", { ... })`: the innermost callee of the call chain.
const innermostCallee = (node) =>
  node?.type === "CallExpression" ? innermostCallee(node.callee) : node;

/** A class whose `extends` is the `Context.Service<...>()("id")` call chain. */
const isServiceClass = (node) =>
  node.superClass?.type === "CallExpression" &&
  isContextService(innermostCallee(node.superClass));

/** The type arguments of the `Context.Service<Self, Shape>()` call chain: the service interface. */
const serviceTypeArguments = (call) =>
  call?.type === "CallExpression"
    ? [
        ...(call.typeArguments?.params ?? []),
        ...serviceTypeArguments(call.callee),
      ]
    : [];

const walk = (node, visitorKeys, visit) => {
  visit(node);
  for (const key of visitorKeys[node.type] ?? []) {
    const child = node[key];
    for (const item of Array.isArray(child) ? child : [child])
      if (item && typeof item.type === "string") walk(item, visitorKeys, visit);
  }
};

/**
 * #3943 rules 1, 3 and 11: a service is a `Context.Service` class, its id is `@kcvv/<workspace>/<ClassName>`,
 * its name ends in `Service`, and its layers are `static` members named `layer…`.
 * Option `{ workspace }`: `api`, `web` or `api-contract`.
 *
 * shortcut: the layer check reads the class body only, so a layer built beside the class
 * (`Layer.effect(X, …)` in another file) shows up as a missing static member, not as its own break. Revisit
 * when a slice moves a service and leaves its layer behind.
 * @type {import("eslint").Rule.RuleModule}
 */
export const effectServiceShape = {
  meta: {
    type: "problem",
    schema: [
      {
        type: "object",
        properties: { workspace: { type: "string" } },
        required: ["workspace"],
        additionalProperties: false,
      },
    ],
    messages: {
      className:
        "`{{name}}` is a service: its class name ends in `Service` (#3943 rule 11). Rule: #3977.",
      serviceId:
        "The id of `{{name}}` is `{{expected}}`, not `{{actual}}`: `@kcvv/<workspace>/<ClassName>` (#3943 rule 3). Rule: #3977.",
      staticLayer:
        "`{{name}}` has no `static readonly layer` member: a service holds its layers on its class, as `layer`, `layerWithoutDependencies`, `layerTest` or `layerMemory` (#3943 rules 1 and 2). Rule: #3977.",
      notAClass:
        'A service is a class: `class X extends Context.Service<X, Shape>()("@kcvv/<workspace>/X") {}`, not `Context.Service(...)` held in a value (#3943 rule 1). Rule: #3977.',
    },
  },
  create: (context) => {
    const workspace = context.options[0]?.workspace;
    const checkClass = (node) => {
      if (!isServiceClass(node)) return;
      const name = node.id?.name ?? "<anonymous>";
      if (!name.endsWith("Service"))
        context.report({
          node: node.id ?? node,
          messageId: "className",
          data: { name },
        });
      const id = node.superClass.arguments[0];
      const actual = id?.type === "Literal" ? String(id.value) : null;
      const expected = `@kcvv/${workspace}/${name}`;
      if (actual !== expected)
        context.report({
          node: id ?? node.superClass,
          messageId: "serviceId",
          data: { name, expected, actual: actual ?? "(not a string literal)" },
        });
      const hasStaticLayer = node.body.body.some(
        (member) =>
          member.static &&
          !member.computed &&
          /^layer/.test(member.key?.name ?? ""),
      );
      if (!hasStaticLayer)
        context.report({
          node: node.id ?? node,
          messageId: "staticLayer",
          data: { name },
        });
    };
    return {
      ClassDeclaration: checkClass,
      ClassExpression: checkClass,
      VariableDeclarator: (node) => {
        if (
          node.init?.type === "CallExpression" &&
          isContextService(innermostCallee(node.init))
        )
          context.report({ node, messageId: "notAClass" });
      },
    };
  },
};

/** The ancestors of `node`, nearest first. */
const ancestors = (node) =>
  node.parent ? [node.parent, ...ancestors(node.parent)] : [];

const isLayerConstructor = (callee) =>
  callee?.type === "MemberExpression" &&
  callee.object.type === "Identifier" &&
  callee.object.name === "Layer";

/**
 * R26 (docs/agents/code-patterns.md): an Effect service has no `throw`; its errors are typed in the error
 * channel. A `throw` counts inside the service class, and inside a `Layer.*(Service, …)` call whose first
 * argument is a service class declared in the same file (the old shape, with the layer beside the class).
 * @type {import("eslint").Rule.RuleModule}
 */
export const noThrowInEffectService = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      throwInService:
        "An Effect service never throws: fail in the error channel with a `Schema.TaggedError` (`Effect.fail`, `Effect.try`). Rule: #3977, ledger row R26.",
    },
  },
  create: (context) => {
    const serviceClasses = new Set();
    const serviceNames = new Set();
    const throws = [];
    const noteClass = (node) => {
      if (!isServiceClass(node)) return;
      serviceClasses.add(node);
      if (node.id) serviceNames.add(node.id.name);
    };
    return {
      ClassDeclaration: noteClass,
      ClassExpression: noteClass,
      ThrowStatement: (node) => throws.push(node),
      "Program:exit": () => {
        for (const node of throws) {
          const inService = ancestors(node).some(
            (ancestor) =>
              serviceClasses.has(ancestor) ||
              (ancestor.type === "CallExpression" &&
                isLayerConstructor(ancestor.callee) &&
                ancestor.arguments[0]?.type === "Identifier" &&
                serviceNames.has(ancestor.arguments[0].name)),
          );
          if (inService) context.report({ node, messageId: "throwInService" });
        }
      },
    };
  },
};

const PROMISE_TYPES = new Set(["Promise", "PromiseLike"]);

/**
 * R136 (docs/agents/code-patterns.md): an Effect service interface has no `Promise`. The interface is the
 * type argument of `Context.Service<Self, Shape>()`; a local `interface` or `type` it names is read too.
 * @type {import("eslint").Rule.RuleModule}
 */
export const noPromiseInEffectService = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      promiseInService:
        "An Effect service interface has no `{{name}}`: a method returns an `Effect` with a typed error (wrap a promise inside the layer with `Effect.tryPromise`). Rule: #3977, ledger row R136.",
    },
  },
  create: (context) => {
    const declarations = new Map();
    const interfaces = [];
    const noteDeclaration = (node) => declarations.set(node.id.name, node);
    return {
      TSInterfaceDeclaration: noteDeclaration,
      TSTypeAliasDeclaration: noteDeclaration,
      ClassDeclaration: (node) => {
        if (isServiceClass(node))
          interfaces.push(...serviceTypeArguments(node.superClass));
      },
      ClassExpression: (node) => {
        if (isServiceClass(node))
          interfaces.push(...serviceTypeArguments(node.superClass));
      },
      "Program:exit": () => {
        const { visitorKeys } = context.sourceCode;
        const seen = new Set();
        const read = (root) =>
          walk(root, visitorKeys, (node) => {
            if (
              node.type !== "TSTypeReference" ||
              node.typeName.type !== "Identifier"
            )
              return;
            const { name } = node.typeName;
            if (PROMISE_TYPES.has(name))
              return context.report({
                node,
                messageId: "promiseInService",
                data: { name },
              });
            const local = declarations.get(name);
            if (local && !seen.has(local)) {
              seen.add(local);
              read(local);
            }
          });
        interfaces.forEach(read);
      },
    };
  },
};

const SERVICE_NAME = /(Service|Tag)$/;

const isGroupCall = (node) =>
  node?.type === "CallExpression" &&
  isMember(node.callee, /^HttpApiBuilder$/, "group");

// `Effect.gen`, `Effect.fn`, `Effect.fnUntraced` and `Effect.fn("name")`: what wraps a generator body.
const isEffectWrapper = (callee) =>
  isMember(callee, /^Effect$/, "gen") ||
  isMember(callee, /^Effect$/, "fn") ||
  isMember(callee, /^Effect$/, "fnUntraced") ||
  (callee?.type === "CallExpression" &&
    isMember(callee.callee, /^Effect$/, "fn"));

/** A function that is the build function of an `HttpApiBuilder.group(Api, "name", build)` call. */
const isGroupBuild = (fn) => {
  const parent = fn.parent;
  if (isGroupCall(parent) && parent.arguments[2] === fn) return true;
  if (
    parent?.type === "CallExpression" &&
    parent.arguments[0] === fn &&
    isEffectWrapper(parent.callee)
  ) {
    const up = parent.parent;
    if (isGroupCall(up) && up.arguments[2] === parent) return true;
    if (up?.type === "ArrowFunctionExpression" && up.body === parent)
      return isGroupBuild(up);
  }
  return false;
};

const FUNCTIONS = new Set([
  "FunctionExpression",
  "ArrowFunctionExpression",
  "FunctionDeclaration",
]);

/**
 * #3956: nothing below a handler group asks for a service by tag. A `yield*` of a service class (a name that
 * ends in `Service`, or the old `Tag`) is legal in the build function of `HttpApiBuilder.group` and nowhere
 * else in a handler file: the handlers and their helpers use the values the build function read.
 *
 * shortcut: a service is recognised by its name (`…Service`, `…Tag`), not by its type. Revisit with
 * type-aware linting, if it ever lands (#3941).
 * @type {import("eslint").Rule.RuleModule}
 */
export const noServiceYieldOutsideGroup = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      outsideGroup:
        "`yield* {{name}}` outside the `HttpApiBuilder.group` build function: a handler group reads its services once, in its build function, and its handlers and helpers use those values (#3956). Rule: #3977.",
    },
  },
  create: (context) => ({
    YieldExpression: (node) => {
      if (!node.delegate) return;
      const argument = node.argument;
      const name =
        argument?.type === "Identifier"
          ? argument.name
          : argument?.type === "MemberExpression" && !argument.computed
            ? argument.property.name
            : null;
      if (name === null || !SERVICE_NAME.test(name)) return;
      const fn = ancestors(node).find((ancestor) =>
        FUNCTIONS.has(ancestor.type),
      );
      if (fn && isGroupBuild(fn)) return;
      context.report({ node, messageId: "outsideGroup", data: { name } });
    },
  }),
};

const GLOBAL_OBJECTS = new Set(["globalThis", "self", "window", "global"]);

/**
 * #3944 rule 5: every outgoing call goes through Effect's `HttpClient`; no code reads the global `fetch`.
 * Reports a call, a reference passed around (`try: fetch`) and `globalThis.fetch`. A local named `fetch`
 * is not the global one, and is left alone.
 *
 * shortcut: `const g = globalThis; g.fetch(...)` is not seen.
 * @type {import("eslint").Rule.RuleModule}
 */
export const noGlobalFetch = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      globalFetch:
        "No global `fetch` in apps/api: an outgoing call is an Effect that requires `HttpClient`, and the service's `layer` provides `FetchHttpClient.layer` (#3944 rule 5). The allow list is empty. Rule: #3977, ledger row R137.",
    },
  },
  create: (context) => {
    const report = (node) => context.report({ node, messageId: "globalFetch" });
    return {
      "Program:exit": (program) => {
        const globalScope = context.sourceCode.getScope(program);
        const declared = globalScope.set.get("fetch")?.references ?? [];
        for (const reference of [...globalScope.through, ...declared])
          if (reference.identifier.name === "fetch")
            report(reference.identifier);
      },
      MemberExpression: (node) => {
        const key = node.computed ? node.property.value : node.property.name;
        if (
          key === "fetch" &&
          node.object.type === "Identifier" &&
          GLOBAL_OBJECTS.has(node.object.name)
        )
          report(node);
      },
    };
  },
};
