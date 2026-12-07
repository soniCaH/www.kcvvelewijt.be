// R73 (parent CLAUDE.md, apps/web/DESIGN.md, ruled in #3959): no emoji as icons. A string, template text or JSX
// text that holds an emoji is red in every workspace; an icon is a component of the repo's icon set
// (`@sanity/icons` in the Studio, Phosphor in the web app). Test files are free: they hold the sample titles of
// Renovate and commit messages. The `.husky/` hooks and Renovate's own commit titles are not linted code.
//
// "Emoji" is the Unicode property `Emoji_Presentation` (a glyph drawn as a picture by default: a pushpin, a
// check box) or any `Emoji` followed by the variation selector U+FE0F (a warning sign asked for as a picture).
// The typographic marks of the design system (`★`, `↗`, `→`, `✓`, `·`) are text by default and pass.
//
// The newline trap of `eslint.config.mjs` applies: esquery does not parse a selector holding a newline and fails
// silently, so every selector below is a one-line string.

import { builtinRules } from "eslint/use-at-your-own-risk";

const EMOJI = "\\p{Emoji_Presentation}|\\p{Emoji}\\uFE0F";

/**
 * One `no-restricted-syntax` entry per place a piece of text lives in the syntax tree. A template is read
 * twice: `raw` holds the source text and `cooked` the value, so an escape (`\u{1F4C5}`) is seen as the
 * emoji it makes.
 */
export const NO_EMOJI = [
  `Literal[value=/${EMOJI}/u]`,
  `TemplateElement[value.raw=/${EMOJI}/u]`,
  `TemplateElement[value.cooked=/${EMOJI}/u]`,
  `JSXText[value=/${EMOJI}/u]`,
].map((selector) => ({
  selector,
  message:
    "No emoji as an icon: use the repo's icon set (`@sanity/icons` in the Studio, Phosphor in the web app) (parent CLAUDE.md, apps/web/DESIGN.md). Rule: #4000, ledger row R73.",
}));

/**
 * The files the rule does not read: a test and the folders of tests. Only the scope globs of
 * `scripts/eslint-allow-lists.mjs`, so the ratchet holds no list for this rule.
 */
export const EMOJI_RULE_IGNORES = [
  "**/*.test.*",
  "**/*.spec.*",
  "**/__tests__/**",
  "**/tests/**",
  "**/test/**",
];

/** The rule, to spread into a workspace's `kcvv` plugin object: `rules: { ...NO_EMOJI_PLUGIN_RULES, … }`. */
export const NO_EMOJI_PLUGIN_RULES = {
  "no-emoji": builtinRules.get("no-restricted-syntax"),
};

/** The config block every workspace gets. `kcvv` is the workspace's plugin object. */
export const noEmojiConfig = ({ kcvv }) => ({
  files: ["**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts}"],
  ignores: EMOJI_RULE_IGNORES,
  plugins: { kcvv },
  rules: { "kcvv/no-emoji": ["error", ...NO_EMOJI] },
});
