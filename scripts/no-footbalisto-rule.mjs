// R109 (docs/domain-reference.md, ruled in #3959, built in #4005): no identifier holds "footbalisto", in any case:
// say PSD or BFF. `footbalisto.be` is the BFF's real domain and stays where it is a value (a string, a URL, a
// comment): only an `Identifier` node is read, so a domain in text never trips it. Tests are read too, and the
// list is empty: there is no allow list and no suppression entry.
//
// The newline trap of `eslint.config.mjs` applies: esquery does not parse a selector holding a newline and fails
// silently, so the selector below is a one-line string.

import { builtinRules } from "eslint/use-at-your-own-risk";

export const NO_FOOTBALISTO = [
  {
    selector: "Identifier[name=/footbalisto/i]",
    message:
      "No identifier holds `footbalisto`: say PSD or BFF (`PsdMatchDetailResponse`, `PSD_LOGO_CDN_URL`). The domain `footbalisto.be` is a value and stays in strings and comments (docs/domain-reference.md). Rule: #4005, ledger row R109.",
  },
];

/** The rule, to spread into a workspace's `kcvv` plugin object: `rules: { ...NO_LEGACY_NAME_PLUGIN_RULES, … }`. */
export const NO_LEGACY_NAME_PLUGIN_RULES = {
  "no-footbalisto-identifier": builtinRules.get("no-restricted-syntax"),
};

/** The config block every workspace gets. `kcvv` is the workspace's plugin object. */
export const noLegacyNameConfig = ({ kcvv }) => ({
  files: ["**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts}"],
  plugins: { kcvv },
  rules: { "kcvv/no-footbalisto-identifier": ["error", ...NO_FOOTBALISTO] },
});

/**
 * The fixture cases of R109, written once: each workspace proves the rule against its own config, so a workspace
 * that stops loading it fails there. A test file is read too, so `file` is also proved at its `.test.ts` twin.
 * @param {{ file: string, cwd?: string }} options
 */
export const noLegacyNameCases = ({ file, cwd }) => {
  const violations = [
    "const FootbalistoClub = 1;",
    "const footbalistoLogoCdnUrl = 1;",
    "const FOOTBALISTO_LOGO_CDN_URL = 1;",
    "export const transformFootbalistoMatchDetail = () => 1;",
    'import { FootbalistoRankingEntry } from "./schemas";',
    "const o = { footbalisto: 1 };",
    "const a = env.FOOTBALISTO_LOGO_CDN_URL;",
  ];
  const allowed = [
    "const PsdClub = 1;",
    "const psdLogoCdnUrl = env.PSD_LOGO_CDN_URL;",
    // The domain is a value, not an identifier.
    'const url = "https://footbalisto.be/calendar";',
    "const url = `https://footbalisto.be/${path}`;",
    "// Footbalisto is the old name of the PSD integration\nconst a = 1;",
  ];
  const base = {
    rule: "kcvv/no-footbalisto-identifier",
    ...(cwd ? { cwd } : {}),
  };
  return [
    { ...base, file, violations, allowed },
    { ...base, file: file.replace(/\.ts$/u, ".test.ts"), violations, allowed },
  ];
};
