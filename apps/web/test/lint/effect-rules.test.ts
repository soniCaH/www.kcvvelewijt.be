/**
 * Proves the Effect rules of `eslint.config.mjs` and of the api-contract's `eslint.config.mjs` (#3977,
 * ledger rows R09, R10, R17, R18, R19, R20, R26, R124, R126, R131 and R136): the old service shapes, a
 * hand-written error class, and the rules of the web's Server Components. `packages/api-contract` holds
 * no lint harness, so its fixtures run here with that workspace's config (the `cwd` option). A selector
 * that fails to parse fails silently, so each bad sample must be reported, each good form must not be,
 * and each allow-list or out-of-scope file must pass the same bad sample. The last case lints the target
 * shape of #3943 for the web (`SanityService`, #3943 rule 7) with every rule at once: it must come out clean.
 */
import { join } from "node:path";

import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

import { proveRuleCases, webDir, type RuleCase } from "./eslint-rule-harness";

const contract = join(webDir, "..", "..", "packages", "api-contract");

const TEST_FILE = "src/lib/fixture.test.ts";
const NOT_SOURCE = [
  TEST_FILE,
  "src/components/Fixture.stories.tsx",
  "src/lib/fixture.mocks.ts",
  "src/lib/__tests__/fixture.ts",
];

// The web target shape of #3943 rule 7: one `SanityService`, its error a `Schema.TaggedError`, and plain query
// functions that require the service.
const TARGET_SHAPE = `
import { Context, Effect, Layer, Schema } from "effect";

export class SanityReadError extends Schema.TaggedError<SanityReadError>()(
  "SanityReadError",
  { message: Schema.String, transient: Schema.Boolean },
) {}

export class SanityService extends Context.Service<
  SanityService,
  {
    readonly fetch: (
      query: string,
    ) => Effect.Effect<unknown, SanityReadError>;
  }
>()("@kcvv/web/SanityService") {
  static readonly layerWithoutDependencies = Layer.effect(
    SanityService,
    Effect.gen(function* () {
      const fetch = Effect.fn("SanityService.fetch")(function* (query: string) {
        return yield* Effect.succeed(query);
      });
      return SanityService.of({ fetch });
    }),
  );

  static readonly layer = this.layerWithoutDependencies;

  static readonly layerTest = Layer.succeed(SanityService, {
    fetch: () => Effect.succeed(null),
  });
}

export const findTeamBySlug = Effect.fn("findTeamBySlug")(function* (slug: string) {
  const sanity = yield* SanityService;
  return yield* sanity.fetch(slug);
});
`;

const SERVICE = (name: string, id: string, body = "") =>
  `class ${name} extends Context.Service<${name}, { readonly get: () => Effect.Effect<string> }>()("${id}") {\n${body}\n}`;

// The shared rules are written once and wired in each workspace: the cases below are repeated for the contract
// with a short list, so a workspace that stops loading one fails here.
const sharedCases = (
  cwd: string,
  workspace: string,
  file: string,
): RuleCase[] => [
  {
    rule: "kcvv/effect-service-shape",
    cwd,
    file,
    violations: [
      SERVICE(
        "FooRepository",
        `@kcvv/${workspace}/FooRepository`,
        "static readonly layer = Layer.empty;",
      ),
      SERVICE(
        "FooService",
        `@kcvv/other/FooService`,
        "static readonly layer = Layer.empty;",
      ),
      SERVICE("FooService", `@kcvv/${workspace}/FooService`),
      `const FooService = Context.Service<{ readonly get: () => string }>("@kcvv/${workspace}/FooService");`,
    ],
    allowed: [
      SERVICE(
        "FooService",
        `@kcvv/${workspace}/FooService`,
        "static readonly layer = Layer.empty;",
      ),
      SERVICE(
        "FooService",
        `@kcvv/${workspace}/FooService`,
        "static readonly layerTest = Layer.empty;",
      ),
    ],
  },
  {
    rule: "kcvv/no-live-layer-name",
    cwd,
    file,
    violations: [
      "export const FooServiceLive = Layer.succeed(FooService, impl);",
      "export const FooServiceLive = (env: Env) => Layer.effect(FooService, make(env));",
      "class FooService { static readonly FooLive = Layer.empty; }",
    ],
    allowed: [
      "const isLive = matches.some((match) => match.live);",
      "class FooService { static readonly layer = Layer.empty; }",
    ],
  },
  {
    rule: "kcvv/no-own-error-class",
    cwd,
    file,
    violations: [
      "class FooError extends Error {}",
      'class FooError extends Data.TaggedError("FooError")<{ readonly message: string }> {}',
      "class FooError extends Data.Error<{ readonly message: string }> {}",
    ],
    allowed: [
      'class FooError extends Schema.TaggedError<FooError>()("FooError", { message: Schema.String }) {}',
      'class FooError extends S.TaggedError<FooError>()("FooError", { message: S.String }) {}',
    ],
  },
  {
    rule: "kcvv/no-throw-in-effect-service",
    cwd,
    file,
    violations: [
      SERVICE(
        "FooService",
        `@kcvv/${workspace}/FooService`,
        'static readonly layer = Layer.sync(FooService, () => { throw new Error("x"); });',
      ),
      `${SERVICE("FooService", `@kcvv/${workspace}/FooService`)}\nexport const FooServiceLayer = Layer.effect(FooService, Effect.sync(() => { throw new Error("x"); }));`,
    ],
    allowed: [
      "const read = () => { throw new Error('x'); };",
      SERVICE(
        "FooService",
        `@kcvv/${workspace}/FooService`,
        "static readonly layer = Layer.empty;",
      ),
    ],
  },
  {
    rule: "kcvv/no-promise-in-effect-service",
    cwd,
    file,
    violations: [
      `class FooService extends Context.Service<FooService, { readonly get: () => Promise<string> }>()("@kcvv/${workspace}/FooService") {}`,
      `interface Shape { readonly get: () => Promise<string> }\nclass FooService extends Context.Service<FooService, Shape>()("@kcvv/${workspace}/FooService") {}`,
    ],
    allowed: [
      "const wait = (): Promise<void> => Promise.resolve();",
      SERVICE(
        "FooService",
        `@kcvv/${workspace}/FooService`,
        "static readonly layer = Layer.empty;",
      ),
    ],
  },
];

const cases: RuleCase[] = [
  ...sharedCases(webDir, "web", "src/lib/fixture.ts").map((entry) => ({
    ...entry,
    outOfScope: NOT_SOURCE,
  })),
  ...sharedCases(contract, "api-contract", "src/schemas/fixture.ts").map(
    (entry) => ({
      ...entry,
      outOfScope: ["src/schemas/fixture.test.ts"],
    }),
  ),
  {
    rule: "kcvv/no-try-around-run-promise",
    file: "src/app/(main)/fixture/page.tsx",
    violations: [
      "const a = async () => { try { return await runPromise(effect); } catch (error) { unstable_rethrow(error); return fallback; } };",
      "const a = async () => { try { const rows = await runPromise(effect); return rows; } catch { return fallback; } };",
      "const a = async () => { try { return await runPromise(Effect.gen(function* () { return 1; })); } finally { done(); } };",
    ],
    allowed: [
      "const a = async () => runPromise(effect);",
      "const a = async () => { try { return await other(); } catch (error) { log(error); } };",
      "const a = async () => { try { return JSON.parse(text); } catch { return null; } };",
    ],
    // A server helper counts; a route handler answers its own 500 and a client component has no `runPromise`.
    outOfScope: [
      "src/app/api/fixture/route.ts",
      "src/app/(main)/fixture/page.test.tsx",
      "src/components/Fixture.tsx",
    ],
  },
  {
    rule: "kcvv/no-try-around-run-promise",
    file: "src/lib/server/fixture.ts",
    violations: [
      "const a = async () => { try { return await runPromise(effect); } catch (error) { unstable_rethrow(error); return fallback; } };",
    ],
    allowed: ["const a = async () => runPromise(effect);"],
  },
  {
    rule: "kcvv/no-bare-catch-to-empty",
    file: "src/app/(main)/fixture/page.tsx",
    violations: [
      "const a = effect.pipe(Effect.catch(() => Effect.succeed([])));",
      "const a = effect.pipe(Effect.catchAll(() => Effect.succeed([])));",
      "const a = effect.pipe(Effect.catchCause(() => Effect.succeed<Card[]>([])));",
      "const a = effect.pipe(Effect.orElseSucceed(() => []));",
    ],
    allowed: [
      'const a = effect.pipe(Effect.catchTag("HttpNotFound", () => Effect.succeed([])));',
      "const a = effect.pipe(Effect.catch(() => Effect.succeed(null)));",
      "const a = effect.pipe(Effect.catch((error) => Effect.logError(error).pipe(Effect.as([]))));",
      'const a = degradeSection(effect, [], "teams");',
      "const a = Effect.succeed([]);",
    ],
    outOfScope: NOT_SOURCE,
  },
  {
    rule: "kcvv/unstable-rethrow-first",
    file: "src/app/(main)/fixture/page.tsx",
    violations: [
      'const a = (error: { digest?: string }) => error.digest?.startsWith("NEXT_");',
      'const a = "NEXT_NOT_FOUND";',
      "const a = `NEXT_REDIRECT;${path}`;",
      "const a = (error: { digest?: string }) => error.digest;",
      "const a = async () => { try { return await runPromise(effect); } catch (error) { log(error); return fallback; } };",
      "const a = async () => { try { return await runPromise(effect); } catch (error) { log(error); unstable_rethrow(error); } };",
      "const a = async () => { try { return await runPromise(effect); } catch { return fallback; } };",
      "const a = async () => { try { return await runPromise(effect); } catch {} };",
    ],
    allowed: [
      "const a = async () => { try { return await runPromise(effect); } catch (error) { unstable_rethrow(error); return fallback; } };",
      "const a = async () => { try { return JSON.parse(text); } catch { return null; } };",
      'const a = "NEXT_PUBLIC_SANITY_PROJECT_ID";',
      'const a = "NEXTUS_X";',
    ],
    outOfScope: NOT_SOURCE,
  },
  {
    rule: "kcvv/no-effect-in-client-env",
    file: "src/lib/env/client.ts",
    violations: [
      'import { Schema } from "effect";',
      'import { Effect } from "effect/Effect";',
      'import { it } from "@effect/vitest";',
      'export * from "effect";',
      'export { Schema } from "effect";',
      'export const lazy = () => import("effect");',
    ],
    allowed: [
      'import { readPublicEnv } from "./other";',
      "export const a = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID;",
    ],
    outOfScope: ["src/lib/env/server.ts"],
  },
  {
    rule: "kcvv/schema-import-alias",
    cwd: contract,
    file: "src/schemas/fixture.ts",
    violations: [
      'import { Schema } from "effect";',
      'import { Effect, Schema as Sch } from "effect";',
      'import * as Schema from "effect/Schema";',
      'import { Schema } from "@effect/schema";',
      'import { z } from "zod";',
    ],
    allowed: [
      'import { Schema as S } from "effect";',
      'import { Effect, Schema as S } from "effect";',
      'import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";',
    ],
    outOfScope: ["src/schemas/fixture.test.ts"],
  },
  {
    rule: "kcvv/no-schema-unknown",
    cwd: contract,
    file: "src/schemas/fixture.ts",
    violations: [
      "export const A = S.Unknown;",
      "export const A = S.Struct({ extra: S.Unknown });",
      "export const A = S.Record(S.String, S.Unknown);",
    ],
    allowed: [
      "export const A = S.Array(S.Unknown);",
      "export const A = S.Struct({ name: S.String });",
    ],
    outOfScope: ["src/schemas/fixture.test.ts"],
  },
  {
    rule: "kcvv/no-js-extension-import",
    cwd: contract,
    file: "src/schemas/fixture.ts",
    violations: [
      'import { A } from "./a.js";',
      'export { A } from "./a.js";',
      'export * from "../b.js";',
      'const a = await import("./a.js");',
    ],
    allowed: [
      'import { A } from "./a";',
      'import { B } from "./schemas/b";',
      'import data from "./data.json";',
    ],
    outOfScope: ["src/schemas/fixture.test.ts"],
  },
  {
    rule: "kcvv/no-bare-status-third-arg",
    cwd: contract,
    file: "src/schemas/fixture.ts",
    violations: [
      'export class E extends S.TaggedError<E>()("E", { error: S.String }, { status: 404 }) {}',
      'export class E extends Schema.TaggedError<E>()("E", { error: Schema.String }, { status: 503 }) {}',
    ],
    allowed: [
      'export class E extends S.TaggedError<E>()("E", { error: S.String }, { httpApiStatus: 404 }) {}',
      'export class E extends S.TaggedError<E>()("E", { status: S.String }, { httpApiStatus: 404 }) {}',
      'export class E extends S.TaggedError<E>()("E", { error: S.String }) {}',
      "export const a = { status: 404 };",
    ],
    outOfScope: ["src/schemas/fixture.test.ts"],
  },
  {
    rule: "kcvv/http-api-group-in-api-folder",
    cwd: contract,
    file: "src/schemas/fixture.ts",
    violations: [
      'export const Group = HttpApiGroup.make("extra");',
      'export const Group = HttpApiGroup.make("extra").add(endpoint);',
    ],
    allowed: [
      'export const Api = HttpApi.make("psd").add(MatchesGroup);',
      "export const endpoint = HttpApiEndpoint.get('x', '/x', { success: S.String });",
    ],
    exempt: ["src/api/fixture.ts"],
    outOfScope: ["src/schemas/fixture.test.ts"],
  },
];

proveRuleCases(cases);

describe("the target shape of #3943", () => {
  const ruleIds = new Set(cases.map(({ rule }) => rule));
  const messages: string[][] = [];

  beforeAll(async () => {
    const eslint = new ESLint({
      cwd: webDir,
      ruleFilter: ({ ruleId }) => ruleIds.has(ruleId),
    });
    const [result] = await eslint.lintText(TARGET_SHAPE, {
      filePath: join(webDir, "src/lib/sanity/sanity-service.ts"),
    });
    messages.push(
      (result?.messages ?? []).map(
        ({ ruleId, message }) => `${ruleId}: ${message}`,
      ),
    );
  }, 120_000);

  it("passes every ban", () => {
    expect(messages[0]).toEqual([]);
  });
});
