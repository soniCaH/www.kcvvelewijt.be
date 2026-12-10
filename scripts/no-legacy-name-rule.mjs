// R109 (docs/domain-reference.md, ruled in #3959, built in #4005): the old name "footbalisto" holds no place in
// code, in any case: say PSD or BFF. It is read in an identifier, a quoted key, a string, a template, a JSX
// attribute and a private field, so `text("FOOTBALISTO_LOGO_CDN_URL")` is red too. The one thing that stays is
// the domain `footbalisto.be`, the BFF's real domain, in a string or template, and anything in a comment.
// Tests are read too, and the list is empty: there is no allow list and no suppression entry.
//
// The newline trap of `eslint.config.mjs` applies: esquery does not parse a selector holding a newline and fails
// silently, so every selector below is a one-line string.

import { builtinRules } from "eslint/use-at-your-own-risk";

const MESSAGE =
  "No `footbalisto` in code: say PSD or BFF (`PsdMatchDetailResponse`, `PSD_LOGO_CDN_URL`). Only the domain `footbalisto.be` stays, in a string, and a comment is free (docs/domain-reference.md). Rule: #4005, ledger row R109.";

export const NO_FOOTBALISTO = [
  "Identifier[name=/footbalisto/i]",
  "PrivateIdentifier[name=/footbalisto/i]",
  "JSXIdentifier[name=/footbalisto/i]",
  "Literal[value=/footbalisto(?!\\.be(?![a-z0-9-]))/i]",
  "TemplateElement[value.raw=/footbalisto(?!\\.be(?![a-z0-9-]))/i]",
].map((selector) => ({ selector, message: MESSAGE }));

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
 * @param {{ file: string, cwd?: string, jsx?: boolean }} options `jsx`: also prove a JSX attribute, at the `.tsx` twin of `file`.
 */
export const noLegacyNameCases = ({ file, cwd, jsx = false }) => {
  const violations = [
    "const FootbalistoClub = 1;",
    "const footbalistoLogoCdnUrl = 1;",
    "const FOOTBALISTO_LOGO_CDN_URL = 1;",
    "export const transformFootbalistoMatchDetail = () => 1;",
    'import { FootbalistoRankingEntry } from "./schemas";',
    "const o = { footbalisto: 1 };",
    "const a = env.FOOTBALISTO_LOGO_CDN_URL;",
    // The old name in text: a string, a quoted key, a template, a private field.
    'const c = text("FOOTBALISTO_LOGO_CDN_URL");',
    'const a = env["FOOTBALISTO_LOGO_CDN_URL"];',
    'const o = { "footbalisto": 1 };',
    "const a = `footbalistoId-${id}`;",
    "class A { #footbalisto = 1; }",
    // Only the domain `.be` is exempt: a longer host is not the domain.
    'const u = "https://footbalisto.best/calendar";',
    "const u = `https://footbalisto.best/${path}`;",
  ];
  const allowed = [
    "const PsdClub = 1;",
    "const psdLogoCdnUrl = env.PSD_LOGO_CDN_URL;",
    // The domain is a value, not an identifier.
    'const url = "https://footbalisto.be/calendar";',
    "const url = `https://footbalisto.be/${path}`;",
    'const url = "https://footbalisto.be";',
    'const c = text("PSD_LOGO_CDN_URL");',
    "// Footbalisto is the old name of the PSD integration\nconst a = 1;",
  ];
  const jsxViolations = ["const A = () => <p footbalistoId={1}>x</p>;"];
  const jsxAllowed = [
    'const A = () => <a href="https://footbalisto.be/calendar">x</a>;',
    "const A = () => <p psdId={1}>x</p>;",
  ];
  // The same file path as a test: a path the replace does not change would lint one file twice.
  const twin = (path) => {
    const result = path.replace(/(\.[cm]?[jt]sx?)$/u, ".test$1");
    if (result === path) throw new Error(`no test twin for ${path}`);
    return result;
  };
  const base = {
    rule: "kcvv/no-footbalisto-identifier",
    ...(cwd ? { cwd } : {}),
  };
  const jsxFile = file.replace(/\.ts$/u, ".tsx");
  return [
    { ...base, file, violations, allowed },
    { ...base, file: twin(file), violations, allowed },
    ...(jsx
      ? [
          {
            ...base,
            file: jsxFile,
            violations: jsxViolations,
            allowed: jsxAllowed,
          },
          {
            ...base,
            file: twin(jsxFile),
            violations: jsxViolations,
            allowed: jsxAllowed,
          },
        ]
      : []),
  ];
};
