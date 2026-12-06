/**
 * Proves the Effect rules of this package's `eslint.config.mjs` (#3977, ledger rows R17, R18, R19, R20, R124
 * and R227, and the service-shape bans every workspace shares, written once in `scripts/effect-rule-cases.mjs`).
 * A selector that fails to parse fails silently, so each bad sample must be reported, each good form must not
 * be, and each allow-list or out-of-scope file must pass the same bad sample. The last case lints an HTTP error
 * class, the one shape this package declares, with every ban at once: it must come out clean.
 */
import { sharedEffectCases } from "../../../../scripts/effect-rule-cases.mjs";
import {
  proveCleanTarget,
  proveRuleCases,
  type RuleCase,
} from "./eslint-rule-harness";

const TEST_FILE = "src/schemas/fixture.test.ts";

// What this package declares: an error as a `Schema.TaggedError` with its status in `httpApiStatus`.
const TARGET_SHAPE = `
import { Schema as S } from "effect";

export class HttpNotFound extends S.TaggedError<HttpNotFound>()(
  "HttpNotFound",
  { error: S.String },
  { httpApiStatus: 404 },
) {}
`;

const cases: RuleCase[] = [
  ...sharedEffectCases({
    workspace: "api-contract",
    file: "src/schemas/fixture.ts",
    targetShape: TARGET_SHAPE,
    outOfScope: [TEST_FILE],
  }),
  {
    rule: "kcvv/schema-import-alias",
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
    outOfScope: [TEST_FILE],
  },
  {
    rule: "kcvv/no-schema-unknown",
    file: "src/schemas/fixture.ts",
    violations: [
      "export const A = S.Unknown;",
      "export const A = S.Struct({ extra: S.Unknown });",
      "export const A = S.Record(S.String, S.Unknown);",
      // the contract has no wrapper exception: that one is for the PSD schemas of apps/api
      "export const A = S.Array(S.Unknown);",
    ],
    allowed: [
      "export const A = S.Struct({ name: S.String });",
    ],
    outOfScope: [TEST_FILE],
  },
  {
    rule: "kcvv/no-js-extension-import",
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
    outOfScope: [TEST_FILE],
  },
  {
    rule: "kcvv/no-bare-status-third-arg",
    file: "src/schemas/fixture.ts",
    violations: [
      'export class E extends S.TaggedError<E>()("E", { error: S.String }, { status: 404 }) {}',
      'export class E extends Schema.TaggedError<E>()("E", { error: Schema.String }, { status: 503 }) {}',
      'export class E extends S.TaggedError<E>()("E", { error: S.String }, { "status": 404 }) {}',
    ],
    allowed: [
      'export class E extends S.TaggedError<E>()("E", { error: S.String }, { httpApiStatus: 404 }) {}',
      'export class E extends S.TaggedError<E>()("E", { status: S.String }, { httpApiStatus: 404 }) {}',
      'export class E extends S.TaggedError<E>()("E", { error: S.String }) {}',
      'export class E extends S.TaggedError<E>()("E", { "status": S.String }, { httpApiStatus: 404 }) {}',
      "export const a = { status: 404 };",
    ],
    outOfScope: [TEST_FILE],
  },
  {
    rule: "kcvv/no-schema-class",
    file: "src/schemas/fixture.ts",
    violations: [
      'export class A extends S.Class<A>("A")({ name: S.String }) {}',
      'export class A extends Schema.Class<A>("A")({ name: Schema.String }) {}',
      'export const A = class extends S.Class<A>("A")({ name: S.String }) {};',
      'export class A extends S.TaggedClass<A>()("A", { name: S.String }) {}',
      'export class A extends S.ErrorClass<A>("A")({ name: S.String }) {}',
      'export class A extends Schema.ErrorClass<A>("A")({ name: Schema.String }) {}',
      'export class A extends Schema.TaggedClass<A>()("A", { name: Schema.String }) {}',
      // the factory is a value first, a class second
      'const Base = S.Class<A>("A")({ name: S.String });',
      'const Base = S.Class<A>("A")({ name: S.String }); export class A extends Base {}',
      'const Base = Schema.ErrorClass<A>("A")({ name: Schema.String });',
    ],
    allowed: [
      "export const A = S.Struct({ name: S.String }); export type A = typeof A.Type;",
      // errors are classes by design
      'export class E extends S.TaggedError<E>()("E", { error: S.String }) {}',
      "export class Plain {}",
    ],
    outOfScope: [TEST_FILE],
  },
  {
    rule: "kcvv/http-api-group-in-api-folder",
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
    outOfScope: [TEST_FILE],
  },
];

proveRuleCases(cases);

proveCleanTarget("the shape this package declares", [
  ["src/schemas/http-errors.ts", TARGET_SHAPE],
]);
