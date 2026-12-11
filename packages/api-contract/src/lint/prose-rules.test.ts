/**
 * Proves R73 (#4000), no emoji as an icon, against this package's `eslint.config.mjs`. The selectors live in
 * `scripts/no-emoji-rule.mjs` and the samples in `scripts/no-emoji-cases.mjs`: each workspace proves the rule against
 * its own config, so a workspace that stops loading it fails there. Test files are free.
 */
import { noEmojiCases } from "../../../../scripts/no-emoji-cases.mjs";
import { noDomainWordCases } from "../../../../scripts/no-game-identifier-rule.mjs";
import { noLegacyNameCases } from "../../../../scripts/no-legacy-name-rule.mjs";
import { proveRuleCases } from "./eslint-rule-harness";

proveRuleCases([
  ...noEmojiCases({
    file: "src/schemas/fixture.ts",
    outOfScope: ["src/schemas/fixture.test.ts"],
  }),
  // R109 (#4005): no identifier holds "footbalisto"; a test is read too.
  ...noLegacyNameCases({ file: "src/schemas/fixture.ts" }),
  // R106 (#4006): the domain word is Match; a test is read too.
  ...noDomainWordCases({ file: "src/schemas/fixture.ts" }),
]);
