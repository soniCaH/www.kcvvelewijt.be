/**
 * Proves R107 (#4004), a contract field is `camelCase`, against this package's `eslint.config.mjs`: the selectors
 * report a known-bad sample and leave the good form alone, and the 16 old keys are a guarded list in
 * `eslint-suppressions.json`, so a listed file stays green while a NEW key, in a file off the list or on top of the
 * listed count, is red. A selector that fails to parse fails silently, so the bad sample is the proof.
 */
import {
  proveGuardedList,
  proveRuleCases,
  type RuleCase,
} from "./eslint-rule-harness";

const RULE = "kcvv/no-snake-case-key";
const FILE = "src/schemas/fixture.ts";

const cases: RuleCase[] = [
  {
    rule: RULE,
    file: FILE,
    violations: [
      "export const A = S.Struct({ team_id: S.Finite });",
      "export const A = S.Struct({ id: S.Finite, goals_for: S.optional(S.Finite) });",
      'export const A = S.Struct({ "home_team": S.String });',
      'export const A = S.TaggedStruct("A", { team_name: S.String });',
      "export const A = S.Struct({ nested: S.Struct({ club_id: S.Finite }) });",
      // The fields of a class-style schema: a call of a call.
      'export class E extends S.TaggedError<E>()("E", { retry_after: S.Finite }) {}',
      'export class E extends S.TaggedError<E>()("E", { retry_after: S.Finite }, { httpApiStatus: 429 }) {}',
      'export class E extends S.TaggedClass<E>()("E", { retry_after: S.Finite }) {}',
      // A field bag that is spread into a struct, also behind `as const` / `satisfies`.
      "const BaseMatchFields = { id: S.Finite, home_team: S.String } as const;",
      "const BaseMatchFields = { id: S.Finite, home_team: S.String } satisfies Fields;",
      "const BaseMatchFields = { id: S.Finite, home_team: S.String } as const satisfies Fields;",
      // An underscore run is still a snake_case word.
      "export const A = S.Struct({ home__team: S.String });",
      // The wrapper on an inline schema argument does not hide a key.
      "export const A = S.Struct({ team_id: S.Finite } as const);",
      "export const A = S.Struct({ team_id: S.Finite } satisfies Fields);",
      "export const A = S.Struct({ team_id: S.Finite } as const satisfies Fields);",
      'export const A = S.TaggedStruct("A", { team_id: S.Finite } as const);',
      'export class E extends S.TaggedError<E>()("E", { retry_after: S.Finite } as const) {}',
      'export class E extends S.TaggedClass<E>()("E", { retry_after: S.Finite } satisfies Fields) {}',
      // A bag with another name is found by its schema values.
      "const MatchBag = { id: S.Finite, home_team: S.String };",
      "const MatchBag = { id: S.optional(S.Finite), home_team: Team } as const;",
      "const MatchBag = { id: S.Array(S.String).pipe(S.minLength(1)), home_team: Team };",
      "const BaseMatchFields = { id: S.Finite, home_team: S.String };",
      "const BaseMatchFields = { id: S.Finite, goals1: S.Finite, kcvv_team_id: S.String };",
    ],
    allowed: [
      "export const A = S.Struct({ teamId: S.Finite });",
      "export const A = S.Struct({ id: S.Finite, goalsFor: S.optional(S.Finite) });",
      'export const A = S.Struct({ "homeTeam": S.String });',
      'export const A = S.TaggedStruct("A", { teamName: S.String });',
      "const BaseMatchFields = { id: S.Finite, homeTeam: S.String };",
      'export class E extends S.TaggedError<E>()("E", { retryAfter: S.Finite }) {}',
      "const BaseMatchFields = { id: S.Finite, homeTeam: S.String } as const;",
      "const MatchBag = { id: S.Finite, homeTeam: S.String };",
      // A computed key names a variable, not a field.
      "export const A = S.Struct({ [field_name]: S.String });",
      "export const A = S.Struct({ [field_name]: S.String } as const);",
      "const BaseMatchFields = { [field_name]: S.String };",
      // A leading underscore is not a snake_case word.
      'export const A = S.Struct({ _tag: S.Literal("A"), id: S.Finite });',
      // Not a schema struct: a plain object keeps its keys.
      "export const row = { team_id: 1 };",
      'export const A = S.Literals(["double_yellow"]);',
      "const lookup = { double_yellow: 2 };",
    ],
    outOfScope: ["src/schemas/fixture.test.ts"],
  },
];

proveRuleCases(cases);

// The guarded list: `eslint --suppress-rule kcvv/no-snake-case-key` wrote `eslint-suppressions.json`.
proveGuardedList(
  RULE,
  "export const Extra = S.Struct({ extra_key: S.String });",
  "src/schemas/fixture.ts",
);
