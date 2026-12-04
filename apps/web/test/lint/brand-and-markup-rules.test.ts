/**
 * Proves the content rules of `eslint.config.mjs` (#3970, ledger rows R132, R217 to R220): the one
 * JSON-LD component, the brand facts (the stamnummer, the motto, the `✦` glyph) and the link that
 * opens a new tab. A selector that fails to parse fails silently, so each bad sample must be
 * reported and each good form must not be.
 */
import { proveRuleCases, type RuleCase } from "./eslint-rule-harness";

const FILE = "src/components/fixture.tsx";

const cases: RuleCase[] = [
  {
    rule: "kcvv/no-json-ld-literal",
    file: FILE,
    violations: [
      'const t = "application/ld+json";',
      'const a = <script type="application/ld+json" />;',
      "const t = `application/ld+json`;",
    ],
    allowed: ['const t = "application/json";'],
    exempt: ["src/components/seo/JsonLd.tsx"],
  },
  {
    rule: "kcvv/no-suffixed-stamnummer",
    file: FILE,
    violations: [
      'const a = "Stamnummer 55-24";',
      'const a = "stamnr 55.24";',
      "const a = <p>Stamnummer 55-24</p>;",
    ],
    allowed: [
      'const a = "Stamnummer 55";',
      'const a = "2055-24";',
      'const a = "55-240";',
    ],
  },
  {
    rule: "kcvv/no-retired-motto",
    file: FILE,
    violations: [
      'const a = "Meer dan een club";',
      'const a = "meer dan een voetbalclub";',
      "const a = <h1>Meer dan een club</h1>;",
    ],
    allowed: [
      'const a = "Meer dan voetbal";',
      'const a = "De club van Elewijt";',
    ],
  },
  {
    rule: "kcvv/no-stray-sparkle",
    file: FILE,
    violations: [
      'const a = "✦ SLIM";',
      "const a = <span>✦</span>;",
      "const a = `✦ ${x}`;",
    ],
    allowed: ['const a = "★";', 'const a = "SLIM";'],
    exempt: [
      "src/components/design-system/QASectionDivider/QASectionDivider.tsx",
      "src/components/search/SearchAnswerCard.tsx",
    ],
  },
  {
    rule: "kcvv/link-new-tab-rel",
    file: FILE,
    violations: [
      'const a = <a href="https://example.com" target="_blank">x</a>;',
      'const a = <a href="https://example.com" target="_blank" rel="noopener">x</a>;',
      'const a = <a href="https://example.com" target="_blank" rel="noreferrer">x</a>;',
      'const a = <a href="/relatief" target="_blank">x</a>;',
      'const a = <Link href="https://example.com" target="_blank">x</Link>;',
      'const a = <a href={url} target="_blank" rel="external">x</a>;',
      // The words must be whole tokens, not substrings.
      'const a = <a href="/x" target="_blank" rel="notnoopener notnoreferrer">x</a>;',
      'const a = <a href="/x" target="_blank" rel="noopener-x noreferrer">x</a>;',
    ],
    allowed: [
      'const a = <a href="https://example.com" target="_blank" rel="noopener noreferrer">x</a>;',
      'const a = <a href="/relatief" target="_blank" rel="noreferrer noopener">x</a>;',
      'const a = <a href="/x" target="_blank" rel="  noopener   noreferrer ">x</a>;',
      'const a = <Link href="https://example.com" target="_blank" rel="noopener noreferrer">x</Link>;',
      'const a = <a href="https://example.com">x</a>;',
      'const a = <a href="https://example.com" target="_self">x</a>;',
      // A spread's props are not literal: the gap is written in apps/web/CLAUDE.md.
      'const a = <a target="_blank" {...linkProps}>x</a>;',
    ],
  },
];

proveRuleCases(cases);
