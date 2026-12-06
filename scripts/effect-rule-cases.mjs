// The fixture cases of the Effect rules every workspace shares (#3977), written once: `apps/api`, `apps/web` and
// `packages/api-contract` each prove them against their own `eslint.config.mjs`, so a workspace that stops loading
// one fails there. A new shared rule gets its cases here. The cases are data for each workspace's
// `proveRuleCases` harness; a selector that fails to parse fails silently, so each bad sample must be reported
// and each good form must not be.

/** A service class with one method, `body` inside the class. */
export const serviceClass = (name, id, body = "") =>
  `class ${name} extends Context.Service<${name}, { readonly get: () => Effect.Effect<string> }>()("${id}") {\n${body}\n}`;

/**
 * @param {{ workspace: string, file: string, targetShape: string, outOfScope: string[], cwd?: string }} options
 *   `workspace`: `api`, `web` or `api-contract` (the id of a service); `file`: where the samples are linted;
 *   `targetShape`: the target service of #3943 in that workspace, which every ban must pass.
 */
export const sharedEffectCases = ({
  workspace,
  file,
  targetShape,
  outOfScope,
  cwd,
}) => {
  const id = (name) => `@kcvv/${workspace}/${name}`;
  const service = (name, body) => serviceClass(name, id(name), body);
  const layer = "static readonly layer = Layer.empty;";
  const base = { file, outOfScope, ...(cwd ? { cwd } : {}) };
  return [
    {
      ...base,
      rule: "kcvv/effect-service-shape",
      violations: [
        // the class name does not end in `Service`
        serviceClass("FooRepository", id("FooRepository"), layer),
        // an id from another workspace, a bare class name, another class's name
        serviceClass("FooService", "@kcvv/other/FooService", layer),
        serviceClass("FooService", "FooService", layer),
        serviceClass("FooService", id("BarService"), layer),
        // no `static readonly layer…` on the class
        service("FooService"),
        service("FooService", "readonly layer = Layer.empty;"),
        // a mutable static is not a `static readonly` layer, and a name that only starts with `layer` is no layer
        service("FooService", "static layer = Layer.empty;"),
        service("FooService", "static readonly layerCount = 0;"),
        // the Effect 3 shapes that still read as services
        `class FooService extends Context.Tag("${id("FooService")}")<FooService, { readonly get: () => string }>() { ${layer} }`,
        `class FooService extends Effect.Service<FooService>()("${id("FooService")}", { succeed: {} }) { ${layer} }`,
        `class FooService extends Effect.Tag("${id("FooService")}")<FooService, { readonly get: () => string }>() { ${layer} }`,
        `const FooService = Context.GenericTag<{ readonly get: () => string }>("${id("FooService")}");`,
        // a service held in a value, not a class
        `const FooService = Context.Service<{ readonly get: () => string }>("${id("FooService")}");`,
      ],
      allowed: [
        targetShape,
        service("FooService", layer),
        service("FooService", "static readonly layerTest = Layer.empty;"),
        service("FooService", "static readonly layerMemory = Layer.empty;"),
        service(
          "FooService",
          "static readonly layerWithoutDependencies = Layer.empty;",
        ),
        // a class that is not a service is not this rule's business
        "class Helper extends Base {}",
      ],
    },
    {
      ...base,
      rule: "kcvv/no-live-layer-name",
      violations: [
        "export const KvCacheLive = Layer.effect(KvCacheService, make);",
        "export const WorkerEnvLive = (env: WorkerEnv) => Layer.succeed(WorkerEnvService, env);",
        'export const RankingApiLive = HttpApiBuilder.group(PsdApi, "ranking", build);',
        "export const PsdGateLive = PsdGateService.layer;",
        "export const PsdGateLive = PsdGateService.layerWithoutDependencies.pipe(provide);",
        "class FooService { static readonly FooLive = Layer.succeed(FooService, impl); }",
        "const Live = Layer.empty;",
      ],
      allowed: [
        "const isLive = matches.some((match) => match.live);",
        "const liveScore = 1;",
        "const Live = 1;",
        "class FooService { static readonly layer = Layer.succeed(FooService, impl); static readonly layerTest = Layer.empty; }",
        'export const RankingApiGroup = HttpApiBuilder.group(PsdApi, "ranking", build);',
      ],
    },
    {
      ...base,
      rule: "kcvv/no-own-error-class",
      violations: [
        "class KvError extends Error {}",
        "export class KvError extends Error { constructor(m: string) { super(m); } }",
        'export class UpstreamError extends Data.TaggedError("UpstreamError")<{ readonly message: string }> {}',
        "class UpstreamError extends Data.Error<{ readonly message: string }> {}",
        "const KvError = class extends Error {};",
      ],
      allowed: [
        'class UpstreamError extends Schema.TaggedError<UpstreamError>()("UpstreamError", { message: Schema.String }) {}',
        'class UpstreamError extends S.TaggedError<UpstreamError>()("UpstreamError", { message: S.String }) {}',
        "class Helper extends Base {}",
        "const e = new Error('x');",
      ],
    },
    {
      ...base,
      rule: "kcvv/no-throw-in-effect-service",
      violations: [
        // inside the class
        service(
          "FooService",
          'static readonly layer = Layer.sync(FooService, () => { throw new Error("x"); });',
        ),
        // the old shape: the layer beside its class, in each form it is written
        `${service("FooService")}\nexport const FooLayer = Layer.effect(FooService, Effect.sync(() => { throw new Error("x"); }));`,
        `${service("FooService")}\nexport const FooLayer = Layer.effect(FooService)(Effect.sync(() => { throw new Error("x"); }));`,
        `${service("FooService")}\nexport const FooLayer = Effect.sync(() => { throw new Error("x"); }).pipe(Layer.effect(FooService));`,
        `${service("FooService")}\nexport const FooLayer = pipe(Effect.sync(() => { throw new Error("x"); }), Layer.effect(FooService));`,
      ],
      allowed: [
        targetShape,
        "const read = () => { throw new Error('x'); };",
        `${service("FooService", layer)}\nexport const other = Layer.effect(Other, Effect.sync(() => { throw new Error('x'); }));`,
      ],
    },
    {
      ...base,
      rule: "kcvv/no-promise-in-effect-service",
      violations: [
        `class FooService extends Context.Service<FooService, { readonly get: () => Promise<string> }>()("${id("FooService")}") {}`,
        `class FooService extends Context.Service<FooService, { readonly get: () => PromiseLike<string> }>()("${id("FooService")}") {}`,
        // the interface is a local type
        `interface Shape { readonly get: () => Effect.Effect<Promise<string>> }\nclass FooService extends Context.Service<FooService, Shape>()("${id("FooService")}") {}`,
        `type Shape = { readonly get: () => Promise<string> };\nclass FooService extends Context.Service<FooService, Shape>()("${id("FooService")}") {}`,
        // a method inherited from a local interface
        `interface Base { get(): Promise<string> }\ninterface Shape extends Base {}\nclass FooService extends Context.Service<FooService, Shape>()("${id("FooService")}") {}`,
      ],
      allowed: [
        targetShape,
        "const wait = (): Promise<void> => Promise.resolve();",
        `interface Stub { call(): Promise<string> }\n${service("FooService", layer)}`,
        // an inherited method that returns an Effect
        `interface Base { get(): Effect.Effect<string> }\ninterface Shape extends Base {}\nclass FooService extends Context.Service<FooService, Shape>()("${id("FooService")}") {}`,
      ],
    },
  ];
};
