import { fileURLToPath } from "url";
import path from "path";
import { builtinRules } from "eslint/use-at-your-own-risk";
import {
  NO_EMOJI_PLUGIN_RULES,
  noEmojiConfig,
} from "../../scripts/no-emoji-rule.mjs";
import {
  NO_DOMAIN_WORD_PLUGIN_RULES,
  noDomainWordConfig,
} from "../../scripts/no-game-identifier-rule.mjs";
import {
  NO_LEGACY_NAME_PLUGIN_RULES,
  noLegacyNameConfig,
} from "../../scripts/no-legacy-name-rule.mjs";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import storybook from "eslint-plugin-storybook";
import { useClientExports } from "./eslint-rules/use-client-exports.mjs";
import { useServerDecodesFirst } from "./eslint-rules/use-server-decodes-first.mjs";
import {
  EFFECT_NOT_SOURCE,
  EFFECT_PLUGIN_RULES,
  effectRulesConfig,
} from "../../scripts/effect-rules.mjs";
import { noMockOwnModule } from "../../scripts/no-mock-own-module.mjs";
import {
  TEST_PLUGIN_RULES,
  testRulesConfig,
} from "../../scripts/test-rules.mjs";
import * as effectSelectors from "./eslint-rules/effect-rule-selectors.mjs";
import { noStockTextSize } from "./eslint-rules/no-stock-text-size.mjs";
import { orDieNeedsReason } from "./eslint-rules/or-die-needs-reason.mjs";
import * as prose from "./eslint-rules/prose-rule-selectors.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// The `apps/web/CLAUDE.md` rule "Import the module under test at module scope",
// in a form that fails the build instead of being re-litigated per file.
//
// Requiring an `it`/`test` ancestor is what makes this precise: module-scope
// `await import()` blocks (canonical-urls.test.ts, the `(landing)/jeugd/(index)` page test)
// must not trip, and neither must hook bodies — those are charged against
// `hookTimeout`, and CLAUDE.md scopes the convention to `it()` bodies.
//
// Vitest composes modifiers into chains (`it.skip`, `test.concurrent.skip`,
// `it.each(table)(…)`, `test.concurrent.for(table)(…)`), and esquery cannot
// express an unbounded `.object` walk — so the two call forms are crossed with
// each chain depth. Three modifiers is past anything Vitest's API composes.
const TEST_CALL_FORMS = ["callee", "callee.callee"]; // `it(…)` and `it.each(t)(…)`
const MODIFIER_DEPTHS = [
  "",
  ".object",
  ".object.object",
  ".object.object.object",
];

const TEST_CALLS = TEST_CALL_FORMS.flatMap((form) =>
  MODIFIER_DEPTHS.map(
    (depth) => `CallExpression[${form}${depth}.name=/^(it|test)$/]`,
  ),
).join(", ");

// Assembled without newlines on purpose: esquery does not parse a selector
// containing them, and it fails *silently* — the rule keeps loading, `lint`
// keeps exiting 0, and nothing is checked ever again.
const IN_BODY_ROUTE_IMPORT = `:matches(${TEST_CALLS}) ImportExpression > Literal[value=/\\/(page|layout|route|robots|sitemap|opengraph-image)$/]`;

// A test may not bind a fixed TCP port (#3109). Every Vitest process computes
// the same number, so parallel worktrees in a wave collide on `EADDRINUSE`.
// `.listen(0)` asks the OS for a free port and stays allowed; so does a socket
// path. A port is caught by its numeric value (`value>0`), so `0x22ba` counts
// and a string path does not. Shapes: `8890`, `8890 + n`, `{ port: 8890 }`,
// `{ port: 8890 + n }`, as the first `.listen()` argument.
// ponytail: an AST rule only sees the `.listen()` call site. A port read from a
// const, or handed to a child process through argv/env (the #3109 fixture's
// own shape), slips past — the fixture's comment carries that half.
// `8890`, or either side of `8890 + n`, at the node `prefix` points into.
const fixedPort = (prefix = "") =>
  `[${prefix}value>0], [${prefix}left.value>0], [${prefix}right.value>0]`;
const FIXED_PORT_LISTEN = `CallExpression[callee.property.name='listen'] > :first-child:matches(${fixedPort()}, ObjectExpression:has(> Property[key.name='port']:matches(${fixedPort("value.")})))`;

// A test may not write innerWidth/innerHeight (#3142): Vitest's window shim
// swallows the write. Covers `=`, `+=` and `++`/`--` on `window.innerWidth`,
// `window["innerWidth"]` or a bare `innerWidth`, and any call naming the key —
// `defineProperty`, `vi.stubGlobal`, `vi.spyOn`. See apps/web/CLAUDE.md.
const WINDOW_SIZE_KEY = "/^inner(Width|Height)$/";
const WRITE_TARGET =
  "AssignmentExpression > .left, UpdateExpression > .argument";
const WINDOW_SIZE_WRITE = `MemberExpression:matches(${WRITE_TARGET})[object.name=/^(window|globalThis|self|global)$/]:matches([property.name=${WINDOW_SIZE_KEY}], [property.value=${WINDOW_SIZE_KEY}]), Identifier:matches(${WRITE_TARGET})[name=${WINDOW_SIZE_KEY}], CallExpression > Literal.arguments[value=${WINDOW_SIZE_KEY}]`;

// Motion Vocabulary bans — DESIGN.md → Motion (#2658). #2650's `@theme`
// resets (`--ease-*: initial`, `--animate-*: initial`) already make most of
// Tailwind's motion utilities compile to nothing, but four gaps survive a
// namespace reset: `duration-<n>` is a bare-value utility that accepts any
// number regardless of theme, bracket syntax (`duration-[…]`, `ease-[…]`,
// `animate-[…]`) bypasses the theme entirely, and an `animate-` loop utility
// with no `motion-safe:`/`motion-reduce:` guard ignores
// `prefers-reduced-motion`. These three selectors close those gaps.
//
// Same newline trap as IN_BODY_ROUTE_IMPORT above: each pattern is built as
// a one-line string. Class strings are assembled through `cn()` and template
// literals as often as plain string literals, so every selector matches both
// `Literal` and `TemplateElement`.
// `duration-0` and `animate-none` are both legitimate "off" values — a
// zero-length transition and Tailwind's static `animation: none` utility,
// neither drawn from a theme scale — so both are excluded from their
// respective bans below. Flagging them would tell an author the opposite of
// what's true.
const OFF_SCALE_DURATION_PATTERN =
  "duration-(?!0(?:[^0-9]|$))(?!150(?:[^0-9]|$))(?!300(?:[^0-9]|$))(?!500(?:[^0-9]|$))[0-9]+";
const ARBITRARY_MOTION_VALUE_PATTERN = "(?:duration|ease|animate)-\\[";
const UNGUARDED_LOOP_PATTERN =
  "(?<!motion-safe:)(?<!motion-reduce:)animate-(?!none\\b)";
// `transition-all` (#2493): the shorthand transitions every property, so a
// `filter` or `background` change nobody meant to animate eases along with
// the press-down's `transform`/`box-shadow`. Name the properties instead.
const TRANSITION_ALL_PATTERN = "(?<![\\w-])transition-all(?![\\w-])";
// The sibling mistake (#2493): Tailwind v4's `translate-x-*`/`translate-y-*`
// set the standalone CSS `translate` property, not `transform`, so a
// `transition-[transform,…]` list on the same class string leaves the move
// snapping while only the shadow eases. One class string only — a list built
// from `PRESS_DOWN_TRANSITION` is a separate literal and is right by construction.
const TRANSITION_TRANSFORM_FOR_TRANSLATE_PATTERN =
  "^(?=.*(?<!\\w)translate-[xy]-)(?=.*transition-\\[[^\\]]*\\btransform\\b)(?!.*transition-\\[[^\\]]*\\btranslate\\b)";

// Token-Only Colour Rule (DESIGN.md → Colors → Named Rules, #2433). This
// system has one paper, one ink, one green and a small set of named status
// tones — a bare Tailwind palette class is always a colour the page-set
// doesn't have. The prefix group is every utility that takes a colour value,
// including the three compound v4 utilities (`ring-offset-`, `inset-ring-`,
// `text-shadow-`) whose family name doesn't sit immediately after `ring-`/
// `text-` — `ring-offset-gray-200` has no bare `ring-<family>` or `offset-
// <family>` substring to fall back on, so it needs its own alternative
// (`inset-ring-*` and `text-shadow-*` already matched via the embedded
// `ring-*`/`shadow-*` substring, but are listed explicitly so the coverage
// is stated, not accidental). The family group is Tailwind's 22 default
// palette families (the 5 grays plus the 17 hues); the step is 2-3 digits
// not immediately followed by more digits, which is `[0-9]{2,3}(?![0-9])`
// rather than `\b` — avoids doubling a second backslash on top of the ones
// this string already needs. Same single-line/no-newline requirement as the
// three patterns above.
const RAW_PALETTE_CLASS_PATTERN =
  "(?:text-shadow|text|bg|border|from|to|via|ring-offset|inset-ring|ring|divide|outline|decoration|shadow|fill|stroke|accent|caret|placeholder)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]{2,3}(?![0-9])";

// Two-Tier Text Rule (DESIGN.md → Colors → Named Rules, #2551/#2568). Text
// has two tiers: `text-ink`/`text-ink-muted` on cream, `text-cream`/
// `text-cream-quiet` on dark. `text-ink-soft` is not a tier (1.20:1 from ink),
// and every `text-cream/NN` is either the rejected `/85` or a hand-rolled copy
// of the `cream-quiet` token — arbitrary (`/[0.85]`) and re-alpha'd
// (`text-cream-quiet/80`) forms included. The `ink-soft` token itself stays for surfaces,
// so only the `text-` utility is banned. `\\x2F` is `/`: esquery ends a regex
// at the first slash, escaped or not.
const TEXT_INK_SOFT_PATTERN = "(?<![\\w-])text-ink-soft(?![\\w-])";
const TEXT_CREAM_ALPHA_PATTERN =
  "(?<![\\w-])text-cream(?:-quiet)?\\x2F(?:[0-9]|\\[)";

// Section-Heading Margin Rule (#2552 rule 4 / #2554). Bottom axis only —
// `mb-*`/`my-*` (including the negative form, `-mb-*`/`-my-*`) at any
// responsive prefix (the `:` alternate in the anchor covers `sm:`/`md:`/
// `lg:`/`desk:`/`xl:`/`2xl:` without enumerating them) — `mt-*` carries
// kicker-to-heading air inside a page opening and is deliberately
// untouched. Only a bare `mb-0`/`my-0` (the value ending there, not
// `mb-0.5`) is excluded by the lookahead, so this rule doesn't fight the
// inert-spacing cleanup for the same lines (#2553) while still catching a
// fractional value.
const EDITORIAL_HEADING_MARGIN_PATTERN = "(^|\\s|:)-?(mb|my)-(?!0!?(\\s|$))";

// Type Ramp Freeze (DESIGN.md → Typography, #2418). Twelve token steps
// (`text-display-2xl` … `text-label-sm`) already cover the ramp — an
// arbitrary `text-[9px]`/`text-[.8rem]`/`text-[1.05rem]`/`text-[0.4em]`/
// `text-[14vw]`/`text-[12pt]`/`text-[50%]`/`text-[3ch]` bypasses it outright;
// `text-[clamp(…)]`/`text-[calc(…)]` bypasses it with a computed value
// instead of a literal one, same bypass; and `text-[length:var(--text-*)]`
// (or Tailwind v4's shorthand for the same thing, `text-(length:--text-*)`)
// bypasses it while *looking* token-driven — the arbitrary-value form sets
// font-size alone and silently drops the step's line-height and tracking,
// which is exactly what DESIGN.md → Typography already tells authors never
// to write. Font-size literals only.
//
// Strategy is freeze-and-drain, not big-bang: the literals that already
// exist are frozen via `eslint-suppressions.json` (`--suppress-rule
// kcvv/no-off-ramp-font-size`), not fixed here, so this rule only stops the
// count from growing. Removed one instead of just moving it? Run `pnpm
// --filter @kcvv/web lint:prune` in the same commit — a suppression that no
// longer occurs fails `lint` outright otherwise (that's the "only shrinks"
// guarantee, not a bug). Same single-line/no-newline requirement as the
// patterns above.
//
// Registered under its own rule ID (`kcvv/no-off-ramp-font-size`, via
// `builtinRules` below) rather than folded into the shared
// `no-restricted-syntax` array used by the Motion/Colour/margin selectors
// above: ESLint's native suppressions freeze a *rule ID's total count per
// file*, not each selector inside it. Sharing the array would have let
// someone swap a frozen `text-[11px]` for a new `duration-700` in the same
// file — the shared count stays put, and CI stays green while a fresh
// off-ramp value ships.
const OFF_RAMP_FONT_SIZE_PATTERN =
  "text-\\[(?:(?:[0-9]+(?:\\.[0-9]+)?|\\.[0-9]+)(?:px|rem|em|vw|pt|%|ch)\\]|clamp\\(|calc\\(|length:)|text-\\(length:";

// Leading Freeze (DESIGN.md → Typography → The Leading Comes From The Step
// Rule, #2666) — see there for what's legal and why. This denylist catches
// everything `--leading-*: initial` (#2668) can't reach: the static
// `leading-none` (never a theme token, so a namespace reset cannot remove
// it), the four stock names `tight`/`snug`/`normal`/`relaxed` (pinned on
// purpose in `globals.css` until their last use drains), any arbitrary
// `leading-[…]`/`leading-(…)`, and a bare-number `leading-<n>` (computed
// from `--spacing`, not `--leading-*`). `loose` stays in the list too, even
// though the reset already drops it (0 uses) — so this rule still holds if
// it ever ships before #2668's reset lands. Denylist, not allowlist — an
// allowlist form (`leading-(?!hero|…)`) would also catch prose/test ids
// that happen to start with `leading-` (`leading-glyph`,
// `leading-and-trailing`). A new named `@theme` leading step is legal by
// omission — no rule edit needed. Anchored on `!` alongside start-of-string/
// whitespace/`:`, so Tailwind's important-modifier prefix (`!leading-none`)
// doesn't slip past — a `text-*/<n>` modifier form is deliberately NOT
// added to the anchor: `/` is also colour opacity (`text-ink/50`), and
// catching it would false-positive on every alpha-adjusted color class.
// Same single-line/no-newline requirement as the patterns above.
const OFF_RAMP_LEADING_PATTERN =
  "(?:^|[\\s:!])leading-(?:none|tight|snug|normal|relaxed|loose|[0-9]|\\[|\\()";

// Tracking Freeze (DESIGN.md → Typography, #2663) — same denylist
// rationale as `OFF_RAMP_LEADING_PATTERN` above, plus a leading `-`: unlike
// leading, Tailwind v4's `tracking` utility `supportsNegative`, so
// `-tracking-[…]`/`-tracking-wide` are real off-ramps too.
const OFF_RAMP_TRACKING_PATTERN =
  "(?:^|[\\s:!])-?tracking-(?:tighter|tight|normal|wide|wider|widest|\\[|\\()";

// One Focus Ring Rule (DESIGN.md → Components → Buttons, #2530/#3368). The
// whole site draws a single ring from `globals.css` (`:focus-visible`, 2px at
// a 2px offset, colour from `--focus-ring`). Every `@layer base` rule loses to
// a utility, so any of these on a component either recolours the ring or hides
// it:
//   1. an outline/ring utility under a focus-state variant — `focus-visible:`,
//      `focus-within:`, `group-`/`peer-` `focus`, `focus-visible`,
//      `focus-within` — or under `has-[…]:` (any condition);
//   2. a `focus:` ring, or a `focus:` outline other than `none`;
//   3. `outline-hidden`, `outline-0`, and `outline-none` under ANY prefix
//      (`md:`, `hover:`, `group-focus:` …) or none — except plain `focus:`.
// `focus:outline-none` (also under a responsive prefix) stays legal on
// purpose: it is how a `tabIndex={-1}` scroll target (a section the page
// moves focus to) opts out of a section-sized box; nothing a visitor can tab
// to is one. The ring's colour follows the ground (two `> *` rules in
// `globals.css`, keyed on the `bg-*` utilities); the one sanctioned deviation
// is the `focus-ring-inset` utility (List Row Fill Rule and its kin), which
// is a class name, not one of these utilities, so it needs no exemption.
// Same single-line/no-newline requirement as the patterns above.
const FOCUS_RING_PATTERN = [
  "(?<![\\w-])(?:(?:group-|peer-)?focus-(?:visible|within)|(?:group|peer)-focus):-?(?:outline|ring)-",
  "(?<![\\w-])focus:-?(?:ring-|outline-(?!none(?![\\w-])))",
  "(?<![\\w-])has-\\[[^\\]]*\\]:-?(?:outline|ring)-",
  "(?<!(?<![\\w-])focus:)(?<![\\w-])outline-none(?![\\w-])",
  "(?<![\\w-])outline-(?:hidden|0)(?![\\w-])",
].join("|");

const matchesClassString = (pattern) =>
  `:matches(Literal[value=/${pattern}/], TemplateElement[value.raw=/${pattern}/])`;

// Local plugin alias so the font-size/leading rules above get their own rule
// IDs while still reusing the battle-tested `no-restricted-syntax` engine —
// no new dependency, just the core rule registered twice under names
// nothing else shares.
const kcvvPlugin = {
  rules: {
    "no-off-ramp-font-size": builtinRules.get("no-restricted-syntax"),
    "no-off-ramp-leading": builtinRules.get("no-restricted-syntax"),
    "no-off-ramp-tracking": builtinRules.get("no-restricted-syntax"),
    "no-per-component-focus-ring": builtinRules.get("no-restricted-syntax"),
    "no-let": builtinRules.get("no-restricted-syntax"),
    // R73: no emoji as an icon (#4000); the rule is in `scripts/no-emoji-rule.mjs`.
    ...NO_EMOJI_PLUGIN_RULES,
    // R109: no identifier holds "footbalisto" (#4005); the rule is in `scripts/no-legacy-name-rule.mjs`.
    ...NO_LEGACY_NAME_PLUGIN_RULES,
    // R106: no `game` in an identifier outside the raw PSD layer (#4006); the rule is in `scripts/no-game-identifier-rule.mjs`.
    ...NO_DOMAIN_WORD_PLUGIN_RULES,
    // `func-style` skips `export default function`, so that shape gets its own selector.
    "no-default-function": builtinRules.get("no-restricted-syntax"),
    // `process.env` is read in the two env modules only (#3879).
    "no-process-env": builtinRules.get("no-restricted-syntax"),
    // A cast on parsed JSON asserts a shape nobody checked (#3878).
    "no-json-cast": builtinRules.get("no-restricted-syntax"),
    // A real rule, not a selector: "component or type" needs the export's name and kind.
    "use-client-exports": useClientExports,
    "no-mock-own-module": noMockOwnModule,
    // R129 and R16 (#4008): how a test sets env and its timeout; the rules are in `scripts/test-rules.mjs`.
    ...TEST_PLUGIN_RULES,
    // The zero-break prose rules (#3970): selectors in `eslint-rules/prose-rule-selectors.mjs`,
    // the files each one covers (and its allow list) in the blocks below.
    "server-only-env": builtinRules.get("no-restricted-syntax"),
    "no-story-argtypes-action": builtinRules.get("no-restricted-syntax"),
    "story-title-group": builtinRules.get("no-restricted-syntax"),
    "no-story-a11y-override": builtinRules.get("no-restricted-syntax"),
    "no-story-vitest-browser": builtinRules.get("no-restricted-imports"),
    "story-obj-typeof-meta": builtinRules.get("no-restricted-syntax"),
    "no-story-unknown-cast": builtinRules.get("no-restricted-syntax"),
    "no-remote-placeholder-image": builtinRules.get("no-restricted-syntax"),
    "no-unstable-cache": builtinRules.get("no-restricted-imports"),
    "no-draft-mode-import": builtinRules.get("no-restricted-imports"),
    "no-sanity-client-import": builtinRules.get("no-restricted-imports"),
    "no-function-expression": builtinRules.get("no-restricted-syntax"),
    "link-new-tab-rel": builtinRules.get("no-restricted-syntax"),
    "no-parse-int": builtinRules.get("no-restricted-syntax"),
    "no-match-row-kind-import": builtinRules.get("no-restricted-syntax"),
    "no-e2e-data-skip": builtinRules.get("no-restricted-syntax"),
    "no-e2e-geometry": builtinRules.get("no-restricted-syntax"),
    "no-rounded": builtinRules.get("no-restricted-syntax"),
    // R89 (#4004): a real rule that reports once per stock token, so the guarded list counts sites.
    "no-stock-text-size": noStockTextSize,
    "no-text-jersey": builtinRules.get("no-restricted-syntax"),
    "no-scroll-margin-target": builtinRules.get("no-restricted-syntax"),
    "no-off-curve-motion": builtinRules.get("no-restricted-syntax"),
    "no-hover-lift": builtinRules.get("no-restricted-syntax"),
    "no-grayscale": builtinRules.get("no-restricted-syntax"),
    "no-icon-library-import": builtinRules.get("no-restricted-imports"),
    "no-table-element": builtinRules.get("no-restricted-syntax"),
    "no-black-italic-accent": builtinRules.get("no-restricted-syntax"),
    "no-free-jersey-seed": builtinRules.get("no-restricted-syntax"),
    "no-bare-hover-reveal": builtinRules.get("no-restricted-syntax"),
    "no-soft-tint": builtinRules.get("no-restricted-syntax"),
    "no-raw-psd-shape": builtinRules.get("no-restricted-syntax"),
    "no-hand-copied-held-open-frame": builtinRules.get("no-restricted-syntax"),
    "no-chrome-width": builtinRules.get("no-restricted-syntax"),
    "no-static-search-decoders": builtinRules.get("no-restricted-imports"),
    "no-json-ld-literal": builtinRules.get("no-restricted-syntax"),
    "no-gradient-fill": builtinRules.get("no-restricted-syntax"),
    "no-arbitrary-shadow": builtinRules.get("no-restricted-syntax"),
    "no-blur": builtinRules.get("no-restricted-syntax"),
    "no-white-surface": builtinRules.get("no-restricted-syntax"),
    "no-black-surface": builtinRules.get("no-restricted-syntax"),
    "no-colour-literal": builtinRules.get("no-restricted-syntax"),
    "no-alpha-ink-text": builtinRules.get("no-restricted-syntax"),
    "hyphens-with-break-words": builtinRules.get("no-restricted-syntax"),
    "no-inline-pattern": builtinRules.get("no-restricted-syntax"),
    "display-big-with-font-black": builtinRules.get("no-restricted-syntax"),
    "no-retired-youth-name": builtinRules.get("no-restricted-syntax"),
    "no-suffixed-stamnummer": builtinRules.get("no-restricted-syntax"),
    "no-retired-motto": builtinRules.get("no-restricted-syntax"),
    "no-stray-sparkle": builtinRules.get("no-restricted-syntax"),
    "no-jeugd-sponsor-import": builtinRules.get("no-restricted-syntax"),
    // A real rule, not a selector: a decoder inside a nested function never runs.
    "use-server-decodes-first": useServerDecodesFirst,
    // The Effect rules (#3977): the shared shape bans are in `scripts/effect-rules.mjs`, the web's own
    // selectors in `eslint-rules/effect-rule-selectors.mjs`, the old sites on `eslint-suppressions.json`.
    ...EFFECT_PLUGIN_RULES,
    "or-die-needs-reason": orDieNeedsReason,
    "no-try-around-run-promise": builtinRules.get("no-restricted-syntax"),
    "no-bare-catch-to-empty": builtinRules.get("no-restricted-syntax"),
    "unstable-rethrow-first": builtinRules.get("no-restricted-syntax"),
    "no-effect-in-client-env": builtinRules.get("no-restricted-syntax"),
  },
};

const PROCESS_ENV_MESSAGE =
  "No `process.env` outside `src/lib/env/` — read a server var through `readBffEnv` / `readOptionalServerEnv` (`src/lib/env/server.ts`), a `NEXT_PUBLIC_*` var through `readPublicEnv` (`src/lib/env/client.ts`). `process.env.NODE_ENV` is the one exception. Rule: #3879.";

// A cast on parsed JSON asserts a shape nobody checked: `JSON.parse(x) as T`,
// `<T>JSON.parse(x)`, `(await r.json()) as T`, `await r.json<T>()`. A bare
// `as unknown` is honest and stays allowed, but `as unknown as T` is not (#3878,
// same selectors as `apps/api/eslint.config.mjs`, #3877).
const NOT_UNKNOWN = '[typeAnnotation.type!="TSUnknownKeyword"]';
const UNKNOWN = '[typeAnnotation.type="TSUnknownKeyword"]';
const JSON_CAST_MESSAGE =
  "No cast or type argument on parsed JSON: decode it with `S.decodeUnknown*(S.fromJsonString(schema))`, or `S.decodeUnknown*(schema)` on the result of `.json()`. A bare `as unknown` is fine. Rule: #3878.";
const OUTER_CASTS = [
  `TSAsExpression${NOT_UNKNOWN}`,
  `TSTypeAssertion${NOT_UNKNOWN}`,
];
// What the cast wraps: directly, or behind a bare `as unknown`.
const THROUGH = ["", `TSAsExpression${UNKNOWN} > `];
const JSON_SOURCES = [
  'CallExpression[callee.object.name="JSON"][callee.property.name="parse"]',
  'AwaitExpression > CallExpression[callee.property.name="json"]',
  'AwaitExpression > CallExpression[callee.property.name="catch"][callee.object.callee.property.name="json"]',
];
const JSON_CAST_SELECTORS = [
  ...OUTER_CASTS.flatMap((outer) =>
    THROUGH.flatMap((through) =>
      JSON_SOURCES.map((source) => `${outer} > ${through}${source}`),
    ),
  ),
  'CallExpression[callee.property.name="json"][typeArguments.params.length>0]',
].map((selector) => ({ selector, message: JSON_CAST_MESSAGE }));

// The files the zero-break prose rules (#3970) cover: product code and stories, never a test.
// R140 (#4006): the import patterns of `kcvv/no-sanity-client-import`; `extraRegex` adds a relative spelling.
const sanityClientImports = (extraRegex) => ({
  patterns: [
    {
      group: ["@sanity/client", "@/lib/sanity/client", "**/sanity/client"],
      allowTypeImports: true,
      message:
        "A Sanity read goes through `SanityService` (`lib/sanity/sanity-service.ts`): a repository requires it, a page reads through a loader. Never build or import a Sanity client (apps/web/CLAUDE.md). Rule: #4006, ledger row R140.",
    },
    ...(extraRegex
      ? [
          {
            regex: extraRegex,
            allowTypeImports: true,
            message:
              "A Sanity read goes through `SanityService` (`lib/sanity/sanity-service.ts`): never import the client module from inside `lib/sanity`. Rule: #4006, ledger row R140.",
          },
        ]
      : []),
  ],
});

const SRC_FILES = ["**/src/**/*.{ts,tsx}"];
// Stories, the mock and fixture files of `scripts/test-code.json` (`fixtureFile`) and the test support folders.
const STORY_SUPPORT_FILES = [
  "**/*.stories.{ts,tsx}",
  "**/*[.-]{mock,mocks,fixture,fixtures}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}",
  "test/fixtures/**/*.{ts,tsx}",
  "test/storybook/**/*.{ts,tsx}",
];
const TEST_FILES = ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"];

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  ...storybook.configs["flat/recommended"],
  // R01 (docs/agents/prose-rules-ledger.md): no `eslint-disable` or other inline directive; fix the
  // site. ESLint only warns on a leftover one, so `scripts/check-code-rules.test.mjs` holds it red.
  { linterOptions: { noInlineConfig: true } },
  // R73: no emoji as an icon, in any string, template text or JSX text (#4000). Tests are free.
  noEmojiConfig({ kcvv: kcvvPlugin }),
  // R109: no identifier holds "footbalisto", tests included; the list is empty (#4005).
  noLegacyNameConfig({ kcvv: kcvvPlugin }),
  // R106: the domain word is Match, tests included; the list is empty (#4006).
  noDomainWordConfig({ kcvv: kcvvPlugin }),
  ...testRulesConfig({
    kcvv: kcvvPlugin,
    // R16 (#4008): a timeout on purpose, one reason per file. A new one is red, and this list only shrinks
    // (`scripts/eslint-allow-lists.json`).
    timeoutAllowList: {
      "test/hooks/pre-commit.test.ts":
        "spawns the real ESLint and lint-staged on a fixture repo, seconds per case",
      "test/lint/eslint-rule-harness.ts":
        "loads the Next ESLint config once, in `beforeAll`, outside every test's own timeout",
      "test/lint/focus-ring-rule.test.ts":
        "loads the Next ESLint config once, in `beforeAll`",
      "test/lint/font-size-rule.test.ts":
        "loads the Next ESLint config once, in `beforeAll`",
      "test/lint/leading-rule.test.ts":
        "loads the Next ESLint config once, in `beforeAll`",
      "test/lint/no-json-cast-rule.test.ts":
        "loads the Next ESLint config once, in `beforeAll`",
      "test/lint/no-process-env-rule.test.ts":
        "loads the Next ESLint config once, in `beforeAll`",
      "test/lint/test-file-rules.test.ts":
        "loads the Next ESLint config once, in `beforeAll`",
      "test/lint/tracking-rule.test.ts":
        "loads the Next ESLint config once, in `beforeAll`",
      "test/lint/use-client-exports-rule.test.ts":
        "loads the Next ESLint config once, in `beforeAll`",
    },
  }),
  {
    // No test goes through the `ManagedRuntime` behind `runPromise` (#3944 rule 2, #4126): a test gives a
    // loader `SanityService.layerTest`. The one file that tests the real layer is the allow list, pinned in
    // `scripts/eslint-allow-lists.json`, so it can only shrink.
    files: ["**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts}"],
    ignores: ["src/lib/sanity/tests/sanity-service.test.ts"],
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/no-mock-sanity-client": "error" },
  },
  {
    settings: {
      next: {
        rootDir: __dirname,
      },
      // ponytail: pinned instead of "detect" — eslint-plugin-react's version
      // sniffer calls the `context.getFilename()` API that ESLint 10 removed.
      // Bump this when React majors; drop it when the plugin supports v10.
      react: {
        version: "19.2",
      },
    },
  },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "storybook-static/**",
      "coverage/**",
      // `scripts/**` only matches when eslint's cwd is `apps/web`. Any caller
      // that invokes eslint from the repository root without first `cd`-ing
      // in — a manual `eslint .` at the repo root, say — reads this path as
      // `apps/web/scripts/…`, so without the second entry a run like that
      // lints a file `pnpm lint` deliberately skips, and can block on a rule
      // CI never runs (#3013). `lint-staged`'s own `apps/web` glob is not
      // that caller any more: its command now `cd`s into `apps/web` first
      // (#2418, root `package.json`'s `lint-staged`, needed so
      // `eslint-suppressions.json`'s cwd-relative keys resolve) — but this
      // pair stays as the guard for whatever still doesn't. A blanket
      // `**/scripts/**` would be wrong: it would also swallow
      // `test/scripts/*.test.ts`, which IS linted today. The gitignored
      // entries above need no such pair — nothing under them can ever be
      // staged, so lint-staged never hands them to eslint.
      "scripts/**",
      "apps/web/scripts/**",
      "next-env.d.ts",
      // Fully generated by `sanity typegen generate`, never hand-edited —
      // same reason `next-env.d.ts` is here. Regenerating this file (wired
      // into `@kcvv/web#build` via `turbo.json`'s `dependsOn`) rewrites it
      // from scratch, so any hand edit of it is lost on a regen; ignoring the
      // whole file here is how it stays clean (#2858 PR review finding 1).
      // Leading `**/` so this still matches if eslint is ever invoked (and
      // its ignore basePath resolved) from the repo root — a manual
      // `eslint .` at the repo root, not `lint-staged`, which no longer runs
      // this workspace's eslint from there (#2418) — not just via the
      // `@kcvv/web`-scoped script.
      "**/src/lib/sanity/sanity.types.ts",
    ],
  },
  {
    // Allow unused variables that start with underscore (common convention)
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
    },
  },
  {
    // `tests/vitest-matchers.d.ts` augments Vitest's generic `Assertion<R, T>`.
    // TypeScript demands the same type-parameter names as the original, so `T`
    // cannot be renamed `_T` and stays unused in the one overload it adds.
    files: ["**/tests/vitest-matchers.d.ts"],
    rules: { "@typescript-eslint/no-unused-vars": "off" },
  },
  {
    // Motion Vocabulary bans (DESIGN.md → Motion, #2658). Test/spec files
    // are exempt — #2507 established the bare `animate-pulse` token as the
    // correct thing to write in a test selector (e.g.
    // `MatchLineup.test.tsx`, `MatchEvents.test.tsx`, both
    // `[class*="animate-pulse"]`), so guarding it there would be wrong, not
    // just unnecessary.
    // Leading `**/` for the same reason as the `ignores` entry above:
    // ESLint resolves these globs against the **cwd**, not the config
    // file. Historically, `lint-staged` in `.husky/pre-commit` invoked
    // ESLint from the repository root, where these paths start
    // `apps/web/src` — a bare `src/**` never matched there, so every rule
    // below was inert at commit time and ESLint deleted the valid
    // disable comments that reference them as unused directives (#3013).
    // `lint-staged`'s `apps/web` glob no longer runs from the repository
    // root at all (#2418) — its command `cd`s into `apps/web` first — but
    // the leading `**/` stays, since a manual `eslint .` at the repo root
    // is still a caller this needs to survive.
    files: ["**/src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: matchesClassString(OFF_SCALE_DURATION_PATTERN),
          message:
            "Off-scale duration — the Three Speeds Rule allows only duration-150, duration-300 or duration-500 (apps/web/DESIGN.md → Motion). A duration outside those three is not a speed.",
        },
        {
          selector: matchesClassString(ARBITRARY_MOTION_VALUE_PATTERN),
          message:
            "Arbitrary motion value — bracket syntax bypasses the `@theme` namespace reset entirely (apps/web/DESIGN.md → Motion, the Namespace Rule). Use a sanctioned duration/curve/loop token instead.",
        },
        {
          selector: matchesClassString(UNGUARDED_LOOP_PATTERN),
          message:
            "Unguarded loop — an animate- utility needs a motion-safe: (or motion-reduce: to remove it) guard so prefers-reduced-motion can stop it (apps/web/DESIGN.md → Motion, the Reduced-Motion Rule).",
        },
        {
          selector: matchesClassString(TRANSITION_ALL_PATTERN),
          message:
            "transition-all — list the properties that actually change (transition-[translate,box-shadow] for the press-down, transition-colors for colour-only toggles) so nothing else, filter included, eases along (apps/web/DESIGN.md → Motion, #2493).",
        },
        {
          selector: matchesClassString(
            TRANSITION_TRANSFORM_FOR_TRANSLATE_PATTERN,
          ),
          message:
            "This class string moves with translate-x-*/translate-y-* but its transition list names `transform` — in Tailwind v4 those utilities set the `translate` property, so the move would snap. Name `translate` (PRESS_DOWN_TRANSITION in components/design-system/press-down.ts), or `transform` only for a CSS-variable transform (apps/web/DESIGN.md → Motion, the Named Properties Rule, #2493).",
        },
        {
          selector: matchesClassString(RAW_PALETTE_CLASS_PATTERN),
          message:
            "Raw Tailwind palette class — every colour comes from a design token, never a bare palette class (apps/web/DESIGN.md → Colors, the Token-Only Colour Rule).",
        },
        {
          selector: matchesClassString(TEXT_INK_SOFT_PATTERN),
          message:
            "text-ink-soft is not a text tier — body voice is text-ink, metadata is text-ink-muted (apps/web/DESIGN.md → Colors, the Two-Tier Text Rule). bg-ink-soft stays allowed.",
        },
        {
          selector: matchesClassString(TEXT_CREAM_ALPHA_PATTERN),
          message:
            "Fractional cream text — on dark, body voice is text-cream and metadata is text-cream-quiet, never on jersey-deep (apps/web/DESIGN.md → Colors, the Two-Tier Text Rule and the Whole-Cream Rule).",
        },
        {
          selector: `JSXOpeningElement[name.name="EditorialHeading"] > JSXAttribute[name.name="className"] ${matchesClassString(EDITORIAL_HEADING_MARGIN_PATTERN)}`,
          message:
            "A section heading's bottom margin belongs to <SectionHeader> (mb-8 sm:mb-10, #2552 rule 5). <EditorialHeading> carries no margin of its own (#2552 rule 4). Whether this heading should be a <SectionHeader> is a judgement this rule does not make.",
        },
      ],
    },
  },
  {
    // Type Ramp Freeze (DESIGN.md → Typography, #2418) — its own config
    // block, own plugin, own rule ID. Kept separate from the block above on
    // purpose: see the comment on `OFF_RAMP_FONT_SIZE_PATTERN` for why this
    // selector may not share a rule ID (and so a suppression count) with any
    // other selector.
    files: ["**/src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-off-ramp-font-size": [
        "error",
        {
          selector: matchesClassString(OFF_RAMP_FONT_SIZE_PATTERN),
          message:
            "Off-ramp literal font size — the type ramp has a token for every step (apps/web/DESIGN.md → Typography). A text-[…px]/[…rem]/[…em]/[…vw]/[…pt]/[…%]/[…ch], text-[clamp(…)]/[calc(…)], text-[length:…] or text-(length:…) bypasses it and silently drops the step's line-height and tracking. Existing call sites are frozen in eslint-suppressions.json under this rule's own ID; new code must use a text-* token. Replaced one instead of just moving it? Run `pnpm --filter @kcvv/web lint:prune` in the same commit.",
        },
      ],
    },
  },
  {
    // Leading Freeze (DESIGN.md → Typography, #2666) — its own config block,
    // same plugin, own rule ID. Kept separate from the block above on
    // purpose: see the comment on `OFF_RAMP_FONT_SIZE_PATTERN` for why this
    // selector may not share a rule ID (and so a suppression count) with any
    // other selector.
    files: ["**/src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-off-ramp-leading": [
        "error",
        {
          selector: matchesClassString(OFF_RAMP_LEADING_PATTERN),
          message:
            "Off-ramp leading — the role token owns leading (apps/web/DESIGN.md → Typography). The only legal leading-* utilities are the named @theme steps leading-hero, leading-hero-lead and leading-label-wrap. Existing call sites are frozen in eslint-suppressions.json under this rule's own ID; new code must not add a leading-* utility. Replaced one instead of just moving it? Run `pnpm --filter @kcvv/web lint:prune` in the same commit.",
        },
      ],
    },
  },
  {
    // Tracking Freeze (DESIGN.md → Typography, #2663) — own rule ID, own
    // block, for the same reason as the Leading Freeze block above (see
    // `OFF_RAMP_FONT_SIZE_PATTERN`'s comment).
    files: ["**/src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-off-ramp-tracking": [
        "error",
        {
          selector: matchesClassString(OFF_RAMP_TRACKING_PATTERN),
          message:
            "Off-ramp tracking — tracking is a property of the type step (apps/web/DESIGN.md → Typography). Each text-* token already carries its own letter-spacing; no component sets tracking by hand. Existing call sites are frozen in eslint-suppressions.json under this rule's own ID; new code must not add a tracking-* utility. Replaced one instead of just moving it? Run `pnpm --filter @kcvv/web lint:prune` in the same commit.",
        },
      ],
    },
  },
  {
    // One Focus Ring Rule (#3368) — own rule ID, own block, the same shape as
    // its peers (test/spec files exempt, nothing else). The inset ring is the
    // `focus-ring-inset` utility, so no file needs an exemption.
    files: ["**/src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-per-component-focus-ring": [
        "error",
        {
          selector: matchesClassString(FOCUS_RING_PATTERN),
          message:
            "A per-component focus ring or a hidden outline — the site draws ONE global focus ring from globals.css (apps/web/DESIGN.md → Buttons). A focus-visible:/focus-within:/group-focus*:/has-[…]: outline or ring utility, a focus: ring, outline-hidden, outline-0 or outline-none (other than plain focus:outline-none) recolours or hides it. The ring colour comes from the ground (globals.css); an inset ring is `focus-ring-inset`; a text-input shell adds `focus-ring-within`.",
        },
      ],
    },
  },
  {
    // 'use client' files export components and types only (#3839). Own rule ID,
    // own block: `no-restricted-syntax` is replaced per matching block, this rule is not.
    files: ["**/src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/use-client-exports": "error" },
  },
  {
    // No `let` (#3717, #3842, #3843) — own rule ID, own block, so no other
    // `no-restricted-syntax` block can replace it. Covers every linted file:
    // source, tests, stories, e2e, test infrastructure and `.storybook/`.
    files: ["**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts}"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "no-nested-ternary": "error",
      // A test fakes an edge, never a module this repo owns (#3968): docs/agents/testing-ops.md.
      "kcvv/no-mock-own-module": "error",
      "kcvv/no-let": [
        "error",
        {
          selector: 'VariableDeclaration[kind="let"]',
          message:
            "No `let` — use `const` (a `let` + `try/catch` becomes a helper that returns; a counter becomes `reduce`/`map`). Rule: #3717.",
        },
      ],
    },
  },
  {
    // Arrow functions only in every linted file (#3868 components, #3869 the rest of `src`,
    // #3870 tests, stories, `test/` and `.storybook/`; rule: #3865): a `function` declaration
    // becomes `const name = () => …`. Own rule IDs, own block, like `kcvv/no-let` above.
    files: ["**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts}"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "func-style": ["error", "expression"],
      // R128 (#4006): a function expression only where the function reads `this` or `arguments`.
      "kcvv/no-function-expression": ["error", ...prose.NO_FUNCTION_EXPRESSION],
      "kcvv/no-default-function": [
        "error",
        {
          selector: "ExportDefaultDeclaration > FunctionDeclaration",
          message:
            "No `export default function` — write `const Name = () => …;` then `export default Name;`. Rule: #3865.",
        },
      ],
    },
  },
  {
    // No cast on parsed JSON (#3878) — own rule ID, own block, like `kcvv/no-let` above.
    // Covers every linted file: source, tests, stories, e2e and test infrastructure.
    files: ["**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts}"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-json-cast": ["error", ...JSON_CAST_SELECTORS],
    },
  },
  {
    // `process.env` is read in `src/lib/env/` only (#3879): `server.ts` decodes the
    // server vars, `client.ts` reads the `NEXT_PUBLIC_*` ones literally. Own rule ID, own
    // block, like `kcvv/no-let` above. Tests and stories set and read env on purpose;
    // config files outside `src` (`next.config.*`, `playwright.config.*`) are not in scope.
    // `process.env.NODE_ENV` is exempt: it is a compiler constant the minifier folds, so
    // the dev-only branches vanish from production only when it is written out.
    files: ["src/**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts}"],
    ignores: [
      "src/lib/env/client.ts",
      "src/lib/env/server.ts",
      "**/*.test.{ts,tsx,js,jsx,mjs,cjs,mts,cts}",
      "**/*.stories.{ts,tsx,js,jsx,mjs,cjs,mts,cts}",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-process-env": [
        "error",
        {
          // `process.env`, `process["env"]` and `globalThis.process.env`, unless it is
          // the object of `.NODE_ENV`.
          selector:
            ':matches(MemberExpression[object.name="process"][property.name="env"], MemberExpression[object.name="process"][property.value="env"], MemberExpression[object.object.name=/^(globalThis|window|self|global)$/][object.property.name="process"][property.name="env"]):not(MemberExpression[computed=false][property.name="NODE_ENV"] > .object)',
          message: PROCESS_ENV_MESSAGE,
        },
        {
          // `const { env } = process`
          selector:
            'VariableDeclarator[init.name="process"] > ObjectPattern > Property[key.name="env"]',
          message: PROCESS_ENV_MESSAGE,
        },
      ],
    },
  },
  {
    // /share's story templates and looks are rasterised by html-to-image,
    // which needs a plain `<img>` with an exact, same-origin src —
    // `next/image`'s lazy loading and srcset would capture blank or the wrong
    // size. Covers the generated-PNG preview in SharePage too.
    files: ["src/components/share/**/*.tsx"],
    rules: { "@next/next/no-img-element": "off" },
  },
  {
    // `app/[shortLink]` (#3573) is a one-segment dynamic page, so the rule
    // below sees EVERY one-segment href (`/hulp`, `/privacy`, `/test-route`) as
    // a page and asks for `<Link>`. Production code is unaffected (it already
    // links with `<Link>`); tests and stories render raw anchors on purpose, to
    // drive click delegation and analytics with a plain element, and never
    // navigate.
    files: ["**/*.test.{ts,tsx}", "**/*.stories.tsx"],
    rules: { "@next/next/no-html-link-for-pages": "off" },
  },
  {
    // Test-file rules: img rules off (we mock Next.js Image), plus the
    // module-scope import guard, the window-size ban and the fixed-port ban above.
    files: ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
    rules: {
      "@next/next/no-img-element": "off",
      "jsx-a11y/alt-text": "off",
      "no-restricted-syntax": [
        "error",
        {
          selector: IN_BODY_ROUTE_IMPORT,
          message:
            "Hoist this page/route module import to module scope — Vitest charges an in-body dynamic import against testTimeout, which breaks under CI contention (apps/web/CLAUDE.md).",
        },
        {
          selector: WINDOW_SIZE_WRITE,
          message:
            "Do not write innerWidth/innerHeight in a test — Vitest's shim keeps the value and happy-dom never sees it, so matchMedia and resize stay on the old viewport (#3142). Use window.happyDOM.setViewport({ width, height }).",
        },
        {
          selector: FIXED_PORT_LISTEN,
          message:
            "A test may not bind a fixed TCP port — parallel worktrees collide on it (#3109). Listen on port 0 and read the port the OS assigned.",
        },
      ],
    },
  },
  {
    // `loading.tsx`/`*.stories.tsx` may not import `./page` (#3188, review
    // round 2 finding 4) — Next's webpack build tree-shakes a route's
    // server-only import graph (Effect runtime, repositories, Next's own
    // server APIs) away from a sibling that only reads a fixed-copy
    // constant, but Storybook's Vite build and Vitest's browser mode both
    // evaluate the whole module eagerly, throwing `ReferenceError: process
    // is not defined` the moment anything visits the sibling. Five routes
    // (jeugd, nieuws, ploegen, evenementen, club/ultras, galerij) hit this
    // by importing shared copy straight from `page.tsx`; each now has its
    // own `copy.ts` instead. `layout.tsx` → `./page` imports are NOT
    // restricted — layout modules already sit in every route's server
    // render path regardless, so there is nothing this rule protects there.
    files: ["**/src/app/**/loading.{ts,tsx}", "**/*.stories.{ts,tsx}"],
    // `Privacy.stories.tsx` imports `page.tsx`'s DEFAULT export (the real
    // page component itself, not a shared copy constant) — a deliberate
    // "Pages/*" design reference for a page docblocked as "a pure,
    // synchronous server component with no data dependencies", so nothing
    // server-only comes along with it (verified: this story already runs
    // clean under both Storybook layers). The risk this rule guards
    // against — a server-only import graph riding along on a *named*
    // export — doesn't apply here; excluding the one file is narrower
    // than loosening the rule for everyone.
    ignores: ["**/privacy/Privacy.stories.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "./page",
              message:
                "Importing from the sibling page.tsx drags its whole server-only import graph into Storybook's/Vitest's eager browser build (ReferenceError: process is not defined) — move the shared value to a standalone copy.ts instead (apps/web/CLAUDE.md).",
            },
          ],
        },
      ],
    },
  },
  // ---- The zero-break prose rules (#3970). One own rule ID each, like `kcvv/no-let` above, so no
  // other `no-restricted-*` block can replace one and a suppression counts one rule. An allow list
  // is a named file list in `ignores`, pinned in `scripts/eslint-allow-lists.json`: a new entry is red in
  // the ratchet (docs/agents/module-borders.md), never a line in `eslint-suppressions.json`.
  {
    // R04: the server env module is `server-only` (apps/api/CLAUDE.md). Vitest and Storybook alias the
    // package to an empty module (vitest.config.ts, .storybook/main.ts).
    files: ["src/lib/env/server.ts"],
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/server-only-env": ["error", ...prose.SERVER_ONLY_ENV] },
  },
  {
    // R06, R08, R133: story conventions (apps/web/CLAUDE.md, docs/agents/testing-ops.md).
    files: ["**/*.stories.{ts,tsx}"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-story-argtypes-action": ["error", ...prose.NO_ARGTYPES_ACTION],
      "kcvv/story-title-group": ["error", ...prose.STORY_TITLE_GROUP],
      "kcvv/no-story-a11y-override": ["error", ...prose.NO_STORY_A11Y_OVERRIDE],
      // R05, R07 (#4007): the story type, no `as unknown as`.
      "kcvv/story-obj-typeof-meta": ["error", ...prose.STORY_OBJ_TYPEOF_META],
      "kcvv/no-story-unknown-cast": ["error", ...prose.NO_STORY_UNKNOWN_CAST],
      // R134: a story sets the viewport with `globals.viewport`, never by hand.
      "kcvv/no-story-vitest-browser": [
        "error",
        {
          paths: [
            {
              name: "vitest/browser",
              message:
                "A story never imports `vitest/browser` to set the viewport by hand — set `globals.viewport` (docs/agents/testing-ops.md). Rule: #3970.",
            },
          ],
        },
      ],
    },
  },
  {
    // R104 (#4007): story and mock imagery is local. No allow list. The mock and fixture files are the
    // ones `scripts/test-code.json` counts (`fixtureFile`), plus the two test support folders.
    files: STORY_SUPPORT_FILES,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      // R02: a mock or fixture lookup is narrowed by `present()` or `?? fallback`, never a `!`.
      "@typescript-eslint/no-non-null-assertion": "error",
      "kcvv/no-remote-placeholder-image": [
        "error",
        ...prose.NO_REMOTE_PLACEHOLDER_IMAGE,
      ],
    },
  },
  {
    // R11: no web-side data cache in front of a BFF read (apps/web/CLAUDE.md). The allow list is the
    // `.ics` route (its documented exception) and the two files that cache a Sanity read.
    files: SRC_FILES,
    ignores: [
      ...TEST_FILES,
      "src/app/api/calendar.ics/route.ts",
      "src/app/api/search/route.ts",
      "src/lib/server/short-links.ts",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-unstable-cache": [
        "error",
        {
          paths: [
            {
              name: "next/cache",
              importNames: ["unstable_cache"],
              message:
                "No web-side data cache in front of a BFF read: the BFF owns caching (apps/web/CLAUDE.md). Rule: #3970.",
            },
          ],
        },
      ],
    },
  },
  {
    // R127 (#4006): preview mode is decided in one place. `draftMode()` is read by the root layout, the two
    // preview routes (they toggle it) and `lib/sanity/sanity-service.ts`, whose `isPreviewMode` every other
    // file calls.
    files: SRC_FILES,
    ignores: [
      ...TEST_FILES,
      "src/app/layout.tsx",
      "src/app/api/preview/enable/route.ts",
      "src/app/api/preview/disable/route.ts",
      "src/lib/sanity/sanity-service.ts",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-draft-mode-import": [
        "error",
        {
          paths: [
            {
              name: "next/headers",
              importNames: ["draftMode"],
              message:
                "Preview mode is decided in one place: call `isPreviewMode()` from `lib/sanity/sanity-service.ts` (apps/web/CLAUDE.md). Rule: #4006, ledger row R127.",
            },
          ],
        },
      ],
    },
  },
  {
    // R140 (#4006): a Sanity read goes through `SanityService`. The module that builds the clients
    // (`lib/sanity/client.ts`) and `@sanity/client` itself are imported by the service and by nothing
    // else, a type import aside. The allow list: the module itself, the service, and the preview
    // endpoint that hands the published client to `validatePreviewUrl` to check the Studio's secret.
    files: SRC_FILES,
    ignores: [
      ...TEST_FILES,
      "src/lib/sanity/client.ts",
      "src/lib/sanity/sanity-service.ts",
      "src/app/api/preview/enable/route.ts",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/no-sanity-client-import": ["error", sanityClientImports()] },
  },
  {
    // The same rule inside `lib/sanity`, where the module is reached by a bare relative path from any
    // depth (`./client`, `../client`). Outside that folder a sibling called `client` is another module.
    // This block comes later, so its options replace the first block's: they hold the same patterns.
    files: ["**/src/lib/sanity/**/*.{ts,tsx}"],
    ignores: [
      ...TEST_FILES,
      "src/lib/sanity/client.ts",
      "src/lib/sanity/sanity-service.ts",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-sanity-client-import": [
        "error",
        sanityClientImports(String.raw`^(?:\.{1,2}/)+client$`),
      ],
    },
  },
  {
    // R12: a PSD id from a URL goes through `parsePsdId` (lib/utils/psd-id.ts).
    files: ["**/src/app/**/*.{ts,tsx}"],
    ignores: TEST_FILES,
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/no-parse-int": ["error", ...prose.NO_PARSE_INT] },
  },
  {
    // R13: `matchRowKind()` is imported in 9 listed files. The allow list: the function's own file
    // and the eight that decide a row's kind from a raw match.
    files: SRC_FILES,
    ignores: [
      ...TEST_FILES,
      "src/lib/utils/match-display.ts",
      "src/lib/utils/ical.ts",
      "src/lib/mappers/match.mapper.ts",
      "src/lib/utils/match-schedule.ts",
      "src/components/home/MatchbalBand/matchbal-band.ts",
      "src/lib/utils/first-teams.ts",
      "src/app/(main)/kalender/utils.ts",
      "src/app/(main)/wedstrijd/\\[matchId\\]/utils.ts",
      "src/app/(main)/nieuws/\\[slug\\]/utils.ts",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-match-row-kind-import": [
        "error",
        ...prose.NO_MATCH_ROW_KIND_IMPORT,
      ],
    },
  },
  {
    // R14: no E2E spec skips on data (docs/agents/testing-ops.md).
    files: ["**/test/e2e/**/*.ts"],
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/no-e2e-data-skip": ["error", ...prose.NO_E2E_DATA_SKIP] },
  },
  {
    // R15: E2E asserts no geometry (#4008). No allow list: geometry is a story's `play`.
    files: ["**/test/e2e/**/*.ts"],
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/no-e2e-geometry": ["error", ...prose.NO_E2E_GEOMETRY] },
  },
  {
    // R217: a link that opens a new tab carries `rel="noopener noreferrer"`, whatever its href.
    // Stories and tests render links too, so every `.tsx` file counts.
    files: ["**/*.{jsx,tsx}"],
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/link-new-tab-rel": ["error", ...prose.LINK_NEW_TAB_REL] },
  },
  {
    // The design rules that read a class string (apps/web/DESIGN.md): R83 shape, R91 `jersey` text,
    // R92 anchor offsets, R93 curve and loops, R94 hover lift, R98 black italic, R100 hover reveal, R84 blur, R85 shadow literals.
    files: SRC_FILES,
    ignores: TEST_FILES,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-rounded": ["error", ...prose.NO_ROUNDED],
      "kcvv/no-text-jersey": ["error", ...prose.NO_TEXT_JERSEY],
      "kcvv/no-scroll-margin-target": [
        "error",
        ...prose.NO_SCROLL_MARGIN_TARGET,
      ],
      "kcvv/no-off-curve-motion": ["error", ...prose.NO_OFF_CURVE_MOTION],
      "kcvv/no-hover-lift": ["error", ...prose.NO_HOVER_LIFT],
      "kcvv/no-black-italic-accent": ["error", ...prose.NO_BLACK_ITALIC_ACCENT],
      "kcvv/no-bare-hover-reveal": ["error", ...prose.NO_BARE_HOVER_REVEAL],
      // R85 and R84 (#4002): a shadow is a named token, and nothing blurs. No allow list, no old sites.
      "kcvv/no-arbitrary-shadow": ["error", ...prose.NO_ARBITRARY_SHADOW],
      "kcvv/no-blur": ["error", ...prose.NO_BLUR],
    },
  },
  {
    // R89 (#4004): the twelve role steps are the ramp; a stock size utility is legacy, no new use. The old
    // sites are a guarded list in `eslint-suppressions.json`. The allow list is the table skin, `font-mono
    // text-xs` (DESIGN.md → The One Table Skin Rule), which has exactly two call sites.
    files: SRC_FILES,
    ignores: [
      ...TEST_FILES,
      // The table skin of the standings: `font-mono text-xs` on the list and the table.
      "**/src/components/team/StandingsTable/StandingsTable.tsx",
      // The table skin of a table in an article: `[&>table]:font-mono [&>table]:text-xs`.
      "**/src/components/article/blocks/HtmlTableBlock/HtmlTableView.tsx",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/no-stock-text-size": "error" },
  },
  {
    // R95: greyscale belongs to sponsor logos. The allow list is `components/sponsors/` and the past
    // `EventDetailBlock` card, whose greyscaled facts are locked in
    // docs/design/mockups/go-live-art3-event-hero-strip/locked.md.
    files: SRC_FILES,
    ignores: [
      ...TEST_FILES,
      "**/src/components/sponsors/**",
      "**/src/components/article/blocks/EventDetailBlock/EventDetailBlock.tsx",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/no-grayscale": ["error", ...prose.NO_GRAYSCALE] },
  },
  {
    // R101: the soft status tints are the Alert's (allow list: `design-system/Alert/`).
    files: SRC_FILES,
    ignores: [...TEST_FILES, "**/src/components/design-system/Alert/**"],
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/no-soft-tint": ["error", ...prose.NO_SOFT_TINT] },
  },
  {
    // R111: the held-open frame is imported (allow list: where the constant is defined).
    files: SRC_FILES,
    ignores: [
      ...TEST_FILES,
      "**/src/components/home/FirstTeamsBlock/FirstTeamsBlock.tsx",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-hand-copied-held-open-frame": [
        "error",
        ...prose.NO_HAND_COPIED_HELD_OPEN_FRAME,
      ],
    },
  },
  {
    // R125: the 1440 chrome width (allow list: the two chrome files).
    files: SRC_FILES,
    ignores: [
      ...TEST_FILES,
      "**/src/components/layout/SiteHeader/SiteHeader.tsx",
      "**/src/components/layout/SiteFooter/SiteFooter.tsx",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/no-chrome-width": ["error", ...prose.NO_CHROME_WIDTH] },
  },
  {
    // R210 (#3959): no gradient as a surface fill. The allow list is the three files with a gradient
    // on purpose: the edge fade of `<ScrollHint>` (two files) and the photo overlay of `<IdentityBand>`.
    files: SRC_FILES,
    ignores: [
      ...TEST_FILES,
      "**/src/components/design-system/ScrollHint/ScrollOverlay.tsx",
      "**/src/components/design-system/ScrollHint/ScrollRail.tsx",
      "**/src/components/home/IdentityBand/IdentityBand.tsx",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-gradient-fill": ["error", ...prose.NO_GRADIENT_FILL],
    },
  },
  {
    // R86 (#3959): `bg-black` is never a surface, in any file (the allow list of the white check below does
    // not reach it).
    files: SRC_FILES,
    ignores: TEST_FILES,
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/no-black-surface": ["error", ...prose.NO_BLACK_SURFACE] },
  },
  {
    // R86 (#3959): white is a sheet of paper. The allow list is the five files
    // where `bg-white` is paper on purpose: the `<ClippedCard>` primitive, the "Wit" card of
    // `<PackageExplainer>`, and the scheurkalender print sheet (its page, its print button, its skeleton).
    files: SRC_FILES,
    ignores: [
      ...TEST_FILES,
      "**/src/components/design-system/ClippedCard/ClippedCard.tsx",
      "**/src/components/sponsors/PackageExplainer/PackageExplainer.tsx",
      "**/src/components/scheurkalender/ScheurkalenderPage.tsx",
      "**/src/components/scheurkalender/PrintButton.tsx",
      "**/src/app/(main)/scheurkalender/loading.tsx",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-white-surface": ["error", ...prose.NO_WHITE_SURFACE],
    },
  },
  {
    // R87: every colour is a token. The allow list is the seven `FILE_TYPES` values of `<DownloadButton>`
    // (DESIGN.md → The File-Type Stamp Exception), `BRAND` in `lib/constants.ts` (read by the manifest and
    // the viewport `themeColor`, where a CSS variable cannot be), the print CSS of the scheurkalender (white
    // paper on purpose, #3959) and the two satori renderers, which cannot
    // read a CSS variable either: the `/share` cards (`components/share/`) and the OG card (`lib/og/`). A story holds the
    // Storybook `backgrounds` values and prose, so a story file is out of scope (like a test); the one mock
    // that only stories import, a gradient standing in for a photo, is on the list.
    files: SRC_FILES,
    ignores: [
      ...TEST_FILES,
      "**/*.stories.{ts,tsx}",
      "**/src/components/design-system/storybook-mocks.tsx",
      "**/src/components/design-system/DownloadButton/DownloadButton.tsx",
      "**/src/lib/constants.ts",
      "**/src/components/scheurkalender/ScheurkalenderPage.tsx",
      "**/src/components/share/**",
      "**/src/lib/og/**",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-colour-literal": ["error", ...prose.NO_COLOUR_LITERAL],
    },
  },
  {
    // R88 (#3959): alpha ink text only inside `components/design-system/`, where the controls take their
    // tone from their own primitives (DESIGN.md → The Two-Tier Text Rule).
    files: SRC_FILES,
    ignores: [...TEST_FILES, "**/src/components/design-system/**"],
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/no-alpha-ink-text": ["error", ...prose.NO_ALPHA_INK_TEXT] },
  },
  {
    // R90 (#3959), R103 and R110: a class string and a text. No allow list, no old sites.
    files: SRC_FILES,
    ignores: TEST_FILES,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/hyphens-with-break-words": [
        "error",
        ...prose.HYPHENS_WITH_BREAK_WORDS,
      ],
      "kcvv/display-big-with-font-black": [
        "error",
        ...prose.DISPLAY_BIG_WITH_FONT_BLACK,
      ],
      "kcvv/no-retired-youth-name": ["error", ...prose.NO_RETIRED_YOUTH_NAME],
    },
  },
  {
    // R102: a flat pattern fill reads `var(--pattern-*)`. The allow list is the two satori renderers, which
    // cannot read a CSS variable: the `/share` cards (`components/share/`) and the OG card (`lib/og/`).
    files: SRC_FILES,
    ignores: [...TEST_FILES, "**/src/components/share/**", "**/src/lib/og/**"],
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/no-inline-pattern": ["error", ...prose.NO_INLINE_PATTERN] },
  },
  {
    // R132: JSON-LD renders only through `<JsonLd>`.
    files: SRC_FILES,
    ignores: [...TEST_FILES, "**/src/components/seo/JsonLd.tsx"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-json-ld-literal": ["error", ...prose.NO_JSON_LD_LITERAL],
    },
  },
  {
    // R218, R219: two brand facts (apps/web/PRODUCT.md → Brand Commitments).
    files: SRC_FILES,
    ignores: TEST_FILES,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-suffixed-stamnummer": ["error", ...prose.NO_SUFFIXED_STAMNUMMER],
      "kcvv/no-retired-motto": ["error", ...prose.NO_RETIRED_MOTTO],
    },
  },
  {
    // R220 (#3959): `✦` is allowed in two files: the section divider, and the `✦ SLIM` postmark of
    // the search answer card.
    files: SRC_FILES,
    ignores: [
      ...TEST_FILES,
      "**/src/components/design-system/QASectionDivider/QASectionDivider.tsx",
      "**/src/components/search/SearchAnswerCard.tsx",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/no-stray-sparkle": ["error", ...prose.NO_STRAY_SPARKLE] },
  },
  {
    // R96: icons come from the single icon source, `src/lib/icons.redesign.ts` (the allow list).
    // Every linted file counts: source, stories, tests and `.storybook/`.
    files: ["**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts}"],
    ignores: ["src/lib/icons.redesign.ts"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-icon-library-import": [
        "error",
        {
          patterns: [
            {
              group: [
                "@phosphor-icons/*",
                "lucide-react",
                "react-icons",
                "react-icons/*",
                "@heroicons/*",
                "@tabler/icons-react",
                "@radix-ui/react-icons",
              ],
              message:
                "Icons come from the single icon source: import from `@/lib/icons.redesign`, the only file that imports an icon library (apps/web/DESIGN.md → Iconography). Rule: #3970.",
            },
          ],
        },
      ],
    },
  },
  {
    // R97: the table skin has two call sites (the allow list).
    files: SRC_FILES,
    ignores: [
      ...TEST_FILES,
      "**/src/components/team/StandingsTable/StandingsTable.tsx",
      "**/src/components/article/blocks/HtmlTableBlock/HtmlTableBlock.tsx",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/no-table-element": ["error", ...prose.NO_TABLE_ELEMENT] },
  },
  {
    // R99: a jersey seed is built by `playerFigureSeed`.
    // The allow list is the vocabulary story: it shows seeds that are not a player's.
    files: SRC_FILES,
    ignores: [
      ...TEST_FILES,
      "**/src/components/design-system/JerseyIllustration/JerseyIllustration.vocabulary.stories.tsx",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-free-jersey-seed": ["error", ...prose.NO_FREE_JERSEY_SEED],
    },
  },
  {
    // R105: a raw `Psd*` shape never appears in the web app, tests and stories included.
    files: ["**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts}"],
    plugins: { kcvv: kcvvPlugin },
    rules: { "kcvv/no-raw-psd-shape": ["error", ...prose.NO_RAW_PSD_SHAPE] },
  },
  {
    // R130: the search decoders are a lazy chunk: a static import is a break, a type import is not.
    files: SRC_FILES,
    ignores: TEST_FILES,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-static-search-decoders": [
        "error",
        {
          patterns: [
            {
              group: ["**/search-decoders"],
              allowTypeImports: true,
              message: prose.SEARCH_DECODERS_MESSAGE,
            },
          ],
        },
      ],
    },
  },
  {
    // R221: the /jeugd page carries no sponsor placement.
    files: ["**/src/app/(landing)/jeugd/**/*.{ts,tsx}"],
    ignores: TEST_FILES,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-jeugd-sponsor-import": [
        "error",
        ...prose.NO_JEUGD_SPONSOR_IMPORT,
      ],
    },
  },
  // #3943 (service shape) and R26, R136: every Effect service is a `Context.Service` class with static layers.
  effectRulesConfig({ kcvv: kcvvPlugin, workspace: "web", files: SRC_FILES }),
  {
    files: SRC_FILES,
    ignores: EFFECT_NOT_SOURCE,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-bare-catch-to-empty": [
        "error",
        ...effectSelectors.NO_BARE_CATCH_TO_EMPTY,
      ],
      "kcvv/unstable-rethrow-first": [
        "error",
        ...effectSelectors.UNSTABLE_RETHROW_FIRST,
      ],
      "kcvv/or-die-needs-reason": "error",
    },
  },
  {
    // R09: a Server Component page, layout or helper under `src/app`, an async Server Component under
    // `src/components`, and the server helpers of `src/lib/server`. A route handler (`route.ts`) answers its
    // own 500 and is not a Server Component.
    files: [
      "**/src/app/**/*.{ts,tsx}",
      "**/src/components/**/*.tsx",
      "**/src/lib/server/**/*.{ts,tsx}",
    ],
    ignores: [
      ...EFFECT_NOT_SOURCE,
      "**/src/app/**/route.ts",
      // The allow list of the rule: the named exception of apps/web/CLAUDE.md. These four wrap `runPromise` because
      // `AppLayer` construction can fail outside the effect, where no in-effect guard sees it. A new entry is red
      // in the ratchet (`scripts/eslint-allow-lists.json`, #4053), never a suppression.
      "**/src/app/layout.tsx",
      "**/src/app/(landing)/jeugd/(index)/page.tsx",
      "**/src/app/(main)/club/word-lid/page.tsx",
      "**/src/app/(main)/ploegen/(index)/page.tsx",
    ],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-try-around-run-promise": [
        "error",
        ...effectSelectors.NO_TRY_AROUND_RUN_PROMISE,
      ],
    },
  },
  {
    // R131: the client env module is a plain module of literal reads.
    files: ["**/src/lib/env/client.ts"],
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/no-effect-in-client-env": [
        "error",
        ...effectSelectors.NO_EFFECT_IN_CLIENT_ENV,
      ],
    },
  },
  {
    // R74: a `"use server"` export decodes its arguments on its first line.
    files: SRC_FILES,
    ignores: TEST_FILES,
    plugins: { kcvv: kcvvPlugin },
    rules: {
      "kcvv/use-server-decodes-first": "error",
    },
  },
];

export default eslintConfig;
