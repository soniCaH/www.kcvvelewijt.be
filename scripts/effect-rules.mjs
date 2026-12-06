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

import { builtinRules } from "eslint/use-at-your-own-risk";

/** One `no-restricted-syntax` entry: the selector and the message of the break. */
export const rule = (selector, message) => ({ selector, message });

/**
 * The files the Effect rules leave alone, in every workspace: a test, a story, a mock, a fixture and test-only
 * folders fake services, read the clock and may throw. One list, so no workspace drifts from the others.
 */
export const EFFECT_NOT_SOURCE = [
  "**/*.test.{ts,tsx}",
  "**/*.spec.{ts,tsx}",
  "**/*.stories.{ts,tsx}",
  "**/*.mocks.{ts,tsx}",
  "**/*.fixtures.{ts,tsx}",
  "**/__tests__/**",
  "**/tests/**",
  "**/test-helpers/**",
  "**/lint/**",
];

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
  ":has(:matches(MemberExpression[object.name=/^(Layer|HttpApiBuilder)$/], MemberExpression[property.name=/^layer/]))";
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
    "MemberExpression[object.name='Date'][property.name='now']",
    "No `Date.now` in apps/api (called, or passed as a value): read `Clock.currentTimeMillis` in Effect code, or take `now` as a required argument (#3944 rule 4). One file is exempt: the Durable Object that builds the gate. Rule: #3977.",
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

// The names of a service's layers (#3943 rule 2): `layerCount` is not one.
const LAYER_NAME = /^layer(WithoutDependencies|Test|Memory)?$/;

const OLD_SHAPES = [
  ["Context", "Tag"],
  ["Context", "GenericTag"],
  ["Effect", "Service"],
  ["Effect", "Tag"],
];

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
      oldShape:
        "`{{shape}}` is the Effect 3 way to declare a service: write a `Context.Service` class with static layers (#3943 rule 1). Rule: #3977.",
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
          member.readonly &&
          !member.computed &&
          LAYER_NAME.test(member.key?.name ?? ""),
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
      // `Context.Tag`, `Context.GenericTag`, `Effect.Service` and `Effect.Tag`: the shapes that Effect 3 wrote.
      MemberExpression: (node) => {
        const shape = OLD_SHAPES.find(
          ([object, property]) =>
            !node.computed &&
            node.object.type === "Identifier" &&
            node.object.name === object &&
            node.property.name === property,
        );
        if (shape)
          context.report({
            node,
            messageId: "oldShape",
            data: { shape: shape.join(".") },
          });
      },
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

/** `Layer.effect(Service, …)` or the head of the curried `Layer.effect(Service)`: a layer of one of `serviceNames`. */
const buildsLayerOf = (call, serviceNames) =>
  call?.type === "CallExpression" &&
  isLayerConstructor(call.callee) &&
  call.arguments[0]?.type === "Identifier" &&
  serviceNames.has(call.arguments[0].name);

const isPipe = (callee) =>
  (callee?.type === "Identifier" && callee.name === "pipe") ||
  (callee?.type === "MemberExpression" &&
    !callee.computed &&
    callee.property.name === "pipe");

/**
 * R26 (docs/agents/code-patterns.md): an Effect service has no `throw`; its errors are typed in the error
 * channel. A `throw` counts inside the service class, and inside a layer of a service class declared in the
 * same file (the old shape, with the layer beside the class): `Layer.effect(Service, eff)`, the curried
 * `Layer.effect(Service)(eff)` and `eff.pipe(Layer.effect(Service))` / `pipe(eff, Layer.effect(Service))`.
 *
 * shortcut: the layer is tied to its service by the class name in the same file. A layer in another file
 * than its class is not seen; the slice that moves a service puts the layer on its class.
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
    const inServiceLayer = (ancestor) =>
      ancestor.type === "CallExpression" &&
      (buildsLayerOf(ancestor, serviceNames) ||
        buildsLayerOf(ancestor.callee, serviceNames) ||
        (isPipe(ancestor.callee) &&
          ancestor.arguments.some((argument) =>
            buildsLayerOf(argument, serviceNames),
          )));
    return {
      ClassDeclaration: noteClass,
      ClassExpression: noteClass,
      ThrowStatement: (node) => throws.push(node),
      "Program:exit": () => {
        for (const node of throws) {
          const inService = ancestors(node).some(
            (ancestor) =>
              serviceClasses.has(ancestor) || inServiceLayer(ancestor),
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
            // A type reference, or the `extends` entry of an interface: its methods are the service's too.
            const reference =
              node.type === "TSTypeReference"
                ? node.typeName
                : node.type === "TSInterfaceHeritage"
                  ? node.expression
                  : null;
            if (reference?.type !== "Identifier") return;
            const { name } = reference;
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

// A class name: PascalCase, ending in `Service` (or the old `Tag`). `invalidateTag` is a function.
const SERVICE_NAME = /^[A-Z][A-Za-z0-9]*(Service|Tag)$/;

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

const FUNCTIONS = new Set([
  "FunctionExpression",
  "ArrowFunctionExpression",
  "FunctionDeclaration",
]);

const enclosingFunction = (node) =>
  ancestors(node).find((ancestor) => FUNCTIONS.has(ancestor.type));

/** `effect.pipe(a, b)` is still the Effect of `effect`: climb from `effect` to the outermost such call. */
const pipedTop = (call) => {
  const member = call.parent;
  const piped = member?.parent;
  return member?.type === "MemberExpression" &&
    member.object === call &&
    !member.computed &&
    member.property.name === "pipe" &&
    piped?.type === "CallExpression" &&
    piped.callee === member
    ? pipedTop(piped)
    : call;
};

/**
 * What a group takes as its build function, from the function that holds the `yield*`: the function itself, or
 * the `Effect.gen` / `Effect.fn(…)` call that wraps a generator, or the function that returns that call (an
 * arrow with an expression body, or a block body with a `return`).
 */
const buildRoot = (fn) => {
  const parent = fn.parent;
  if (
    parent?.type === "CallExpression" &&
    parent.arguments[0] === fn &&
    isEffectWrapper(parent.callee)
  ) {
    const call = pipedTop(parent);
    const up = call.parent;
    if (up?.type === "ArrowFunctionExpression" && up.body === call)
      return buildRoot(up);
    if (up?.type === "ReturnStatement") {
      const outer = enclosingFunction(up);
      return outer ? buildRoot(outer) : call;
    }
    return call;
  }
  return fn;
};

/**
 * Is `fn` the build function of an `HttpApiBuilder.group(Api, "name", build)` call: written in the call, or a
 * `const build = …` whose name the call takes as its third argument (`groupBuilds`, read from the file).
 */
const isGroupBuild = (fn, groupBuilds) => {
  const root = buildRoot(fn);
  const parent = root.parent;
  if (isGroupCall(parent) && parent.arguments[2] === root) return true;
  return (
    parent?.type === "VariableDeclarator" &&
    parent.init === root &&
    parent.id.type === "Identifier" &&
    groupBuilds.has(parent.id.name)
  );
};

/**
 * #3956: nothing below a handler group asks for a service by tag. A `yield*` of a service class (a name that
 * ends in `Service`, or the old `Tag`) is legal in the build function of `HttpApiBuilder.group` and nowhere
 * else in a handler file: the handlers and their helpers use the values the build function read.
 *
 * shortcut: a service is recognised by its name (`…Service`, `…Tag`), not by its type, and a named build
 * function by the identifier the group call takes. Revisit with type-aware linting, if it ever lands (#3941).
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
  create: (context) => {
    const yields = [];
    const groupBuilds = new Set();
    return {
      CallExpression: (node) => {
        const build = isGroupCall(node) ? node.arguments[2] : null;
        if (build?.type === "Identifier") groupBuilds.add(build.name);
      },
      YieldExpression: (node) => {
        if (!node.delegate) return;
        const argument = node.argument;
        const name =
          argument?.type === "Identifier"
            ? argument.name
            : argument?.type === "MemberExpression" && !argument.computed
              ? argument.property.name
              : null;
        if (name !== null && SERVICE_NAME.test(name))
          yields.push({ node, name });
      },
      // A group may come after the build function it names, so every yield is judged once the file is read.
      "Program:exit": () => {
        for (const { node, name } of yields) {
          const fn = enclosingFunction(node);
          if (fn && isGroupBuild(fn, groupBuilds)) continue;
          context.report({ node, messageId: "outsideGroup", data: { name } });
        }
      },
    };
  },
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
          if (
            reference.identifier.name === "fetch" &&
            reference.identifier.parent?.type !== "TSTypeQuery"
          )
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

/**
 * Every rule of this file, to spread into a workspace's `kcvv` plugin object: `rules: { ...EFFECT_PLUGIN_RULES, … }`.
 * A selector rule is `no-restricted-syntax` under its own id, so no later config block can replace its options (#3717).
 */
export const EFFECT_PLUGIN_RULES = {
  "effect-service-shape": effectServiceShape,
  "no-throw-in-effect-service": noThrowInEffectService,
  "no-promise-in-effect-service": noPromiseInEffectService,
  "no-service-yield-outside-group": noServiceYieldOutsideGroup,
  "no-global-fetch": noGlobalFetch,
  "no-live-layer-name": builtinRules.get("no-restricted-syntax"),
  "no-own-error-class": builtinRules.get("no-restricted-syntax"),
  "no-direct-time": builtinRules.get("no-restricted-syntax"),
  "no-or-die-in-handler": builtinRules.get("no-restricted-syntax"),
  "schema-import-alias": builtinRules.get("no-restricted-syntax"),
  "no-schema-unknown": builtinRules.get("no-restricted-syntax"),
};

/**
 * The config block every Effect workspace gets: the service shape (#3943), the own-error ban and the
 * throw and Promise bans, on the workspace's product source. `kcvv` is the workspace's plugin object, which
 * spreads `EFFECT_PLUGIN_RULES`; `workspace` is `api`, `web` or `api-contract` (the service id).
 */
export const effectRulesConfig = ({ kcvv, workspace, files }) => ({
  files,
  ignores: EFFECT_NOT_SOURCE,
  plugins: { kcvv },
  rules: {
    "kcvv/effect-service-shape": ["error", { workspace }],
    "kcvv/no-throw-in-effect-service": "error",
    "kcvv/no-promise-in-effect-service": "error",
    "kcvv/no-live-layer-name": ["error", ...NO_LIVE_LAYER_NAME],
    "kcvv/no-own-error-class": ["error", ...NO_OWN_ERROR_CLASS],
  },
});
