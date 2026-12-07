/**
 * Proves R73 (#4000): no emoji as an icon, in a string, template text or JSX text, in every workspace that has an
 * `eslint.config.mjs`. The selectors live in `scripts/no-emoji-rule.mjs`, the samples in `scripts/no-emoji-cases.mjs`,
 * and each workspace's own config covers the files. `apps/api` and `packages/api-contract` prove it in their own
 * `src/lint/tests` (their TypeScript parser keeps one project root per process); the web app, the two Sanity
 * packages, the two studios and the ops scripts run here, with each config (the `cwd` option). Test files are free.
 */
import { join } from "node:path";

import { noEmojiCases } from "../../../../scripts/no-emoji-cases.mjs";
import { proveRuleCases, webDir } from "./eslint-rule-harness";

const root = join(webDir, "..", "..");
const at = (dir: string) => join(root, dir);

proveRuleCases([
  ...noEmojiCases({
    cwd: webDir,
    file: "src/lib/fixture.ts",
    jsx: true,
    outOfScope: ["test/lint/fixture.test.ts", "src/lib/__tests__/fixture.ts"],
  }),
  // A story is not a test: the rule reads it, so a story label holds no emoji either.
  {
    rule: "kcvv/no-emoji",
    cwd: webDir,
    file: "src/components/fixture/Fixture.stories.tsx",
    violations: [
      "export const S = { parameters: { docs: { description: { story: '❌ Anti-pattern.' } } } };",
    ],
    allowed: [
      "export const S = { parameters: { docs: { description: { story: 'Anti-pattern.' } } } };",
    ],
  },
  ...noEmojiCases({
    cwd: at("packages/sanity-schemas"),
    file: "src/fixture.ts",
    outOfScope: ["src/fixture.test.ts"],
  }),
  ...noEmojiCases({
    cwd: at("packages/sanity-studio"),
    file: "src/fixture.ts",
    jsx: true,
    outOfScope: ["src/fixture.test.ts"],
  }),
  ...noEmojiCases({
    cwd: at("apps/studio"),
    file: "structure-fixture.ts",
    outOfScope: ["structure-fixture.test.ts"],
  }),
  ...noEmojiCases({
    cwd: at("apps/studio-staging"),
    file: "structure-fixture.ts",
    outOfScope: ["structure-fixture.test.ts"],
  }),
  ...noEmojiCases({
    cwd: at("scripts/sanity-ops"),
    file: "src/fixture.ts",
    outOfScope: ["src/fixture.test.ts"],
  }),
]);
