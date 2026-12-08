/**
 * Proves the Effect rules of `eslint.config.mjs` (#3977, ledger rows R09, R10, R26, R126, R131, R136 and
 * R184): the old service shapes, a hand-written error class, and the rules of the web's Server Components.
 * The rules every workspace shares are written once, in `scripts/effect-rule-cases.mjs`. A selector that
 * fails to parse fails silently, so each bad sample must be reported, each good form must not be, and each
 * allow-list or out-of-scope file must pass the same bad sample. The last case lints the target shape of
 * #3943 for the web (`SanityService`, #3943 rule 7) with every rule at once: it must come out clean.
 */
import { describe, expect, it } from "vitest";

import { sharedEffectCases } from "../../../../scripts/effect-rule-cases.mjs";
import { EFFECT_NOT_SOURCE } from "../../../../scripts/effect-rules.mjs";
import eslintConfig from "../../eslint.config.mjs";
import {
  proveCleanTarget,
  proveRuleCases,
  type RuleCase,
} from "./eslint-rule-harness";

const TEST_FILE = "src/lib/fixture.test.ts";
const NOT_SOURCE = [
  TEST_FILE,
  "src/components/Fixture.stories.tsx",
  "src/lib/fixture.mocks.ts",
  "src/lib/__tests__/fixture.ts",
  "src/lib/tests/fixture.ts",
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

const cases: RuleCase[] = [
  ...sharedEffectCases({
    workspace: "web",
    file: "src/lib/fixture.ts",
    targetShape: TARGET_SHAPE,
    outOfScope: NOT_SOURCE,
  }),
  {
    rule: "kcvv/no-try-around-run-promise",
    file: "src/app/(main)/fixture/page.tsx",
    violations: [
      "const a = async () => { try { return await runPromise(effect); } catch (error) { unstable_rethrow(error); return fallback; } };",
      "const a = async () => { try { const rows = await runPromise(effect); return rows; } catch { return fallback; } };",
      "const a = async () => { try { return await runPromise(Effect.gen(function* () { return 1; })); } catch { return fallback; } finally { done(); } };",
      "const a = async () => { try { return await Effect.runPromise(effect); } catch (error) { unstable_rethrow(error); return fallback; } };",
      "const a = async () => { try { return await runtime.runPromise(effect); } catch (error) { unstable_rethrow(error); return fallback; } };",
    ],
    allowed: [
      "const a = async () => runPromise(effect);",
      // a cleanup-only `try` catches nothing: the failure of the read still propagates
      "const a = async () => { try { return await runPromise(effect); } finally { release(); } };",
      "const a = async () => { try { return await other(); } catch (error) { log(error); } };",
      "const a = async () => { try { return JSON.parse(text); } catch { return null; } };",
    ],
    // The pages that wrap `runPromise` because `AppLayer` construction can fail outside the effect: the
    // allow list of the rule (a new entry is a deliberate edit of `eslint.config.mjs`).
    exempt: [
      "src/app/layout.tsx",
      "src/app/(landing)/jeugd/(index)/page.tsx",
      "src/app/(main)/club/word-lid/page.tsx",
      "src/app/(main)/ploegen/(index)/page.tsx",
    ],
    // A route handler answers its own 500.
    outOfScope: [
      "src/app/api/fixture/route.ts",
      "src/app/(main)/fixture/page.test.tsx",
    ],
  },
  {
    // An async Server Component under `src/components` reads with `runPromise` too.
    rule: "kcvv/no-try-around-run-promise",
    file: "src/components/home/Fixture/Fixture.tsx",
    violations: [
      "const a = async () => { try { return await runPromise(effect); } catch (error) { unstable_rethrow(error); return fallback; } };",
    ],
    allowed: ["const a = async () => runPromise(effect);"],
    outOfScope: ["src/components/home/Fixture/Fixture.test.tsx"],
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
      "const a = effect.pipe(Effect.catch(() => Effect.succeed([] as readonly Match[])));",
      "const a = effect.pipe(Effect.catch(() => Effect.succeed([] satisfies Match[])));",
      "const a = effect.pipe(Effect.catch(() => { return Effect.succeed([]); }));",
      "const a = effect.pipe(Effect.catchCause(() => { return Effect.succeed<Card[]>([]); }));",
      "const a = effect.pipe(Effect.orElseSucceed(() => [] as Match[]));",
      "const a = effect.pipe(Effect.orElseSucceed(() => { return []; }));",
    ],
    allowed: [
      'const a = effect.pipe(Effect.catchTag("HttpNotFound", () => Effect.succeed([])));',
      "const a = effect.pipe(Effect.catch(() => Effect.succeed(null)));",
      "const a = effect.pipe(Effect.catch((error) => Effect.logError(error).pipe(Effect.as([]))));",
      'const a = degradeSection(effect, [], "teams");',
      "const a = effect.pipe(Effect.catch(() => Effect.succeed([1] as number[])));",
      "const a = effect.pipe(Effect.catch(() => { log(); return Effect.fail(error); }));",
      "const a = Effect.succeed([]);",
    ],
    outOfScope: NOT_SOURCE,
  },
  {
    rule: "kcvv/unstable-rethrow-first",
    file: "src/app/(main)/fixture/page.tsx",
    violations: [
      'const a = () => { try { read(); } catch (error) { if (error.digest?.startsWith("NEXT_")) throw error; } };',
      'const a = () => { try { read(); } catch (error) { if (error === "NEXT_NOT_FOUND") throw error; } };',
      "const a = () => { try { read(); } catch (error) { if (`NEXT_REDIRECT;${path}` === error.message) throw error; } };",
      "const a = () => { try { read(); } catch (error) { return error.digest; } };",
      "const a = async () => { try { return await runPromise(effect); } catch (error) { log(error); return fallback; } };",
      "const a = async () => { try { return await runPromise(effect); } catch (error) { log(error); unstable_rethrow(error); } };",
      "const a = async () => { try { return await runPromise(effect); } catch { return fallback; } };",
      "const a = async () => { try { return await runPromise(effect); } catch {} };",
    ],
    allowed: [
      "const a = async () => { try { return await runPromise(effect); } catch (error) { unstable_rethrow(error); return fallback; } };",
      "const a = async () => { try { return JSON.parse(text); } catch { return null; } };",
      // the catch recovers with a read: it protects the parse, and a failure of the recovery read propagates
      "const a = async () => { try { return JSON.parse(text); } catch (error) { return await runPromise(defaultEffect); } };",
      // a hash digest in a catch is not a Next error's digest
      'const a = () => { try { read(); } catch (error) { log(error); return createHash("sha256").update(text).digest("hex"); } };',
      'const a = "NEXT_PUBLIC_SANITY_PROJECT_ID";',
      'const a = "NEXTUS_X";',
      'const a = createHash("sha1").update(text).digest("hex");',
      'const a = "NEXT_LOCALE";',
      'const names = ["NEXT_PHASE", "NEXT_RUNTIME"];',
    ],
    outOfScope: NOT_SOURCE,
  },
  {
    rule: "kcvv/or-die-needs-reason",
    file: "src/app/(main)/fixture/page.tsx",
    violations: [
      "const a = runPromise(effect.pipe(Effect.orDie));",
      "// reads the page's subject\n\nconst a = runPromise(effect.pipe(Effect.orDie));",
      "const a = runPromise(\n  Effect.gen(function* () {\n    return 1;\n  }).pipe(Effect.orDie),\n);",
      "const a = Effect.orDie(effect);",
    ],
    allowed: [
      "// A failed team read takes the page down: the team is the subject.\nconst a = runPromise(effect.pipe(Effect.orDie));",
      "const a = runPromise(\n  Effect.gen(function* () {\n    return 1;\n  }).pipe(\n    // The subject read: its failure takes the page with it.\n    Effect.orDie,\n  ),\n);",
      "const a = runPromise(effect.pipe(Effect.orDie)); // subject read, see above",
      "/* The subject: no page without it. */\nconst a = runPromise(effect.pipe(Effect.orDie));",
      "const a = effect.pipe(Effect.mapError(toHttpError));",
    ],
    outOfScope: NOT_SOURCE,
  },
  {
    // The comment is a line of its own: not the tail of the statement above, and not a directive.
    rule: "kcvv/or-die-needs-reason",
    file: "src/app/(main)/fixture/page.tsx",
    violations: [
      "const b = 1; // about b\nconst a = runPromise(effect.pipe(Effect.orDie));",
      "// @ts-expect-error not the reason\nconst a = runPromise(effect.pipe(Effect.orDie));",
      "// prettier-ignore\nconst a = runPromise(effect.pipe(Effect.orDie));",
      "// @ts-ignore\nconst a = runPromise(effect.pipe(Effect.orDie));",
    ],
    allowed: [
      "const b = 1;\n// The subject of the page: a failed read takes it down.\nconst a = runPromise(effect.pipe(Effect.orDie));",
      "const b = 1; /* about b */\n/* The subject. */\nconst a = runPromise(effect.pipe(Effect.orDie));",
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
];

proveRuleCases(cases);

proveCleanTarget("the target shape of #3943", [
  ["src/lib/sanity/sanity-service.ts", TARGET_SHAPE],
]);

// The allow list lives in the `ignores` of the rule's block, and nothing else holds it: a fifth entry would pass
// lint and the fixtures above. A new `AppLayer` page is a decision, so this list changes only with this test.
const APP_LAYER_PAGES = [
  "**/src/app/(landing)/jeugd/(index)/page.tsx",
  "**/src/app/(main)/club/word-lid/page.tsx",
  "**/src/app/(main)/ploegen/(index)/page.tsx",
  "**/src/app/layout.tsx",
];

describe("the AppLayer allow list of kcvv/no-try-around-run-promise", () => {
  it("holds exactly the four pages that wrap runPromise for AppLayer construction", () => {
    const blocks = eslintConfig as unknown as Array<{
      rules?: Record<string, unknown>;
      ignores?: string[];
    }>;
    const block = blocks.find(
      (entry) => entry.rules && "kcvv/no-try-around-run-promise" in entry.rules,
    );
    const allowed = (block?.ignores ?? []).filter(
      (pattern) =>
        !EFFECT_NOT_SOURCE.includes(pattern) && !pattern.endsWith("/route.ts"),
    );
    expect([...allowed].sort()).toEqual(APP_LAYER_PAGES);
  });
});
