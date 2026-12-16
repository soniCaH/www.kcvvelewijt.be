/**
 * Proves the zero-break prose rules of `eslint.config.mjs` (#3971, ledger rows R22, R25, R117 and
 * R139): the club-id literal, CORS, `normaliseClubName` and the manifest writer, and R73 (#4000): no emoji as an icon. A selector that
 * fails to parse fails silently, so each bad sample must be reported, each good form must not be,
 * and each allow-list or out-of-scope file must pass the same bad sample.
 */
import { noEmojiCases } from "../../../../../scripts/no-emoji-cases.mjs";
import { noDomainWordCases } from "../../../../../scripts/no-game-identifier-rule.mjs";
import { noLegacyNameCases } from "../../../../../scripts/no-legacy-name-rule.mjs";
import { proveRuleCases, type RuleCase } from "../eslint-rule-harness";

const NOT_SOURCE = ["src/psd/transforms.test.ts", "src/index.test.ts"];

const cases: RuleCase[] = [
  // R109 (#4005): no identifier holds "footbalisto"; a test is read too.
  ...noLegacyNameCases({ file: "src/psd/fixture.ts" }),
  // R106 (#4006): the domain word is Match; the raw PSD layer, `src/psd/**`, is the one place for `game`.
  ...noDomainWordCases({
    file: "src/handlers/fixture.ts",
    exempt: ["src/psd/fixture.ts", "src/psd/tests/fixture.scenario.ts"],
  }),
  ...noEmojiCases({
    file: "src/fixture.ts",
    outOfScope: ["src/fixture.test.ts", "src/__tests__/fixture.ts"],
  }),
  {
    rule: "kcvv/no-club-id-literal",
    file: "src/psd/fixture.ts",
    violations: [
      "const id = 1235;",
      'const id = "1235";',
      "const url = `/club/1235/teams`;",
      "const o = { clubId: 1235 };",
      'const u = "https://example.test/clubs/1235";',
      "const t = [1235, 2];",
    ],
    allowed: [
      "const id = 12350;",
      "const id = 91235;",
      'const id = "12351";',
      "const id = 123;",
      "const id = deriveOwnClubId(games);",
      "const url = `/club/${id}/teams`;",
    ],
    outOfScope: NOT_SOURCE,
  },
  {
    rule: "kcvv/no-cors",
    file: "src/index.ts",
    violations: [
      "const m = HttpMiddleware.cors();",
      "const m = HttpMiddleware.CORS({});",
      'const m = HttpMiddleware["cors"]();',
      "const h = `Access-Control-Allow-Origin`;",
      "const h = `access-control-allow-${name}`;",
      'import { cors } from "hono/cors";',
      'import cors from "cors";',
      'import * as corsLib from "cors";',
      'import { x } from "./middleware/cors";',
      "const m = cors();",
      'headers.set("Access-Control-Allow-Origin", "*");',
      'const h = { "access-control-allow-headers": "x-bff-key" };',
    ],
    allowed: [
      "const m = HttpMiddleware.logger;",
      "const corsair = 1;",
      'import { x } from "./corsair";',
      'import { x } from "./accors";',
      'const h = "Access-Control-Request-Headers";',
      "const a = incorsistent();",
    ],
    outOfScope: NOT_SOURCE,
  },
  {
    rule: "kcvv/no-normalise-club-name-outside-transforms",
    file: "src/psd/schemas.ts",
    violations: [
      'import { normaliseClubName } from "./transforms";',
      "const n = normaliseClubName(x);",
      "const t = S.transform(S.String, S.String, { decode: normaliseClubName, encode: (s) => s });",
      'import * as t from "./transforms";\nconst n = t.normaliseClubName(x);',
      "const n = normalizeClubName(x);",
    ],
    allowed: [
      "const n = toMatchTeam(club);",
      "const normaliseName = (n: string) => n;",
      "const n = normaliseClubNames(x);",
    ],
    exempt: ["src/psd/transforms.ts"],
    outOfScope: NOT_SOURCE,
  },
  {
    rule: "kcvv/no-write-manifest-outside-sweep",
    file: "src/search/vectorize.ts",
    violations: [
      'import { reconcileManifest } from "./index-manifest";',
      "const r = reconcileManifest(kv, [id], () => Effect.succeed([]));",
      'import * as manifest from "./index-manifest";\nconst r = manifest.reconcileManifest(kv, ids, prune);',
      'export { reconcileManifest } from "./index-manifest";',
      "const r = Effect.flatMap(reconcileManifest);",
      'import { manifestKey } from "./index-manifest";\nconst r = kv.set(manifestKey(kv.dataset), "[]");',
    ],
    allowed: [
      'import { addToManifest } from "./index-manifest";',
      "const r = readManifest(kv);",
      "const reconcileManifestDraft = 1;",
    ],
    exempt: ["src/search/sanity-index-sync.ts", "src/search/index-manifest.ts"],
    outOfScope: ["src/search/vectorize.test.ts"],
  },
];

proveRuleCases(cases);
