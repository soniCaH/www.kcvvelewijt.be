/**
 * Proves the Effect bans of `eslint.config.mjs` (#3977, ledger rows R17, R23, R26, R115, R116, R118,
 * R124, R136, R137 and R138): the old service shapes, the clock, the global `fetch`, a service read
 * below a handler group, and the rules of the BFF's own files. A selector that fails to parse fails
 * silently, so each bad sample must be reported, each good form must not be, and each allow-list or
 * out-of-scope file must pass the same bad sample. The last case lints the target shape of #3943 with
 * every ban at once: it must come out clean.
 */
import { join } from "node:path";

import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

import { apiDir, proveRuleCases, type RuleCase } from "../eslint-rule-harness";

const TEST_FILE = "src/psd/fixture.test.ts";
const TEST_HELPER = "src/test-helpers/fixture.ts";
const NOT_SOURCE = [TEST_FILE, TEST_HELPER];

// The service of #3943 (decision comment, "The shape"): the target every ban must pass.
const TARGET_SHAPE = `
import { Context, Effect, Layer, Schema } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";

export class EmailTransportService extends Context.Service<
  EmailTransportService,
  {
    readonly dispatchEmail: (
      msg: EmailMessage,
    ) => Effect.Effect<void, EmailDeliveryError>;
  }
>()("@kcvv/api/EmailTransportService") {
  static readonly layerWithoutDependencies = Layer.effect(
    EmailTransportService,
    Effect.gen(function* () {
      const http = yield* HttpClient.HttpClient;

      const dispatchEmail = Effect.fn("EmailTransportService.dispatchEmail")(
        function* (msg: EmailMessage) {
          const apiKey = yield* resendApiKey;
          return yield* http.get(apiKey);
        },
      );

      return EmailTransportService.of({ dispatchEmail });
    }),
  );

  static readonly layer = this.layerWithoutDependencies.pipe(
    Layer.provide(FetchHttpClient.layer),
  );

  static readonly layerTest = Layer.succeed(EmailTransportService, {
    dispatchEmail: () => Effect.void,
  });
}

export class EmailDeliveryError extends Schema.TaggedError<EmailDeliveryError>()(
  "EmailDeliveryError",
  { message: Schema.String, cause: Schema.optional(Schema.Defect()) },
) {}
`;

// The handler group of #3956 (decision comment, "The shape").
const TARGET_GROUP = `
export const RankingApiGroup = HttpApiBuilder.group(
  PsdApi,
  "ranking",
  Effect.fn(function* (handlers) {
    const psd = yield* PsdService;
    const rankingCache = (yield* TypedKvCacheService).typed(RankingTableArray);
    const getRanking = (teamId: number) =>
      rankingCache.getOrFetch(\`ranking:team:\${teamId}\`, psd.getRanking(teamId), TTL.RANKING);
    return handlers.handle("getRanking", ({ params: { teamId } }) =>
      withErrorMapping(getRanking(teamId)),
    );
  }),
);
`;

const SERVICE = (name: string, id: string, body = "") =>
  `class ${name} extends Context.Service<${name}, { readonly get: () => Effect.Effect<string> }>()("${id}") {\n${body}\n}`;

const cases: RuleCase[] = [
  {
    rule: "kcvv/effect-service-shape",
    file: "src/email/fixture.ts",
    violations: [
      // the class name does not end in `Service`
      SERVICE(
        "EmailTransport",
        "@kcvv/api/EmailTransport",
        "static readonly layer = Layer.empty;",
      ),
      // an id from another workspace, a bare class name, the guide's own `@effect/...` path
      SERVICE(
        "FooService",
        "@kcvv/web/FooService",
        "static readonly layer = Layer.empty;",
      ),
      SERVICE(
        "FooService",
        "FooService",
        "static readonly layer = Layer.empty;",
      ),
      SERVICE(
        "FooService",
        "@kcvv/api/BarService",
        "static readonly layer = Layer.empty;",
      ),
      // no `static readonly layer…` on the class
      SERVICE("FooService", "@kcvv/api/FooService"),
      SERVICE(
        "FooService",
        "@kcvv/api/FooService",
        "readonly layer = Layer.empty;",
      ),
      // a service held in a value, not a class
      'const FooService = Context.Service<{ readonly get: () => string }>("@kcvv/api/FooService");',
    ],
    allowed: [
      TARGET_SHAPE,
      SERVICE(
        "FooService",
        "@kcvv/api/FooService",
        "static readonly layerTest = Layer.empty;",
      ),
      SERVICE(
        "FooService",
        "@kcvv/api/FooService",
        "static readonly layerMemory = Layer.empty;",
      ),
      // a class that is not a service is not this rule's business
      "class Helper extends Base {}",
    ],
    outOfScope: NOT_SOURCE,
  },
  {
    rule: "kcvv/no-live-layer-name",
    file: "src/psd/fixture.ts",
    violations: [
      "export const KvCacheLive = Layer.effect(KvCacheService, make);",
      "export const WorkerEnvLive = (env: WorkerEnv) => Layer.succeed(WorkerEnvService, env);",
      'export const RankingApiLive = HttpApiBuilder.group(PsdApi, "ranking", build);',
      "class FooService { static readonly FooLive = Layer.succeed(FooService, impl); }",
      "const Live = Layer.empty;",
    ],
    allowed: [
      "const isLive = matches.some((match) => match.live);",
      "const liveScore = 1;",
      "const Live = 1;",
      "class FooService { static readonly layer = Layer.succeed(FooService, impl); static readonly layerTest = Layer.empty; }",
      TARGET_GROUP,
    ],
    outOfScope: NOT_SOURCE,
  },
  {
    rule: "kcvv/no-own-error-class",
    file: "src/psd/fixture.ts",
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
    outOfScope: NOT_SOURCE,
  },
  {
    rule: "kcvv/no-throw-in-effect-service",
    file: "src/psd/fixture.ts",
    violations: [
      // inside the class
      `${SERVICE("FooService", "@kcvv/api/FooService", 'static readonly layer = Layer.sync(FooService, () => { throw new Error("x"); });')}`,
      // the old shape: the layer beside its class
      `${SERVICE("FooService", "@kcvv/api/FooService")}\nexport const FooServiceLayer = Layer.effect(FooService, Effect.sync(() => { throw new Error("x"); }));`,
    ],
    allowed: [
      TARGET_SHAPE,
      "const read = () => { throw new Error('x'); };",
      `${SERVICE("FooService", "@kcvv/api/FooService", "static readonly layer = Layer.empty;")}\nexport const other = Layer.effect(Other, Effect.sync(() => { throw new Error('x'); }));`,
    ],
    outOfScope: NOT_SOURCE,
  },
  {
    rule: "kcvv/no-promise-in-effect-service",
    file: "src/psd/fixture.ts",
    violations: [
      'class FooService extends Context.Service<FooService, { readonly get: () => Promise<string> }>()("@kcvv/api/FooService") {}',
      'class FooService extends Context.Service<FooService, { readonly get: () => PromiseLike<string> }>()("@kcvv/api/FooService") {}',
      // the interface is a local type
      'interface Shape { readonly get: () => Effect.Effect<Promise<string>> }\nclass FooService extends Context.Service<FooService, Shape>()("@kcvv/api/FooService") {}',
      'type Shape = { readonly get: () => Promise<string> };\nclass FooService extends Context.Service<FooService, Shape>()("@kcvv/api/FooService") {}',
    ],
    allowed: [
      TARGET_SHAPE,
      "const wait = (): Promise<void> => Promise.resolve();",
      'interface Stub { call(): Promise<string> }\nclass FooService extends Context.Service<FooService, { readonly get: () => Effect.Effect<string> }>()("@kcvv/api/FooService") {}',
    ],
    outOfScope: NOT_SOURCE,
  },
  {
    rule: "kcvv/no-direct-time",
    file: "src/psd/fixture.ts",
    violations: [
      "const at = Date.now();",
      "const at = new Date();",
      "const f = (now: number = Date.now()) => now;",
      "const f = (d: Date = new Date()) => d;",
      "const s = Date();",
      "class Gate { now = () => Date.now(); }",
      "const e = Effect.sync(() => Date.now());",
    ],
    allowed: [
      "const d = new Date(0);",
      "const d = new Date(ms).toISOString();",
      "const d = new Date('2026-01-01');",
      "const t = Date.parse(value);",
      "const t = Date.UTC(2026, 0, 1);",
      "const f = (now: number) => now;",
      "const read = Effect.gen(function* () { return yield* Clock.currentTimeMillis; });",
      "const t = performance.now();",
    ],
    // The Durable Object that builds the gate is the one file that reads the clock.
    exempt: ["src/psd/gate-do.ts"],
    outOfScope: NOT_SOURCE,
  },
  {
    rule: "kcvv/no-global-fetch",
    file: "src/psd/fixture.ts",
    violations: [
      "const response = await fetch(url);",
      "const effect = Effect.tryPromise({ try: () => fetch(url), catch: toError });",
      "const effect = Effect.tryPromise({ try: fetch, catch: toError });",
      "const response = await globalThis.fetch(url);",
      "const response = await self.fetch(url);",
      'const f = globalThis["fetch"];',
      "const fn = fetch;",
    ],
    allowed: [
      "const read = Effect.gen(function* () { return yield* HttpClient.get(url); });",
      "const fetch = () => 1; fetch();",
      "const run = (fetch: () => void) => fetch();",
      "const response = await stub.fetch(request);",
      "const response = await env.ASSETS.fetch(request);",
      "export default { async fetch(request: Request) { return new Response(); } };",
      "class Stub { fetch() {} }",
      'const message = "fetch(url)";',
    ],
    outOfScope: NOT_SOURCE,
  },
  {
    rule: "kcvv/no-service-yield-outside-group",
    file: "src/handlers/fixture.ts",
    violations: [
      // a helper of a handler
      "export const getRanking = (id: number) => Effect.gen(function* () { const kv = yield* KvCacheService; return kv; });",
      "export const getRanking = Effect.fn(function* (id: number) { const service = yield* PsdService; return service; });",
      "export const getRanking = Effect.gen(function* () { const env = yield* WorkerEnvTag; return env; });",
      "export const getRanking = Effect.gen(function* () { const gate = yield* ns.PsdGateService; return gate; });",
      // inside a handler body: the group has read its services by then
      'export const G = HttpApiBuilder.group(PsdApi, "g", (handlers) => handlers.handle("x", () => Effect.gen(function* () { const s = yield* PsdService; return s; })));',
      // a group whose build function is not the third argument
      'export const G = other.group(PsdApi, "g", Effect.fn(function* (handlers) { const s = yield* PsdService; return handlers; }));',
    ],
    allowed: [
      TARGET_GROUP,
      'export const G = HttpApiBuilder.group(PsdApi, "g", (handlers) => Effect.gen(function* () { const s = yield* PsdService; return handlers.handle("x", () => Effect.succeed(s)); }));',
      'export const G = HttpApiBuilder.group(PsdApi, "g", Effect.fn("G.build")(function* (handlers) { const s = yield* PsdService; return handlers.handle("x", () => Effect.succeed(s)); }));',
      "export const getRanking = Effect.gen(function* () { const rows = yield* service.getRanking(1); return rows; });",
      "export const getRanking = Effect.gen(function* () { yield* Effect.log('x'); });",
    ],
    outOfScope: ["src/psd/fixture.ts", "src/handlers/fixture.test.ts"],
  },
  {
    rule: "kcvv/no-or-die-in-handler",
    file: "src/handlers/fixture.ts",
    violations: [
      "export const a = effect.pipe(Effect.orDie);",
      "export const a = Effect.orDie(effect);",
      "export const a = effect.pipe(Effect.orDieWith(() => new Error('x')));",
    ],
    allowed: [
      "export const a = effect.pipe(Effect.mapError(toHttpError));",
      "export const a = Effect.die('x');",
      "export const a = effect.pipe(Effect.catchTag('HttpNotFound', toNotFound));",
    ],
    outOfScope: ["src/psd/fixture.ts", "src/handlers/fixture.test.ts"],
  },
  {
    rule: "kcvv/no-raw-kv-access",
    file: "src/search/fixture.ts",
    violations: [
      "const value = env.PSD_CACHE.get('key');",
      "const kv = this.env.PSD_CACHE;",
      "const { PSD_CACHE } = env;",
      "const { PSD_CACHE: kv } = env;",
    ],
    allowed: [
      "const read = Effect.gen(function* () { return yield* KvCacheService; });",
      "const gate = env.PSD_GATE;",
      "const cache = env.SEARCH_INDEX;",
    ],
    exempt: ["src/cache/kv-cache.ts"],
    outOfScope: NOT_SOURCE,
  },
  {
    rule: "kcvv/report-outcome-in-kv-cache-only",
    file: "src/sync/fixture.ts",
    violations: [
      "gate.reportOutcome({ ok: true });",
      "const report = Effect.gen(function* () { return yield* gate.reportOutcome(outcome); });",
      "const r = await stub().reportOutcome(outcome);",
    ],
    allowed: [
      "const token = gate.acquireToken();",
      "const report = (o: Parameters<typeof gate.reportOutcome>[0]) => o;",
      "const x = reportOutcome;",
    ],
    // `kv-cache.ts` calls it; `gate.ts` is the service that forwards it to the Durable Object.
    exempt: ["src/cache/kv-cache.ts", "src/psd/gate.ts"],
    outOfScope: NOT_SOURCE,
  },
  {
    rule: "kcvv/no-job-outcome-in-sync-try",
    file: "src/index.ts",
    violations: [
      "const run = async () => { try { await runSync(); await reportScheduledJobOutcome(job, ok); } catch (e) { log(e); } };",
      "const run = async () => { try { await runSync(); await jobAlert.reportScheduledJobOutcome(job, ok); } catch { log(); } };",
      "const run = async () => { try { if (x) { await reportScheduledJobOutcome(job, ok); } } finally { done(); } };",
    ],
    allowed: [
      "const run = async () => { try { await runSync(); } catch (e) { log(e); } await reportScheduledJobOutcome(job, ok); };",
      "const run = async () => { try { await runSync(); } catch (e) { await reportScheduledJobOutcome(job, failed); } };",
      "const run = async () => { try { await runSync(); } finally { await reportScheduledJobOutcome(job, ok); } };",
    ],
    outOfScope: NOT_SOURCE,
  },
  {
    rule: "kcvv/no-timeout-override-in-get-or-fetch",
    file: "src/handlers/fixture.ts",
    violations: [
      "cache.getOrFetch('k', fetchEffect, ttl, { backgroundTimeoutMs: 5 });",
      "cache.getOrFetch('k', fetchEffect, ttl, { fetchTimeoutMs: 10, other: 1 });",
      "const read = Effect.gen(function* () { return yield* kv.getOrFetch('k', fetchEffect, ttl, { backgroundTimeoutMs: 5, fetchTimeoutMs: 5 }); });",
    ],
    allowed: [
      "cache.getOrFetch('k', fetchEffect, ttl);",
      "cache.getOrFetch('k', fetchEffect, ttl, { other: 1 });",
      "const options = { backgroundTimeoutMs: 5 };",
    ],
    outOfScope: ["src/handlers/fixture.test.ts"],
  },
  {
    rule: "kcvv/schema-import-alias",
    file: "src/psd/schemas.ts",
    violations: [
      'import { Schema } from "effect";',
      'import { Effect, Schema as Sch } from "effect";',
      'import * as Schema from "effect/Schema";',
      'import { Schema } from "@effect/schema";',
      'import { z } from "zod";',
      'import * as E from "effect";',
    ],
    allowed: [
      'import { Schema as S } from "effect";',
      'import { Effect, Schema as S } from "effect";',
      'import { Effect } from "effect";',
    ],
    outOfScope: ["src/psd/fixture.ts"],
  },
  {
    rule: "kcvv/no-schema-unknown",
    file: "src/psd/schemas.ts",
    violations: [
      "export const A = S.Unknown;",
      "export const A = S.Struct({ extra: S.Unknown });",
      "export const A = S.Record(S.String, S.Unknown);",
      "export const A = S.optional(S.Unknown);",
    ],
    allowed: [
      "export const A = S.Array(S.Unknown);",
      "export const A = S.optional(S.NullOr(S.Array(S.Unknown)));",
      "export const A = S.Struct({ events: S.Array(S.Unknown) });",
      "export const A = S.Struct({ name: S.String });",
    ],
    outOfScope: ["src/psd/fixture.ts"],
  },
];

proveRuleCases(cases);

describe("the target shape of #3943 and #3956", () => {
  const ruleIds = new Set(cases.map(({ rule }) => rule));
  const messages = new Map<string, string[]>();
  const samples = [
    ["src/email/resend.ts", TARGET_SHAPE],
    ["src/handlers/ranking.ts", TARGET_GROUP],
  ] as const;

  beforeAll(async () => {
    const eslint = new ESLint({
      cwd: apiDir,
      ruleFilter: ({ ruleId }) => ruleIds.has(ruleId),
    });
    await Promise.all(
      samples.map(async ([file, source]) => {
        const [result] = await eslint.lintText(source, {
          filePath: join(apiDir, file),
        });
        messages.set(
          file,
          (result?.messages ?? []).map(
            ({ ruleId, message }) => `${ruleId}: ${message}`,
          ),
        );
      }),
    );
  }, 120_000);

  it.each(samples.map(([file]) => file))("%s passes every ban", (file) => {
    expect(messages.get(file)).toEqual([]);
  });
});
