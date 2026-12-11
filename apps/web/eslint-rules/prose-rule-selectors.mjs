// The selectors and messages of the zero-break prose rules (#3970), one `kcvv/*` rule id each.
// `eslint.config.mjs` registers the ids and decides which files each one covers; this file holds
// what each one looks for. Every selector is proven on a bad sample in `test/lint/`.
//
// The newline trap of `eslint.config.mjs` applies: esquery does not parse a selector holding a
// newline and fails silently, so every pattern below is a one-line string. `\\x2F` is `/` (esquery
// ends a regex at the first slash, escaped or not).

/** A class string, in a plain string literal or a template literal. */
const classString = (pattern) =>
  `:matches(Literal[value=/${pattern}/], TemplateElement[value.raw=/${pattern}/])`;

/** Any text a visitor can read: a string, a template or JSX text. */
const visibleText = (pattern, flags = "") =>
  `:matches(Literal[value=/${pattern}/${flags}], TemplateElement[value.raw=/${pattern}/${flags}], JSXText[value=/${pattern}/${flags}])`;

/**
 * A class string that holds `need` and no `want`. A template literal is one class string: a `want` in
 * another static part of the same template (`hyphens-auto ${x} break-words`) counts. A pair split over
 * two strings of one `cn()` is two class strings, and fails.
 */
const classStringMissing = (need, want) => {
  const lacks = `^(?=[\\s\\S]*${need})(?![\\s\\S]*${want})`;
  return `:matches(Literal[value=/${lacks}/], TemplateElement[value.raw=/${lacks}/]:not(TemplateLiteral:has(> TemplateElement[value.raw=/${want}/]) > TemplateElement))`;
};

/** One class string that holds every token (each a whole class: no `-` or word char around it). */
const allTokens = (...tokens) =>
  `^${tokens.map((token) => `(?=[\\s\\S]*(?<![\\w-])${token}(?![\\w-]))`).join("")}`;

const rule = (selector, message) => ({ selector, message });

// R83 (DESIGN.md → Shape): a rectangle has radius 0. `rounded-none` and `rounded-full` stay legal
// (a circle is `rounded-full`), also behind a side (`rounded-t-none`).
const ROUNDED_PATTERN =
  "(?<![\\w-])rounded(?!-(?:(?:t|r|b|l|s|e|tl|tr|bl|br|ss|se|es|ee)-)?(?:none|full)(?![\\w-]))(?:-|(?![\\w-]))";

export const NO_ROUNDED = [
  rule(
    classString(ROUNDED_PATTERN),
    "A rectangle has radius 0 — no `rounded-*` other than `rounded-none` or `rounded-full` (apps/web/DESIGN.md → Shape). A circle is `rounded-full`. Rule: #3970.",
  ),
  rule(
    'Property[key.name="borderRadius"]:not([value.value=0]):not([value.value="0"]):not([value.value="50%"])',
    "A rectangle has radius 0 — an inline `borderRadius` is `0` or `50%` (a circle), nothing else (apps/web/DESIGN.md → Shape). Rule: #3970.",
  ),
];

// R91 (DESIGN.md → Colors): `jersey` is the bright green. A surface, a rule or a ring, never text.
export const NO_TEXT_JERSEY = [
  rule(
    classString("(?<![\\w-])text-jersey(?![\\w-])"),
    "`jersey` (the bright green) is never a text colour — text is `text-jersey-deep` (apps/web/DESIGN.md → Colors). Rule: #3970.",
  ),
];

// R92 (DESIGN.md → Anchors): the offset below the sticky header is `scroll-padding-top` on the root.
export const NO_SCROLL_MARGIN_TARGET = [
  rule(
    classString("(?<![\\w-])scroll-mt-"),
    "An anchor target never carries a hand-written `scroll-mt-*` — the offset is `scroll-padding-top` on the root, set once in globals.css (apps/web/DESIGN.md → Anchors). Rule: #3970.",
  ),
];

// R93 (DESIGN.md → Motion): one curve, three loops. `animate-none` and `animate-pulse` are the loops
// a class may name; every other `animate-*` is a loop the system has not drawn.
export const NO_OFF_CURVE_MOTION = [
  rule(
    classString("(?<![\\w-])ease-(?:in-out|in|linear)(?![\\w-])"),
    "One curve — no `ease-in`, `ease-in-out` or `ease-linear`; the curve is the `@theme` default (apps/web/DESIGN.md → Motion). Rule: #3970.",
  ),
  rule(
    classString(
      "(?<![\\w-])animate-(?!pulse(?![\\w-])|none(?![\\w-]))[a-z\\[]",
    ),
    "Three loops — no `animate-*` other than `animate-pulse` and `animate-none` (apps/web/DESIGN.md → Motion). Rule: #3970.",
  ),
];

// R94 (DESIGN.md → Motion): interactive paper presses down.
export const NO_HOVER_LIFT = [
  rule(
    classString("hover:-translate-y-"),
    "Interactive paper presses down, it never lifts — no `hover:-translate-y-*` (apps/web/DESIGN.md → Motion). Rule: #3970.",
  ),
];

// R95 (DESIGN.md → Photographs): greyscale belongs to sponsor logos. The one other use is the past
// `EventDetailBlock` card, locked in docs/design/mockups/go-live-art3-event-hero-strip/locked.md.
export const NO_GRAYSCALE = [
  rule(
    classString("(?<!\\w)grayscale(?!\\w)"),
    "Greyscale belongs to sponsor logos alone (`components/sponsors/`) and the past event card (`EventDetailBlock`, locked in docs/design/mockups/go-live-art3-event-hero-strip/locked.md) — every other photo stays in colour (apps/web/DESIGN.md → Photographs). Rule: #3970.",
  ),
];

// R98 (DESIGN.md → Typography): Freight Big Pro has no 900 italic. Two cases: one class string that
// holds `font-display-big`, `font-black` and `italic`; and an italic that names no family of its own
// inside an element whose class holds `font-display-big`, which inherits that family (#4079).
const ITALIC_WITHOUT_FAMILY = classStringMissing(
  "(?<![\\w-])italic(?![\\w-])",
  "(?<![\\w-])font-(?:display|body|mono)(?![\\w-])",
);
const CLASS_NAME_OF = (inner) =>
  `JSXAttribute[name.name="className"] ${inner}`;

export const NO_BLACK_ITALIC_ACCENT = [
  rule(
    classString(allTokens("font-display-big", "font-black", "italic")),
    "A Freight Big Pro accent is never black italic — the family has no 900 italic, so the page would ask for a weight the kit does not serve (apps/web/DESIGN.md → Typography). Rule: #3970.",
  ),
  rule(
    `JSXElement:has(> JSXOpeningElement:has(${CLASS_NAME_OF(classString("(?<![\\w-])font-display-big(?![\\w-])"))})) JSXElement > JSXOpeningElement > ${CLASS_NAME_OF(ITALIC_WITHOUT_FAMILY)}`,
    "An italic inside a `font-display-big` heading inherits Freight Big Pro and the heading's weight, and Freight Big Pro has italic at 400 and 700 only — name the family on the italic itself: `font-display` (apps/web/DESIGN.md → Typography, The Missing Italic Rule). Rule: #4079.",
  ),
];

// R100 (CardInteractions.mdx): a hover reveal is the `reveal-on-hover` utility.
export const NO_BARE_HOVER_REVEAL = [
  rule(
    classString(
      "^(?=[\\s\\S]*(?<![\\w-])opacity-0(?![\\w-]))(?=[\\s\\S]*group-hover(?:\\x2F[\\w-]+)?:opacity-100)",
    ),
    "A hover reveal rests on the `reveal-on-hover` utility (it also reveals on focus and on touch), never a bare `opacity-0` with `group-hover:opacity-100` (apps/web/src/stories/foundation/CardInteractions.mdx). Rule: #3970.",
  ),
];

// R101 (Colors.mdx): the soft tints are the Alert's.
export const NO_SOFT_TINT = [
  rule(
    classString("(?<=[a-z0-9\\]])-(?:alert|warning|success)-soft(?![\\w-])"),
    "`alert-soft`, `warning-soft` and `success-soft` are the Alert variants' tints — use `<Alert>` or `<AlertBadge>` (apps/web/src/stories/foundation/Colors.mdx). Rule: #3970.",
  ),
];

// R111 (domain-reference.md → held-open frame): one constant, imported.
export const NO_HAND_COPIED_HELD_OPEN_FRAME = [
  rule(
    classString(allTokens("border-dashed", "border-2", "border-cream\\x2F40")),
    "The dark held-open frame is the `HELD_OPEN_FRAME` constant (components/home/FirstTeamsBlock/FirstTeamsBlock.tsx): import it, never hand-copy its classes (docs/domain-reference.md). Rule: #3970.",
  ),
];

// R125 (apps/web/CLAUDE.md): the 1440 chrome width is the site chrome's.
export const NO_CHROME_WIDTH = [
  rule(
    classString("max-w-\\[1440px\\]"),
    "`max-w-[1440px]` is chrome-only: `SiteHeader` and `SiteFooter` (apps/web/CLAUDE.md). Page content sits in the page measure. Rule: #3970.",
  ),
];

// R210 (DESIGN.md → Surfaces): no gradient fill; the three allow-listed files fade or overlay.
export const NO_GRADIENT_FILL = [
  rule(
    classString("(?<![\\w-])bg-(?:gradient|linear|radial|conic)-"),
    "No gradient as a surface fill — the two uses are the edge fade of `<ScrollHint>` and the photo overlay of `<IdentityBand>` (apps/web/DESIGN.md → Surfaces). Rule: #3970.",
  ),
];

// R86 (DESIGN.md → The No-Grey-UI Rule): white is a sheet of paper, black is never a surface. A surface
// is cream, a step of cream, or ink. Two rules, so that the allow list switches off the white check only:
// `bg-white` stays in the files of the allow list (the cards that are paper on purpose), and `bg-black`
// (also `bg-black/20`) is `bg-ink` in every file.
export const NO_WHITE_SURFACE = [
  rule(
    classString("(?<![\\w-])bg-white(?![\\w-])"),
    "A surface is cream, a step of cream, or ink: `bg-white` is a sheet of paper and only the allow list in eslint.config.mjs sets it (apps/web/DESIGN.md → The No-Grey-UI Rule). Rule: #4003.",
  ),
];
export const NO_BLACK_SURFACE = [
  rule(
    classString("(?<![\\w-])bg-black(?![\\w-])"),
    "`bg-black` is never a surface, in any file: use `bg-ink`, or `bg-ink/NN` for a shade over a dark field (apps/web/DESIGN.md → The No-Grey-UI Rule). Rule: #4003.",
  ),
];

// R87 (DESIGN.md → The Token-Only Colour Rule): every colour is a token. A hex (`#fff`, `#007c46`,
// `#00000080`) or a colour function (`rgb(`, `rgba(`, `hsl(`, `hsla(`, `hwb(`, `lab(`, `lch(`, `oklab(`,
// `oklch(`, `color(`) in a string or a template is a colour the design system does not have. Read: every
// string, template and class value, a `bg-[#fff]` included. An inline `style` value is a string, so it is
// read too. Not read: a comment, a regex literal, a URL fragment that is no hex (`#main`), and `color-mix(`
// (a mix of tokens). Limits: a 4-digit hex is not read (a comment in a GROQ template writes an issue as
// `#2517`), and a 3- or 6-digit `#` word that happens to be hex (`#add`, `#bed`) counts as a colour.
const COLOUR_LITERAL =
  "(?<![\\w&\\x2F])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![\\w-])|(?<![\\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\\(";
export const NO_COLOUR_LITERAL = [
  rule(
    classString(COLOUR_LITERAL),
    "Every colour is a token: no hex or `rgb()` literal in component code — use `var(--color-*)` or a utility (`bg-cream`, `text-ink`), or a `color-mix()` of tokens. The allow list is the seven `FILE_TYPES` values of `<DownloadButton>`, `BRAND` in `lib/constants.ts` (the manifest and `themeColor` need a literal), the print CSS of `ScheurkalenderPage` (white paper on purpose, #3959), the satori renderers (`components/share/`, `lib/og/`) and the one mock that only stories import (`design-system/storybook-mocks.tsx`, a gradient standing in for a photo) (apps/web/DESIGN.md → The Token-Only Colour Rule). Rule: #4003.",
  ),
];

// R88 (DESIGN.md → The Two-Tier Text Rule): text has two tiers. `text-ink` is the voice, `text-ink-muted`
// the quiet voice; an alpha of ink (`text-ink/60`, `placeholder:text-ink/40`, `hover:text-ink-muted/40`)
// is a third tier. Controls take their tone from their own primitives, so `components/design-system/`
// is the allow list.
export const NO_ALPHA_INK_TEXT = [
  rule(
    classString("(?<![\\w-])text-ink(?:-muted)?\\x2F"),
    "Text has two tiers: `text-ink` and `text-ink-muted`, never an alpha of ink (`text-ink/60`). Only the controls of `components/design-system/` take their tone from their own primitive (apps/web/DESIGN.md → The Two-Tier Text Rule). Rule: #4003.",
  ),
];

// R90 (DESIGN.md → The Hyphenation Rule): a slot with `hyphens-auto` carries `break-words` (or
// `wrap-break-word`) alongside it, behind the same variants or not. One class string is read: the pair is
// written in the same string (a template literal counts as one string, across its `${}` holes). A string
// with `hyphens-auto` and no break word is the break, so a pair split over two strings of one `cn()` fails too.
export const HYPHENS_WITH_BREAK_WORDS = [
  rule(
    classStringMissing(
      "(?<![\\w-])hyphens-auto(?![\\w-])",
      "(?<![\\w-])(?:break-words|wrap-break-word)(?![\\w-])",
    ),
    "A slot with `hyphens-auto` carries `break-words` in the same class string: it hyphenates where it can and breaks anywhere else (a URL, an e-mail) (apps/web/DESIGN.md → The Hyphenation Rule). Rule: #4003.",
  ),
];

// R102 (Patterns.mdx): a flat pattern fill reads `var(--pattern-*)`. A repeating gradient written in a
// component is a pattern the system has no token for, and `--pattern-paper-grain` is wired into
// `.taped-figure::after` in globals.css, never read by a component. The satori renderers (`components/share/`,
// `lib/og/`) cannot read a CSS variable and are the allow list.
export const NO_INLINE_PATTERN = [
  rule(
    `:matches(Literal[value=/repeating-(?:linear|radial|conic)-gradient\\(/], TemplateElement[value.raw=/repeating-(?:linear|radial|conic)-gradient\\(/])`,
    "A flat pattern fill is a `--pattern-*` token of globals.css (`background: var(--pattern-jersey-stripes)`), never a repeating gradient written in a component: a new pattern is a new token there and in Foundation/Patterns (apps/web/src/stories/foundation/Patterns.mdx). Rule: #4003.",
  ),
  rule(
    `:matches(Literal[value=/pattern-paper-grain/], TemplateElement[value.raw=/pattern-paper-grain/])`,
    "`--pattern-paper-grain` is read by the `.taped-figure::after` rule of globals.css only; a component never reads it (apps/web/src/stories/foundation/Patterns.mdx). Rule: #4003.",
  ),
];

// R103 (Typography.mdx): Freight Big Pro is the poster cut and is always set 900. One class string that
// names `font-display-big` and no `font-black` is the break; the weight goes in the same string (a template
// literal counts as one string, across its `${}` holes). Both are read unprefixed: `font-display-big` needs
// a `font-black` of its own, so `font-display-big md:font-black` fails. Limits: a weight in another string
// of one `cn()` is not seen, and a `font-display-big` that only a variant sets (`md:font-display-big`) is not read.
export const DISPLAY_BIG_WITH_FONT_BLACK = [
  rule(
    classStringMissing(
      "(?<![^\\s])font-display-big(?![\\w-])",
      "(?<![^\\s])font-black(?![\\w-])",
    ),
    "`font-display-big` is always set with `font-black`: that is a house rule (Freight Big Pro ships italic at 400 and 700, but the poster cut is 900), and an italic accent uses `font-display`. Write the weight in the same class string (apps/web/src/stories/foundation/Typography.mdx). Rule: #4003.",
  ),
];

// R110 (GLOSSARY.md, domain-reference.md): the youth divisions are Onderbouw, Middenbouw and Bovenbouw.
// "Scholieren" and "duiveltjes" are the old words; they never reach a visitor or a story title.
export const NO_RETIRED_YOUTH_NAME = [
  rule(
    visibleText("scholieren|duiveltje", "i"),
    'The youth divisions are Onderbouw, Middenbouw and Bovenbouw — never "scholieren" or "duiveltjes" (GLOSSARY.md, docs/domain-reference.md). Rule: #4003.',
  ),
];

// R85 (DESIGN.md → Elevation & Depth): a shadow is a named token. A class string is read for three
// literal forms, whatever the variant or the utility (`inset-shadow-[`, `drop-shadow-[`, `[&>td]:shadow-[`):
// `shadow-[...]` unless the whole bracket is one `var(--shadow-<name>)` (a list that starts with one and
// goes on with a literal fails), `shadow-(...)` unless it is `shadow-(--shadow-<name>)`, and an arbitrary
// `[box-shadow:...]` property. An inline `style={{ boxShadow }}` value is no class string and is not read.
export const NO_ARBITRARY_SHADOW = [
  rule(
    classString(
      "shadow-\\[(?!var\\(--shadow-[a-z0-9-]+\\)\\])|shadow-\\((?!--shadow-[a-z0-9-]+\\))|\\[(?:-webkit-)?box-shadow:",
    ),
    "A shadow is a named token — `shadow-paper-*` from globals.css, never a literal `shadow-[...]`, `shadow-(...)` or `[box-shadow:...]`. A new offset or colour is a new `--shadow-paper-*` token in globals.css and in apps/web/DESIGN.md → Shadow Vocabulary; a ring or an inset rule is `ring-*` / `inset-ring-*` / `border-*`. Rule: #4002.",
  ),
];

// R84 (DESIGN.md → The No Blur Rule): nothing blurs. A class token is read when it stands whole in a
// string: after the start, a space, a variant `:` or an important `!`, and before a space or the end.
// The blurring utilities are `blur`, `backdrop-blur`, `drop-shadow`, `inset-shadow` and `text-shadow`
// (each bare or with `-<anything>`), and an arbitrary `[filter:blur(...)]` property. Not read: a path or
// a URL that holds the word (`/images/blur-bg.jpg`, the `/` is no boundary), an inline `style` value
// (`filter: "blur(4px)"`, `"drop-shadow(...)"`: the word is followed by `(`), and a string by where it
// sits in the tree: anything inside a JSX attribute whose name has no `class` in it (`placeholder="blur"`,
// `placeholder={ok ? "blur" : "empty"}`, `data-testid="blur-toggle"`; `className`, `trackClassName` are read), an argument of a `new` expression (`new Event("blur")`) and of a method
// call (`el.addEventListener("blur", fn)`). A class helper is a plain function call (`cn(...)`,
// `cva(...)`), so its strings are read.
const BLUR_TOKEN =
  "(?<=^|[\\s:!])(?:(?:backdrop-)?blur|drop-shadow|inset-shadow|text-shadow)(?:-[^\\s]*)?!?(?=\\s|$)|\\[[^\\]]*filter:[^\\]]*blur\\(";
const NOT_A_CLASS_POSITION =
  ':not(:matches(JSXAttribute:not([name.name=/[Cc]lass/]) Literal, NewExpression > Literal, CallExpression[callee.type="MemberExpression"] > Literal))';
export const NO_BLUR = [
  rule(
    `:matches(Literal[value=/${BLUR_TOKEN}/]${NOT_A_CLASS_POSITION}, TemplateElement[value.raw=/${BLUR_TOKEN}/])`,
    "Nothing blurs — no `blur`, `backdrop-blur`, `drop-shadow`, `inset-shadow` or `text-shadow` utility and no `[filter:blur(…)]` (apps/web/DESIGN.md → The No Blur Rule). Depth is a hard `shadow-paper-*` offset. Rule: #4002.",
  ),
];

// R132 (apps/web/CLAUDE.md → JSON-LD).
export const NO_JSON_LD_LITERAL = [
  rule(
    `:matches(Literal[value=/application\\x2Fld\\+json/], TemplateElement[value.raw=/application\\x2Fld\\+json/])`,
    "JSON-LD renders only through `<JsonLd>` (components/seo/JsonLd.tsx) — no `application/ld+json` literal elsewhere (apps/web/CLAUDE.md). Rule: #3970.",
  ),
];

// R218 (PRODUCT.md → Brand Commitments): the stamnummer is `55`.
export const NO_SUFFIXED_STAMNUMMER = [
  rule(
    visibleText("(?<![\\w.-])55[-.]24(?!\\d)"),
    "The stamnummer is `55`, never `55-24` or another suffixed form (apps/web/PRODUCT.md → Brand Commitments). Rule: #3970.",
  ),
];

// R219 (PRODUCT.md → Brand Commitments): the club motto is not that phrase.
export const NO_RETIRED_MOTTO = [
  rule(
    visibleText("meer dan een (?:voetbal)?club", "i"),
    'The club motto is never "meer dan een club" or a variant of it (apps/web/PRODUCT.md → Brand Commitments). Rule: #3970.',
  ),
];

// R220 (qasectiondivider-locked.md, 8s5-slim-antwoord-card-locked.md): the four-pointed star.
export const NO_STRAY_SPARKLE = [
  rule(
    visibleText("✦"),
    "The four-pointed `✦` belongs to `<QASectionDivider>` and the `✦ SLIM` postmark of the search answer card; `★` closes an article (docs/design/mockups/phase-3-a-tier-c-figures/qasectiondivider-locked.md). Rule: #3970.",
  ),
];

// R13: one function decides a match `kind`.
const MATCH_ROW_KIND_MESSAGE =
  "`matchRowKind()` decides a match `kind` once: code that holds a raw match calls it, code that holds a view-model reads `.kind` (docs/domain-reference.md). A new caller is a deliberate edit of the allow list in eslint.config.mjs. Rule: #3970.";
export const NO_MATCH_ROW_KIND_IMPORT = [
  rule(
    ':matches(ImportSpecifier[imported.name="matchRowKind"], ExportSpecifier[local.name="matchRowKind"])',
    MATCH_ROW_KIND_MESSAGE,
  ),
  // A namespace import, or a value `export * from`, reaches `matchRowKind` without naming it.
  rule(
    "ImportDeclaration[source.value=/(?:^|\\x2F)match-display$/] > ImportNamespaceSpecifier",
    MATCH_ROW_KIND_MESSAGE,
  ),
  rule(
    'ExportAllDeclaration[source.value=/(?:^|\\x2F)match-display$/][exportKind!="type"]',
    MATCH_ROW_KIND_MESSAGE,
  ),
];

// R12: a PSD id from a URL is read by `parsePsdId` (lib/utils/psd-id.ts), which is strict.
export const NO_PARSE_INT = [
  rule(
    ':matches(CallExpression[callee.name="parseInt"], CallExpression[callee.object.name="Number"][callee.property.name="parseInt"])',
    '`parseInt("123abc")` is `123`: a loose parse of a PSD id turns every junk suffix into a fresh cache entry. Read a PSD id with `parsePsdId` (lib/utils/psd-id.ts) (apps/web/CLAUDE.md). Rule: #3970.',
  ),
];

// R128 (#4006, ruled in #3959): a function expression exists only where the function reads `this` or
// `arguments`. A method, a getter, a setter and a generator are not "function expressions" for this rule.
// A property or a key named `arguments` (`call.arguments`, `{ arguments: 1 }`) is not the object. A parameter
// named `arguments` cannot exist: a module is strict code, where it is a syntax error.
// shortcut: a `this` or `arguments` inside a nested `function` also passes the outer one, when an
// outer-scope-exact check would fail it; upgrade when one slips through in review.
export const NO_FUNCTION_EXPRESSION = [
  rule(
    'FunctionExpression[generator=false]:not(MethodDefinition > FunctionExpression, Property[method=true] > FunctionExpression, Property[kind="get"] > FunctionExpression, Property[kind="set"] > FunctionExpression, :has(ThisExpression), :has(Identifier[name="arguments"]:not(MemberExpression[computed=false] > Identifier.property, Property[computed=false] > Identifier.key)))',
    "A function expression exists only where the function reads `this` or `arguments`: write an arrow (`cache(async () => …)`, `const Name = ({ ref }) => …` for a ref, a PascalCase `const` for a hook). Rule: #4006, ledger row R128.",
  ),
];

// R14: an E2E spec that skips on data hides a regression behind a green run. A skip on the
// viewport or the browser is not data: `viewport.width < 1024`, `viewport!.width < 1024`,
// `isMobile`, `!isMobile`, `browserName === "webkit"`.
const NOT_A_DATA_SKIP = [
  '[arguments.0.left.object.name="viewport"]',
  '[arguments.0.left.object.expression.name="viewport"]',
  '[arguments.0.name="isMobile"]',
  '[arguments.0.argument.name="isMobile"]',
  '[arguments.0.left.name="isMobile"]',
  '[arguments.0.name="browserName"]',
  '[arguments.0.left.name="browserName"]',
].join(", ");
export const NO_E2E_DATA_SKIP = [
  rule(
    `CallExpression[callee.property.name=/^(?:skip|fixme)$/]:not(:matches(${NOT_A_DATA_SKIP}))`,
    "A missing subject is a red, never a skip: an E2E spec never skips on data, so a broken fixture is seen. A skip that depends on the viewport or the browser (`viewport`, `isMobile`, `browserName`) is fine (docs/agents/testing-ops.md). Rule: #3970.",
  ),
];

// R15: E2E asserts no geometry (#4008). A size, a position or a scroll offset is read in a real browser
// against live data, so it is red on a data change; a story's `play` reads it against a fixture that
// guarantees the condition (apps/web/CLAUDE.md, docs/agents/testing-ops.md). The names are the DOM reads
// of a box (`boundingBox`, `getBoundingClientRect`, `offset*`, `client*`, `scroll*`, `inner*`,
// `elementFromPoint`) and a `toHaveCSS` on a size or a position property. The computed style of a
// property that is no size or position (`filter`, `overflow-x`, `position`) is not geometry.
const GEOMETRY_READS =
  "boundingBox|getBoundingClientRect|getClientRects|elementFromPoint|offset(?:Top|Left|Width|Height|Parent)|client(?:Top|Left|Width|Height)|scroll(?:Top|Left|Width|Height|X|Y)|page[XY]Offset|inner(?:Width|Height)";
// A bare global (`scrollY`, `innerWidth`) or a destructured one (`const { innerWidth } = window`) is read
// without a member, so the first selector below cannot see it. A key of an object literal is no read.
const GEOMETRY_GLOBALS = "scroll(?:X|Y)|inner(?:Width|Height)|page[XY]Offset";
const GEOMETRY_CSS =
  "(?:min-|max-)?(?:width|height|block-size|inline-size)|top|left|right|bottom|inset(?:-[a-z]+)*|(?:scroll-)?(?:margin|padding)(?:-[a-z]+)*|translate|transform|(?:row-|column-)?gap";
// The same properties as `getComputedStyle(node).<name>` reads them: camelCase.
const GEOMETRY_STYLE_MEMBERS =
  "(?:min|max)?(?:Width|Height|BlockSize|InlineSize)|width|height|blockSize|inlineSize|top|left|right|bottom|inset[A-Za-z]*|(?:scroll)?(?:margin|padding|Margin|Padding)[A-Za-z]*|translate|transform|(?:row|column)?(?:Gap|gap)";
// A `getComputedStyle(...)` or `window.getComputedStyle(...)` call, whatever it is called on.
const COMPUTED_STYLE_CALL =
  ':matches([callee.name="getComputedStyle"], [callee.property.name="getComputedStyle"])';
export const NO_E2E_GEOMETRY = [
  rule(
    `MemberExpression[property.name=/^(?:${GEOMETRY_READS})$/]`,
    "E2E asserts no geometry: a size, a position or a scroll offset belongs to a Storybook `play` against a fixture that guarantees the condition, never to a spec against live data (apps/web/CLAUDE.md, docs/agents/testing-ops.md). Rule: #4008.",
  ),
  rule(
    `Identifier[name=/^(?:${GEOMETRY_GLOBALS})$/]:not(MemberExpression > Identifier.property):not(ObjectExpression > Property > Identifier.key)`,
    "E2E asserts no geometry: a scroll offset or a viewport size belongs to a Storybook `play` against a fixture that guarantees the condition, never to a spec against live data (apps/web/CLAUDE.md, docs/agents/testing-ops.md). Rule: #4008.",
  ),
  rule(
    `MemberExpression:has(> CallExpression.object${COMPUTED_STYLE_CALL}):matches([property.name=/^(?:${GEOMETRY_STYLE_MEMBERS})$/], [property.value=/^(?:${GEOMETRY_STYLE_MEMBERS})$/])`,
    "E2E asserts no geometry: a size or a position read off `getComputedStyle(...)` belongs to a Storybook `play` against a fixture (apps/web/CLAUDE.md, docs/agents/testing-ops.md). Rule: #4008.",
  ),
  rule(
    `CallExpression[callee.property.name="getPropertyValue"]:matches([callee.object.callee.name="getComputedStyle"], [callee.object.callee.property.name="getComputedStyle"]):matches([arguments.0.value=/^(?:${GEOMETRY_CSS})$/], [arguments.0.quasis.0.value.raw=/^(?:${GEOMETRY_CSS})$/])`,
    "E2E asserts no geometry: a size or a position read off `getComputedStyle(...)` belongs to a Storybook `play` against a fixture (apps/web/CLAUDE.md, docs/agents/testing-ops.md). Rule: #4008.",
  ),
  rule(
    `CallExpression[callee.property.name="toHaveCSS"]:matches([arguments.0.value=/^(?:${GEOMETRY_CSS})$/], [arguments.0.quasis.0.value.raw=/^(?:${GEOMETRY_CSS})$/])`,
    "E2E asserts no geometry: `toHaveCSS` on a size or a position property belongs to a Storybook `play` against a fixture (apps/web/CLAUDE.md, docs/agents/testing-ops.md). Rule: #4008.",
  ),
];

// R97: the table skin has two call sites.
export const NO_TABLE_ELEMENT = [
  rule(
    'JSXOpeningElement[name.name="table"]',
    "The table skin has exactly two call sites: `<StandingsTable>` and `<HtmlTableBlock>` (apps/web/DESIGN.md → Tables). Render a table through one of them. Rule: #3970.",
  ),
];

// R99: a player's jersey seed comes from `playerFigureSeed`.
export const NO_FREE_JERSEY_SEED = [
  rule(
    'JSXOpeningElement[name.name="JerseyIllustration"] > JSXAttribute[name.name="seed"] > :matches(Literal, JSXExpressionContainer[expression.type!="CallExpression"], JSXExpressionContainer[expression.callee.name!="playerFigureSeed"])',
    "A player's `<JerseyIllustration seed>` is built by `playerFigureSeed(...)`, never a free string (apps/web/DESIGN.md → Player figures). Rule: #3970.",
  ),
];

// R105: a raw `Psd*` shape stays behind the BFF. `PsdApi` (the contract's HttpApi class) and `PsdId` are not shapes.
export const NO_RAW_PSD_SHAPE = [
  rule(
    "Identifier[name=/^Psd(?!(?:Api|Id)$)/]",
    "A raw `Psd*` shape is a BFF implementation detail: it never appears outside `apps/api` — use the contract's own type (docs/domain-reference.md). Rule: #3970.",
  ),
];

// R130: the search decoders are a lazy chunk.
export const SEARCH_DECODERS_MESSAGE =
  "The search decoders are loaded with `import()`, never statically — they are a lazy chunk (apps/web/CLAUDE.md). Rule: #3970.";

// R74 is a hand-written rule: eslint-rules/use-server-decodes-first.mjs.

// R217: a link that opens a new tab carries `rel="noopener noreferrer"`, whatever its href. An
// element with a spread (`{...linkProps}`) is not seen: its props are not literal.
export const LINK_NEW_TAB_REL = [
  rule(
    'JSXOpeningElement:has(> JSXAttribute[name.name="target"][value.value="_blank"]):not(:has(> JSXSpreadAttribute)):not(:has(> JSXAttribute[name.name="rel"][value.value=/(?:^|\\s)noopener(?:\\s|$)/][value.value=/(?:^|\\s)noreferrer(?:\\s|$)/]))',
    'A link that opens a new tab carries `rel="noopener noreferrer"` — both words, on every href (docs/design/mockups/phase-7-ultras/7u1-register-locked.md). Rule: #3970.',
  ),
];

// R04: the server env module is server-only; a client import fails the build.
export const SERVER_ONLY_ENV = [
  rule(
    'Program:not(:has(> ImportDeclaration[source.value="server-only"]))',
    '`lib/env/server.ts` carries `import "server-only"`: the BFF secret is never read in a `"use client"` file, and a client import of this module fails the build (apps/api/CLAUDE.md). Vitest and Storybook alias the package to an empty module. Rule: #3970.',
  ),
];

// R06: stories wire a handler with `fn()`.
export const NO_ARGTYPES_ACTION = [
  rule(
    ':matches(Property[key.name="argTypes"], Property[key.value="argTypes"]) Property[key.name="action"]',
    "A story handler is `fn()` in `args`, never `argTypes: { x: { action } }` (apps/web/CLAUDE.md). Rule: #3970.",
  ),
];

// R08: a story title starts with one of the five groups.
const STORY_META =
  ":matches(VariableDeclarator[id.name='meta'] > ObjectExpression, VariableDeclarator[id.name='meta'] > :matches(TSSatisfiesExpression, TSAsExpression) > ObjectExpression, ExportDefaultDeclaration > ObjectExpression, ExportDefaultDeclaration > :matches(TSSatisfiesExpression, TSAsExpression) > ObjectExpression)";
export const STORY_TITLE_GROUP = [
  rule(
    `${STORY_META} > Property[key.name='title'] > Literal:not([value=/^(?:Foundation|UI|Layout|Pages)\\x2F|^Features\\x2F[^\\x2F]+\\x2F/])`,
    "A story title starts with `Foundation/`, `UI/`, `Features/<Domain>/`, `Layout/` or `Pages/` (apps/web/CLAUDE.md → Storybook). Rule: #3970.",
  ),
];

// R133: the a11y parameters are set in .storybook/preview.ts only.
export const NO_STORY_A11Y_OVERRIDE = [
  rule(
    ':matches(Property[key.name="a11y"], Property[key.value="a11y"])',
    "No story overrides `parameters.a11y`; `color-contrast` is switched off in `.storybook/preview.ts` only (docs/agents/testing-ops.md). Rule: #3970.",
  ),
];

// R221: the /jeugd page carries no sponsor placement.
export const NO_JEUGD_SPONSOR_IMPORT = [
  rule(
    "ImportDeclaration[source.value=/sponsor/i]",
    "The /jeugd page carries no sponsor placement — nothing under `app/(landing)/jeugd` imports a sponsor component or sponsor data (docs/design/mockups/phase-7-jeugd/7j0-data-reality-locked.md). Rule: #3970.",
  ),
];

// R05: a story's type is `StoryObj<typeof meta>`. A `typeof <Component>` anywhere inside the argument
// (`StoryObj<typeof X & Extra>` too) is the break; a named args type (`StoryObj<AvatarStoryArgs>`) is
// not a `typeof` and stays free.
export const STORY_OBJ_TYPEOF_META = [
  rule(
    'TSTypeReference[typeName.name="StoryObj"] TSTypeQuery:not([exprName.name="meta"])',
    "A story's type is `StoryObj<typeof meta>`, not `StoryObj<typeof Component>` (apps/web/CLAUDE.md → Story authoring rules). Rule: #4007.",
  ),
];

// R07: no `as unknown as` in a story file (the cast is a lie the compiler cannot check). A custom
// Portable Text object goes through `customBlock` of `test/fixtures/portable-text.ts`.
export const NO_STORY_UNKNOWN_CAST = [
  rule(
    'TSAsExpression[expression.type="TSAsExpression"][expression.typeAnnotation.type="TSUnknownKeyword"]',
    "No `as unknown as` cast in a story — type the helper so it returns the real type, or hand a custom Portable Text object through `customBlock` (apps/web/CLAUDE.md → Story authoring rules). Rule: #4007.",
  ),
];

// R104: story and mock imagery is local. The remote placeholder services below are the break; a
// real club CDN (a PSD crest) is data, not a placeholder.
const PLACEHOLDER_IMAGE_URL =
  "^https?:\\x2F\\x2F(?:[^\\x2F]*\\.)?(?:placehold\\.co|placeholder\\.com|picsum\\.photos|unsplash\\.com|dummyimage\\.com|loremflickr\\.com|lorempixel\\.com|placekitten\\.com|placeimg\\.com|fakeimg\\.pl|placebear\\.com)(?:[\\x2F?#:]|$)";
export const NO_REMOTE_PLACEHOLDER_IMAGE = [
  rule(
    `:matches(Literal[value=/${PLACEHOLDER_IMAGE_URL}/], TemplateElement[value.raw=/${PLACEHOLDER_IMAGE_URL}/])`,
    "Story and mock imagery is local — `fixtureImage(shape, index)` or an `/images/*` file, never a remote placeholder service (apps/web/test/fixtures/images/README.md). Rule: #4007.",
  ),
];
