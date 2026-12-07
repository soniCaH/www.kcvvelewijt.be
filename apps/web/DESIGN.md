---
name: KCVV Elewijt
description: A retro-terrace fanzine for a Belgian amateur football club — cream paper, hard ink, tape and stamps.
colors:
  cream: "#f5f1e6"
  cream-soft: "#ede8da"
  cream-deep: "#e1d7bf"
  manila: "#f0e4c4"
  paper-edge: "#d9d2bd"
  ink: "#0a0a0a"
  ink-soft: "#1f1f1f"
  ink-muted: "#6b6b6b"
  cream-quiet: "color-mix(in oklab, #f5f1e6 70%, transparent)"
  jersey: "#4acf52"
  jersey-deep: "#007c46"
  jersey-bright: "#22c55e"
  jersey-deep-dark: "#133d28"
  warm: "#f0c264"
  tape-cream: "rgb(232 224 200 / 0.85)"
  alert: "#b84a3a"
  alert-soft: "#e8d5cf"
  warning: "#c68b2c"
  warning-soft: "#ecddb8"
  success-soft: "#d8e7d0"
  card-red: "#c93f1c"
typography:
  display:
    fontFamily: "freight-big-pro, Freight Display Fallback, georgia, Times New Roman, serif"
    fontSize: "clamp(3.5rem, 1.5rem + 8vw, 6rem)"
    fontWeight: 900
    lineHeight: 1
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "freight-display-pro, Freight Display Fallback, georgia, Times New Roman, serif"
    fontSize: "clamp(2.75rem, 1.5rem + 5vw, 4.5rem)"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.035em"
  title:
    fontFamily: "freight-display-pro, Freight Display Fallback, georgia, Times New Roman, serif"
    fontSize: "clamp(2rem, 1.25rem + 3vw, 3rem)"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.025em"
  subtitle:
    fontFamily: "freight-display-pro, Freight Display Fallback, georgia, Times New Roman, serif"
    fontSize: "clamp(1.5rem, 1.143rem + 1.43vw, 2rem)"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  subtitle-sm:
    fontFamily: "freight-display-pro, Freight Display Fallback, georgia, Times New Roman, serif"
    fontSize: "clamp(1.25rem, 1rem + 1vw, 1.5rem)"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.025em"
  body:
    fontFamily: "freight-sans-pro, Freight Sans Fallback, -apple-system, system-ui, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "normal"
  body-lg:
    fontFamily: "freight-sans-pro, Freight Sans Fallback, -apple-system, system-ui, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.55
  body-sm:
    fontFamily: "freight-sans-pro, Freight Sans Fallback, -apple-system, system-ui, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.55
  mono:
    fontFamily: "IBM Plex Mono, Consolas, Liberation Mono, Courier, monospace"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.4
  mono-sm:
    fontFamily: "IBM Plex Mono, Consolas, Liberation Mono, Courier, monospace"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
  label:
    fontFamily: "IBM Plex Mono, Consolas, Liberation Mono, Courier, monospace"
    fontSize: "0.6875rem"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "0.08em"
  label-sm:
    fontFamily: "IBM Plex Mono, Consolas, Liberation Mono, Courier, monospace"
    fontSize: "0.625rem"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "0.12em"
rounded:
  none: "0"
  full: "9999px"
spacing:
  card-sm: "0.75rem"
  card-md: "1.25rem"
  card-lg: "2rem"
  prose: "680px"
  wide: "1040px"
  index: "1280px"
components:
  button-primary:
    backgroundColor: "{colors.jersey-deep}"
    textColor: "{colors.cream}"
    rounded: "{rounded.none}"
    padding: "0.75rem 2rem"
  button-primary-hover:
    backgroundColor: "{colors.jersey-deep}"
    textColor: "{colors.cream}"
  button-inverted:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0.75rem 2rem"
  button-secondary:
    backgroundColor: "{colors.cream-soft}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0.75rem 2rem"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0.75rem 2rem"
  card-paper:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "{spacing.card-md}"
  card-ink:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.cream}"
    rounded: "{rounded.none}"
    padding: "{spacing.card-md}"
  input:
    backgroundColor: "#ffffff"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0 1rem"
    height: "2.5rem"
  input-focus:
    backgroundColor: "#ffffff"
    textColor: "{colors.ink}"
  pill-jersey-deep:
    backgroundColor: "{colors.jersey-deep}"
    textColor: "#ffffff"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0.25rem 0.5rem"
  stamp-badge:
    backgroundColor: "{colors.jersey-deep}"
    textColor: "{colors.cream}"
    rounded: "{rounded.none}"
    padding: "0.375rem 0.875rem"
  nav-link:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
---

# Design System: KCVV Elewijt

## Overview

**Creative North Star: "The Retro-Terrace Fanzine"**

This is a self-published supporter zine that happens to be a website. Everything is printed on cream paper stock, everything is drawn in hard black ink, and everything that matters is stuck down with tape or hit with a rubber stamp. Nothing glows, nothing blurs, nothing floats. The page has a physical thickness: cards cast a hard offset shadow with no blur, as if a rectangle of paper were laid on the page and lit from a single fixed point. Press one and it slides into its own shadow.

The register is confident and slightly rough. Headlines are enormous serif display type set tight, with a single italic word pulled out in green or a hand-drawn highlighter stroke swiped across it. Structural labels — kickers, statuses, timestamps, scores — are set in uppercase monospace at 11px, tracked wide, the typeface of a photocopied team sheet. Photographs are warm-tinted like aged newsprint and laid on the page under a barely-visible paper grain. Tape strips sit at visible angles of 2° to 6° that follow the card they hold; cards themselves lean only a degree or less, enough to break the perfect grid without looking seasick.

What this deliberately is not: the Sportlink/Twizzit amateur-club house style (stock hero, rounded cards, generic sans, logo on a blue gradient); modern SaaS product UI (soft blurred shadows, gradient fills, glassmorphism, Inter); and big-club broadcast slick (dark glossy panels, neon data viz, motion-heavy hero video). Those three are the anti-references. When a decision could go either way, go toward print and away from all three.

**Key Characteristics:**

- Cream paper surface with near-black ink — never white-on-grey product chrome
- Zero border radius on every rectangle; circles are the only curve
- Hard offset shadows (`4px 4px 0 0` ink), never blur
- Press-down interaction: surfaces slide into their shadow instead of lifting
- Serif display type at extreme scale against 10–11px uppercase mono labels — no middle register
- Tape, stamps, perforations and hand-drawn strokes as the ornament vocabulary
- Green is rare and load-bearing, never a wash

## Colors

A print palette: one paper, one ink, one green, one warm accent, and a small set of aged status tones. There is no grey UI layer — depth comes from stepping the cream down or flipping the whole surface to ink.

### Primary

- **Jersey Deep** (`#007c46`): the club green, and on cream the only green allowed to carry meaning. Primary buttons, large display headings, italic accent words in headlines, inline prose links, active states, and dark section fills. It reads 4.69:1 on cream — text-safe at any size, and still ≥3:1 against surrounding ink so a link stays distinguishable by colour alone. Darkened one shade from `#008755` by #2395, which also absorbed the former `jersey-link` (it held this exact value) so cream carries one text-bearing green instead of two. On ink that job belongs to `jersey-bright`, below.
- **Jersey** (`#4acf52`): the bright terrace green. Decorative only — stripe patterns, tape strips, spinner bars. **Never text, never on cream.**
- **Jersey Bright** (`#22c55e`): green text on ink surfaces only, where the deep green disappears.
- **Jersey Deep Dark** (`#133d28`): desaturated retro forest. The far stop of the photo-overlay gradient and the darkest green field.

### Secondary

- **Warm** (`#f0c264`): aged-poster yellow. Warm tape strips, accent words on dark green surfaces, button stripe details. It is the only accent that survives on a jersey-deep field, where green tape has no contrast.

### Neutral

- **Cream** (`#f5f1e6`): the page. Every surface starts here.
- **Cream Soft** (`#ede8da`): a card sitting on the page — the first step down.
- **Cream Deep** (`#e1d7bf`): the deepest paper tone; section bands that need to recede.
- **Manila** (`#f0e4c4`): a non-semantic warm paper stock — warmer and more saturated than Cream Deep, with no Alert variant to collide with. It chapters a long **index** page, once per page, marking where one part ends and the next begins. It is not a step-down — `cream-soft` keeps that job — and it is never the three soft status tints below, which are reserved to the Alert variants (see the Named Rules). Never on a detail page, never more than once. First used on `/inhoud`'s `nieuws` group (#2614).
- **Paper Edge** (`#d9d2bd`): card outlines and dividers on cream, where a full ink border would be too loud.
- **Ink** (`#0a0a0a`): primary text, every border, every hard shadow, and the fill for dark interlude panels.
- **Ink Soft** (`#1f1f1f`): a dark surface layered on a dark surface. A surface only — never a text colour (see The Two-Tier Text Rule).
- **Ink Muted** (`#6b6b6b`): the quiet voice — bylines, timestamps, metadata. The soft shadow offset and `border-ink-muted` borrow the value without claiming the role.
- **Cream Quiet** (`--color-cream-quiet`, cream at 70% alpha): the quiet voice on dark, `ink-muted`'s mirror. An alpha, not a hex, so it adapts to `jersey-deep-dark` and ink alike. Never on `jersey-deep` (see The Whole-Cream Rule).
- **Tape Cream** (`rgb(232 224 200 / 0.85)`): the tape colour that nearly disappears into the paper — read by edge and shadow only.

### Tertiary

Status tones, tuned for print rather than for a dashboard. Each pairs a saturated stroke colour with a desaturated body tint.

- **Alert / Alert Soft** (`#b84a3a` / `#e8d5cf`): dusty brick red. Error field chrome, error alerts, alert-tone stamps.
- **Warning / Warning Soft** (`#c68b2c` / `#ecddb8`): aged mustard ochre.
- **Success Soft** (`#d8e7d0`): desaturated sage. Body tint only — success has no stroke colour of its own; it borrows jersey-deep.
- **Card Red** (`#c93f1c`): reserved severity tone for a cancelled/dead match state. Pairs with cream foreground text.

### Named Rules

**The Rare Green Rule.** Green is an event, not a surface treatment. On any given screen it appears on the primary CTA, the accent word in one heading, and active state — and effectively nowhere else. If a screen reads as green, it is wrong.

**The Two-Greens Rule.** There are exactly two greens on cream, split by one question — does it carry text? `jersey` decorates and never touches text; `jersey-deep` carries everything that does, inline prose links included. Until #2395 the rule named three greens and was not literally true; `jersey-link` has since been absorbed into `jersey-deep`. Picking the wrong green is the single most common colour error in this system.

**The Two-Tier Text Rule (#2551).** Text has two tiers, not three. On cream, `text-ink` is the voice and `text-ink-muted` is the quiet voice. On dark, `text-cream` is the voice and `text-cream-quiet` is the quiet voice. The split is by **role**, not by file: body voice — leads, prose, card deks, italic notes, a sentence of any kind — takes the loud tier; metadata — bylines, timestamps, mono micro-labels, figure captions — takes the quiet tier. There is no middle tier. `ink-soft` sits 1.20:1 from `ink`, so as a text colour it is not a tier at all, and a real middle value would be the second neutral grey the No-Grey-UI Rule forbids. `text-ink-soft` and every `text-cream/NN` are lint errors (`apps/web/eslint.config.mjs`, next to the Token-Only Colour Rule); `/85` in particular is the dark side's `ink-soft` and is rejected for the same reason. Controls (chips, links, buttons) take their tone from their own primitives, not from this rule.

**The Whole-Cream Rule.** Cream on a jersey-deep surface is cream, never a fraction of it. `text-cream/90` costs more contrast than a whole shade step of green does (4.05 → 3.56, where the #2395 shade step bought 4.05 → 4.69), so the fraction is always the worse trade. This is the contrast floor under the Two-Tier Text Rule: **on `jersey-deep` there is exactly one text colour, full cream.** If a surface needs a quiet tier, it may not be jersey-deep — `cream-quiet` is allowed only on `jersey-deep-dark` (~10.9:1) and ink (17.5:1). `<NumberDisplay tone="cream">` used to break this with a `text-cream/70` label; its label is now full cream, because its only consumer sits on jersey-deep. The day a deep-dark consumer appears, that label is too loud there and wants a tone-aware prop.

**The No-Grey-UI Rule.** There is no neutral grey in this system — not as a token, not as an option. A surface is cream, a step of cream, or ink. `gray-100` (`#f3f4f6`) was the last holdout, sitting under four homepage sections; #2342 deleted the token outright and reduced `SectionBg` to `jersey-deep | transparent`, so those sections now let the page cream through. If a section ever needs to step down from the page without going dark, add `cream-soft` to `SectionBg` — never reintroduce a grey. One deliberate exception: the "Wit" bundle card in `<PackageExplainer>` is white (`bg-white`), because it names the club's white (Kevin, 2026-11-24, #3654).

**The Manila Rule (#2614).** `cream-soft` is the step-down; `manila` is a chapter, and the two are not interchangeable. A section that only needs to sit back from the page still gets `cream-soft`. `manila` exists for the one long **index** page that needs a visible break between its parts, and it carries two conditions: **index pages only, and once per page** — the chaptering argument is strong on a long index and weak on a detail page, and a second tinted band on the same page stops reading as a chapter and starts reading as a colour scheme. It is applied the same way a section already takes `cream-soft`: a literal `bg-manila` class string at the one call site, never a new prop or component. `apps/web/test/design/design-rules.test.ts` lists the one site (`/inhoud`, one band) and fails a second use of manila anywhere else (R143). Never reach for `alert-soft` / `warning-soft` / `success-soft` for this — they are semantic (see Tertiary, above) and a decorative section in one of them reads as an Alert.

**The Token-Only Colour Rule (#2433).** Every colour comes from a design token above, never a bare Tailwind palette class (`text-red-600`, `bg-gray-50`, `border-purple-200`, …). The system has one paper, one ink, one green and a small set of named status tones on purpose — a raw palette class is always a colour this page-set doesn't have. Three separate efforts each rediscovered this independently (#2399, #2427, #2433) before it was written down here and enforced by lint (`no-restricted-syntax` in `apps/web/eslint.config.mjs`). The one sanctioned exception is a stories-only alignment ruler in `bg-fuchsia-500` — used **precisely because** fuchsia cannot be mistaken for a brand colour, each an inline `style` value rather than the palette class, so no lint exemption is needed. Test and spec files (`*.test.{ts,tsx}`, `*.spec.{ts,tsx}`) are outside the lint rule's reach, the same carve-out #2507/#2658 already made for the Motion Vocabulary bans — a fixture asserting against a raw class selector is not a shipped surface.

**The File-Type Stamp Exception (#2531).** The `<DownloadButton>` file-type stamp is a sanctioned exception to the Token-Only Colour Rule: conventional file-type coding (PDF red, Word blue, Excel green, PowerPoint orange, audio violet, video teal, archive amber), seven hex values kept local to `FILE_TYPES` in `DownloadButton.tsx`. They are scoped to that stamp only, never reused elsewhere, and never promoted to `@theme` tokens. The unknown-type fallback is ink (`var(--color-ink)`), never grey. Owner decision 2026-10-02: muting every stamp to ink was rejected, because the colour is what gives the download card its life.

## Typography

**Display Font:** Freight Big Pro (`freight-big-pro`, with metric-matched Georgia fallback) — the heaviest headline register only
**Secondary Display:** Freight Display Pro (`freight-display-pro`, same fallback) — every other heading, and all italic accents
**Body Font:** Freight Sans Pro (`freight-sans-pro`, with metric-matched Arial fallback)
**Label/Mono Font:** IBM Plex Mono (self-hosted)

**Character:** A newspaper masthead bolted to a photocopied team sheet. The serif display faces carry all the drama — set at up to 96px with line-height 1 and negative tracking, they stack into dense blocks rather than sitting on a line. Freight Sans below them is quiet and highly legible at 1.6 line-height. The mono is the system's connective tissue: it labels, times, numbers and categorises everything, always uppercase, always tracked open.

**Tracking is a property of the type step:** each `--text-*` token carries its own `--text-*--letter-spacing`, and no component sets tracking by hand, anywhere, with no exceptions (#2663).

### Hierarchy

There are **twelve** steps. Each names its utility class, because the frontmatter above is keyed on the role word (`subtitle`) while the CSS is keyed on the token (`--text-display-md`) — four role words sit on the one `display-*` family, so the two cannot be joined by name alone. This list is the join.

The twelve steps are the whole ramp. `text-xs` to `text-9xl` are legacy: no new use. The table skin (`font-mono text-xs`) is the one named use (see **The Stock Size Rule** below).

- **Display** — `text-display-2xl` (900, `clamp(3.5rem, 1.5rem + 8vw, 6rem)`, lh 1, tracking -0.035em): Freight Big Pro. Page-defining hero headings, one per page at most.
- **Headline** — `text-display-xl` (700, `clamp(2.75rem, 1.5rem + 5vw, 4.5rem)`, lh 1.05, tracking -0.035em): Freight Display Pro. Section-opening editorial headings.
- **Title** — `text-display-lg` (700, `clamp(2rem, 1.25rem + 3vw, 3rem)`, lh 1.1, tracking -0.025em): the default editorial heading size.
- **Subtitle** — `text-display-md` (700, `clamp(1.5rem, 1.143rem + 1.43vw, 2rem)`, lh 1.2, tracking -0.025em): card headings and sub-sections.
- **Subtitle Small** — `text-display-sm` (600, `clamp(1.25rem, 1rem + 1vw, 1.5rem)`, lh 1.3, tracking -0.025em): the step below Subtitle. In practice this is the **italic standfirst** voice — a hero's or section's one-line lede, set `font-display` italic under the heading it follows.
- **Body** — `text-body-md` (400, 1rem, lh 1.6): all prose below `sm`. Reading column capped at 680px. Long-form reading steps up to `text-body-lg` from `sm` (see Body Large below); forms, legal pages and `/hulp` stay `text-body-md`.
- **Body Large / Small** — `text-body-lg` / `text-body-sm` (400, 1.125rem lh 1.55 / 0.875rem lh 1.55): Sanity-authored bodies and `/club/*` running text step up to Body Large from `sm`, plus leads and captions elsewhere. At the locked 680px `--container-prose` measure (#2436) this runs ~83–92 characters per line, above the usual 45–75 guidance. **Accepted**: it is the biggest legibility gain available without adding a new type-ramp step or reopening the container width, and the larger text serves PRODUCT.md's older-supporter and daylight-phone reading scene. Decided on #3249, built by #3253.
- **Mono** — `text-mono-md` (500, 0.875rem, lh 1.4): scores, dates, stat values, inline data — a number that **annotates** something else (a fixture-row score, a minute beside a scorer, a squad-card shirt number beside a name, a standings cell, a day stub). A number that **is** the surface's own subject — the match-detail hero score, a `<NumberDisplay>` stat — keeps its display face instead (see **The Subject/Tag Rule** below); mono is the tag register, not every number's register. One named exception: the lineup row's shirt number, ruled to the display register by #2621/#3029 — see the rule below.
- **Mono Small** — `text-mono-sm` (500, 0.75rem / 12px, lh 1.4): a 12px mono step for inline lowercase and number data only — an uppercase label at this size uses `text-label` instead. It ships **no `letter-spacing`**, deliberately (#2663): it is not a label step, so it carries none.
- **Label** — `text-label` (500, 0.6875rem / 11px, lh 1, tracking 0.08em, uppercase): kickers, badges, pills, statuses, nav. The most-used non-body style in the system.
- **Label Small** — `text-label-sm` (500, 0.625rem / 10px, lh 1, tracking 0.12em, uppercase): a label attached directly above body text, where the 11px step would compete with it rather than introduce it.

Reach for the class. **Never `text-[length:var(--text-display-lg)]`**: the arbitrary-value form sets font-size and silently drops the step's line-height and tracking, which is what produced the hand-applied `leading-*` sprawl the ramp was built to prevent (#2417).

Navigation sits just outside the label token, and so does **the header's** wordmark — both are sized by a fit constraint rather than by this ramp. **The Chrome Fits The Bar Rule** below is the single home for their **sizes**; § Navigation keeps the nav's weight and tracking. **The rule: the header's desktop row — the shared `<Wordmark>` included, wherever it renders — is the only literal display type exempt from the ramp; every other literal display size is drift under #2418's drain, not a second exception** (#2848). `<SiteFooter>`'s wordmark (`text-display-lg`, keeping `font-display font-black italic`) and motto (`text-display-sm`) join the ramp on that basis; the mobile nav drawer's item is covered in § Navigation below (#3256).

### Named Rules

**The Type Ramp Freeze Rule.** The twelve steps above are the whole ramp — an arbitrary `text-[9px]`, `text-[.8rem]`, `text-[1.05rem]`, `text-[0.4em]`, `text-[14vw]`/`[12pt]`/`[50%]`/`[3ch]`, `text-[clamp(…)]`/`[calc(…)]`, `text-[length:var(--text-*)]` or its Tailwind v4 shorthand `text-(length:--text-*)` bypasses it outright, or bypasses it while looking token-driven (see "Reach for the class" above). `eslint.config.mjs` enforces this on every `className` written in `src/**/*.{ts,tsx}`: writing a fresh off-ramp literal there is now a lint error, not a style note. (An `.mdx` file's own prose, and a `@apply` line in CSS, are not `className` and are not reached by this rule.) It does not enforce it retroactively — the **314** literals that already existed across **87** files the day the rule landed are frozen, not fixed, via ESLint's native bulk-suppressions feature (`--suppress-rule kcvv/no-off-ramp-font-size`), snapshotted in the committed `apps/web/eslint-suppressions.json`. That count is the drain metric: ordinary `pnpm lint` (CI included) passes today only because those exact call sites are suppressed, and it starts failing the moment anyone adds a new one.

The rule runs under its **own rule ID**, `kcvv/no-off-ramp-font-size` (a local plugin wrapping the core `no-restricted-syntax` engine), rather than sharing the `no-restricted-syntax` array the Motion and Colour rules use. ESLint's native suppressions freeze a rule ID's _total count per file_, not each selector inside it — on a shared ID, swapping one frozen `text-[11px]` for a brand-new `duration-700` in the same file would have left the count unchanged and shipped clean. A dedicated ID makes that swap what it is: a new, unsuppressed violation, on a rule of its own.

Draining a call site — replacing the literal with its token — makes that file's suppression **stale, not silently fine**: `lint`, `lint-staged` and CI all start exiting non-zero the moment a suppressed violation stops occurring, by design (the whole "only shrinks" guarantee, not a bug to route around). Run `pnpm --filter @kcvv/web lint:prune` (`eslint . --prune-suppressions`) **in the same commit** as the drain to remove the stale entry — there is no hand-rolled allowlist to fall out of sync, only this one command. This ticket froze **font-size literals only**: `leading-*` line-height utilities have their own sibling rule, `kcvv/no-off-ramp-leading` (see **The Leading Comes From The Step Rule** below, #2666). Decided and built by [#2418](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2418).

**The Missing Italic Rule.** Freight Big Pro ships italic at 400 and 700 only — there is no 900 italic. So a Display-size heading with an accent word switches the `<em>` down to Freight Display Pro italic rather than faking a heavy italic. Never pin an accent `<em>` to `font-black`.

**The Stock Size Rule (#4004, R89).** `text-xs`, `text-sm`, `text-base`, `text-lg`, `text-xl` and `text-2xl` to `text-6xl` are the ten stock names that `@theme` pins (see "The stock scale, declared rather than inherited" in `globals.css`); `text-7xl` to `text-9xl` are stock names Tailwind ships and `@theme` does not pin. All are legacy: the twelve role steps are the whole ramp, and a new use of a stock name is a lint error. The one named use is the table skin, `font-mono text-xs` (**The One Table Skin Rule** below), and it is a **file** allow list, not a pattern: `StandingsTable.tsx` and `HtmlTableView.tsx`, the rule's `ignores` in `eslint.config.mjs`, pinned in `scripts/eslint-allow-lists.json`. A `font-mono text-xs` anywhere else is a break like any other stock size. `kcvv/no-stock-text-size` (`eslint-rules/no-stock-text-size.mjs`) reads every string literal and template text in `src/**/*.{ts,tsx}`, stories included and tests excluded, not only a `className`: a `data-testid="text-lg"` is reported too. It reports once per stock token, so the guarded list counts sites, not strings. The old sites are a **guarded list**: `eslint --suppress-rule kcvv/no-stock-text-size` froze them per file in `eslint-suppressions.json` (74 files, 156 sites on the day the rule landed), registered as `guarded` in `scripts/ratchet-lists.json`. There is no migration wave, because each site moves a visual baseline: a site goes when its file changes for another reason, and `pnpm --filter @kcvv/web lint:prune` removes the stale entry in the same commit. An empty list does not yet prove the ten stock tokens are unused: the rule reads neither CSS nor `.mdx`, and `globals.css` still reads `var(--text-base)` on `body`. When the list is empty, the tokens leave `@theme` in a ticket of its own, and that ticket handles the uses the rule cannot see. The arbitrary values (`text-[…]`) stay with `kcvv/no-off-ramp-font-size` above; this rule holds the stock names.

**The Leading Comes From The Step Rule.** The role token owns leading (#2667) — a `leading-*` utility on a role-tokened element discards a decision the ramp already made, it does not fill a gap. `leading-hero`, `leading-hero-lead` and `leading-label-wrap` are the only legal leading steps (#2668); the four pinned stock names (`leading-tight`/`snug`/`normal`/`relaxed` in `globals.css`) are drain-only — they keep existing call sites resolving, never a choice for new code. `kcvv/no-off-ramp-leading` (`eslint.config.mjs`, #2666) freezes every existing off-ramp `leading-*` in `eslint-suppressions.json`, the same freeze-and-drain shape as the font-size rule above: it stops the count from growing, it does not fix what already exists. `leading-none` needs this lint rule specifically because a `@theme` reset cannot reach it — Tailwind builds it as a static value, not a token, so `--leading-*: initial` never touches it.

**The Two-Line Hero Rule.** `leading-hero` (`--leading-hero: 0.85`) is a ramp step, not a `--text-*` step — it carries no font-size of its own, so it composes with whichever display step a two-line hero's own lines already use. Reserved for heroes that are a **fixed, structural** two-line composition — always exactly two lines regardless of content, never a single string that happens to wrap (`<PlayerHero>` / `<StaffHero>`'s first-name-over-last-name rhythm). **Never the default**, and never applied to a headline whose line count depends on content length or viewport (an `<EditorialHero>` title can render 1–3 lines depending on what an editor typed; there is no CSS way to detect the rendered line count, so a step this tight cannot govern it). The top line — the one with a kicker or jersey number sitting above it — takes `leading-hero-lead` (`@layer components`, globals.css), which bundles the `padding-top` its ascender clearance needs so the guard travels with the class rather than being re-typed (and sometimes forgotten) at every call site; the second line takes bare `leading-hero` on purpose, since it stacks tight against the first line's own descenders and padding there would work against the "one object" effect this step exists for (D14/Y1, decision-sheet §8, #2617).

**The Hanging Mark Rule.** A pull quote's opening mark (`<QuoteMark hang>`) hangs outside the card's padding via a negative `text-indent`, applied unconditionally in every engine — so the card's actual reading column (the blockquote body) keeps a straight left edge instead of the mark's own ink notching into it. Not gated behind `@supports (hanging-punctuation: first)`: the glyph is U+201D (Unicode category Pf), and WebKit's opening-punctuation check does not treat Pf as an opening character, so the native property is a no-op on this specific glyph in Safari — gating the fallback on it would have left Safari with no hang at all. `hang` is opt-in and off by default on `<QuoteMark>` itself (only `<PullQuote>` passes it): the pull is sized for `<TapedCard padding="lg">`, and a tighter wrapper collides the glyph into its neighbours (D14/Y6, decision-sheet §8, #2617).

**The One Emphasis Rule.** An editorial heading gets exactly one emphasis moment: an accent-coloured italic word _or_ a highlighter stroke, never both, and never two accented words. Emphasis is authored as a Portable Text `accent` decorator, never as a separate "accent word" string field.

**The Terminal Period Rule.** Editorial headings are auto-terminated with a period unless they already end in `.`, `?` or `!`. The period is part of the voice — declarative, printed, finished.

**The No Middle Register Rule.** There is display serif and there is small uppercase mono. Resist inventing a 16px semibold sans "section label" — that is product-UI language and it flattens the contrast the system runs on.

**The Subject/Tag Rule.** A number takes its family from its **role**, never from its datum kind and never from its surface. A number that **is** the surface's subject — the match-detail hero score, a `<NumberDisplay>` stat on `/club/ultras` — keeps its display face (`font-display-big`). A number that **annotates** something else — a score in a fixture row, a minute beside a scorer, a standings cell, a day-of-month stub — is a tag and renders `font-mono`. **No `font-variant-numeric` utility is ever written in the site's own CSS/class-list surface, on either register** (the satori-rendered `/share` card is a separate renderer the class-list guard cannot reach and is exempted — see its own note). `tabular-nums` is inert on every family this site uses (measured on the served kit: nine distinct per-digit widths, byte-identical with and without the class — the kit ships no `tnum` feature at all), and `lining-nums` — the class this rule replaces — changes digit widths on both display faces without ever equalising them, so it never delivered a true tabular set either; only a genuinely monospaced face aligns a column, by construction. The default figure set on every Freight face already **is** oldstyle, so a subject number needs no class to get it. Decided by [#2516](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2516), built by [#2579](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2579), superseding [#2610](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2610)'s `lining-nums` fix.

**The one named exception: the lineup row's shirt number.** `MatchLineup.tsx`'s shirt-number chip looks exactly like rule 1's own "a shirt number beside a name" tag example, and reads as a bug if this rule is taken as absolute — it isn't. [#2621](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2621) ruled that a shirt number **in a lineup row specifically** is an identity mark, not a datum being tagged, and set it in the display register (black italic) on that basis. [#3029](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3029) is the owner's resolution confirming #2621 governs there, over rule 1's general tag example. **Scoped narrowly:** the squad-card shirt number (`PlayerCard.tsx`) is unaffected and stays mono — #2621 scopes itself to lineups only, and nowhere else. Do not extend this exception by analogy to any other "beside a name" site; it is one named surface, ruled once, not a second rule. **Accepted cost:** mono is the widest of the four faces, so a mono scoreline (e.g. `<TeamAgendaRow>`) eats into the width its neighbouring club names get, and long names truncate sooner than a display-face score would have allowed — shown on the prototype and accepted by the owner rather than missed.

**The 11px Floor Rule.** Nothing sentence-case sets below 11px. Uppercase tracked mono is allowed exactly one step under it, at 10px (`text-label-sm`), and nothing goes lower. The exemption is not a loophole — it is a measurement. Caps fill the full cap-height where lowercase fills only the x-height, so 11px uppercase reads as _equal_ in weight to 16px lowercase body rather than subordinate to it; a label sitting directly above a paragraph needs the 10px step to actually recede. Point size alone is the wrong metric for legibility here. Element sizing inside a diagram (`VolledigOrganigram`) is not type and is not governed by this rule.

**The Chrome Fits The Bar Rule.** `<SiteHeader>`'s desktop row is the only type on the site sized by a **fit constraint** instead of by the ramp, and its literal, breakpoint-stepped values are legal there for that reason: the wordmark at `20px → 24px → 28px`, and `11px → 13px → 14px` on both the nav link and the `Word lid` CTA beside it, stepping at `xl` and `2xl`. The binding limit is § Navigation's — the desktop row must never wrap at `lg` — and **the room that grows is horizontal**: the row's `gap-4 xl:gap-8 2xl:gap-10` and `px-4 xl:px-8`. It is never vertical. `--sticky-header-h` is a single `65px` constant with no breakpoint variant, so the bar's height is a **ceiling** on this ramp rather than a source of new room — apply that test before proposing a fourth step. **Neither ramp can be written wholly in tokens, which is why neither is; but the two cases are not equally strong, and the weaker one is stated here so nobody has to rediscover it.** The nav ramp is the strong case: it walks across three roles and two of its steps have no token at all (11px is `text-label`'s size but not its weight, 13px has nothing, 14px is `text-mono-md`'s). The wordmark is the weak one — `text-xl` **is** 20px and `text-2xl` **is** 24px, so its first two steps could be named utilities today, and only `28px` has nothing (`text-3xl` is 30px). It keeps three literals anyway, because splitting one ramp across two notations reads as two systems inside a single class attribute and hides that the three values are one ramp — and #2418 suppresses the wordmark's attribute either way, so the split buys nothing. **No `--text-*` step is minted for either:** a step only the header may use makes the ramp less trustworthy to read, not more — see #2396 decision 4, _"add no steps beyond `label-sm`"_. **The exception does not travel.** It is exactly **two** sites in `SiteHeader.tsx`, each carrying a comment pointing back here: `<Wordmark>`'s own class attribute, and the `CHROME_NAV_TYPE` constant that the nav links and the `Word lid` CTA both consume — they sit in the same row under the same limit, so the recipe is named once rather than copied. The nav link and the CTA sit inside the `lg:grid` desktop row; `<Wordmark>` is one shared component rendered **three** times — the mobile row, the desktop row, and the drawer's header slot — and its `xl:` / `2xl:` steps resolve only from 1280px, above the `lg:hidden` that retires the mobile row, so in practice mobile renders its base `20px`. **That is convention, not enforcement in general:** `<NavTakeover>` now closes itself via a `matchMedia` listener the moment the viewport reaches `lg` — well below `xl` — so a drawer opened below `lg` can no longer survive to render the ramp at all ([#2850](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2850)). A literal `text-[…]` anywhere else is still drift — `<NavTakeover>`'s own item and `<SiteFooter>`'s wordmark and motto used to be exactly that, and joined the ramp instead of gaining a second exception ([#2848](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2848), built by [#3256](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3256)) — see § Typography and § Navigation. **Only sizes are exempted; tracking follows the step rule above** (#2663) — § Navigation stays the home for the nav's weight. One known imprecision this rule does **not** repair: the frontmatter's `nav-link.typography` resolves to `{typography.label}`, the nearest step rather than the nav's real values, because no token describes the ramp — do not "fix" it by minting one. Decided on [#2664](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2664), built by [#2847](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2847).

**The Hyphenation Rule.** A slot carries `hyphens-auto` when its narrowest real width cannot hold its longest **possible** word — not its longest word today. Free-text editorial content and model output are unbounded: a role title, an article headline and an AI answer have no longest word until someone writes one, so they can never be proven to fit, and they carry the declaration on that basis alone — the news headline (`NewsCard`) is the example. Hardcoded copy and fixed value sets are bounded: measure them, and if the measurement clears, they carry nothing — `/club/ultras`'s `De luidste hoek` is a literal in its `copy.ts` with a 7-character longest word, so it provably fits and stays undeclared. The measurement that forced the bounded/unbounded split rather than a fixed width list: `NewsGrid`'s narrowest real text column is ~141px (`sm:grid-cols-3` from a 640px viewport), where a live headline word renders 188px — the original drill measured only a 319px slot and generalised from it. Full table and rendered drill: [#2586](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2586#issuecomment-5756306215).

Every slot that carries `hyphens-auto` carries `break-words` alongside it — that is now every unbounded free-text slot the rule reaches (`NewsCard`, `EditorialHeroShell`, `SearchAnswerCard`, `QASectionDivider`, the clubboek's names), not a special case for one of them. Model output is the sharpest reason: `SearchAnswerCard` renders Dutch prose that can also contain a URL or an e-mail with no dictionary break point, hyphenating the prose by Dutch rules and falling through to an unbroken-anywhere break only where hyphenation has nothing to work with. [#2269](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2269) held that `break-words` suppresses the hyphen — that finding does not reproduce: verified on #2586 in both Chrome and Safari, on the real faces at real widths, the pairing renders the hyphen exactly like `hyphens-auto` alone, and `break-words` alone is what drops it. Keep the #2269 reference on any slot this touches; it names a finding that did not reproduce, not a prohibition that was ignored.

Hyphenation follows the `lang` attribute, which is where its dictionary comes from. The app sets `lang="nl"` on `<html>` in `app/layout.tsx` — the source of truth — and Storybook's preview iframe is aligned to it in `.storybook/preview.ts` (its own template ships hardcoded `lang="en"`, with nothing in `apps/web/.storybook/` overriding it otherwise). A hyphenation baseline taken under the wrong language is not a baseline of what ships.

`lang` decides whether a hyphenation dictionary is consulted, but the dictionary itself belongs to the rendering browser, not the page — the capture browser and a visitor's browser can disagree about whether a given word breaks and where. Measured on #2586: in real desktop Chrome, `lang="nl"` hyphenates `COMMUNICATIEVERANTWOORDELIJKE` at 130px IBM Plex Mono as `COMMUNICATIEVER-` / `ANTWOORDELIJKE` and `lang="en"` does not hyphenate it at all, yet the Playwright capture of that same component is byte-identical either way — so a VR baseline validates layout, overflow and line count, never the break point. Do not cite a passing VR run as evidence a hyphen is correct; the check that does answer it is rendering the real string at the real width in a real browser, which is how this rule was settled.

## Layout

The body is a single centred column at one of exactly three widths, chosen by the page's role: **680px** for reading (articles, forms, legal), **1040px** for detail pages (the default), and **1280px** for card-grid indexes and landing pages. Every page routes through one container primitive; hand-rolled `mx-auto max-w-*` wrappers are drift.

Three things sit outside those widths and only three: global chrome (header and footer span 1440px, the only value above 1280); element sizing (a photo, a quote measure, a scaled diagram keeps its own max-width); and full-bleed bands (striped seams, hero backgrounds, coloured CTA bands) which span the viewport and are never wrapped in a container.

Horizontal gutters are 1rem on mobile, 2rem from `md` up. Vertical rhythm belongs to the consuming section, not the container: a paragraph owns the air below itself (`p:last-child { margin-bottom: 0 }` on top of the base `p { margin-bottom: 1rem }`), and `<SectionHeader>` owns the air below a section heading, at `mb-8 sm:mb-10` (32/40px, #2552). `<EditorialHeading>` never carries a margin of its own — it renders inside nine page-opening heroes and would break all of them — and a stack whose children are prose may not use `gap-*`/`space-y-*` utilities, since the paragraph's own margin is already the air. Card padding steps 0.75rem / 1.25rem / 2rem.

Breakpoints: 640 (`sm`), 768 (`md`), 960 (`desk`), 1024 (`lg`), 1280 (`xl`), 1536 (`2xl`). The 960 step is inherited and used sparingly.

The real usage scene is a phone held outdoors on the sideline. Layouts collapse to a single column early, tap targets stay generous, and nothing important hides behind hover.

### Named Rules

**The Three Widths Rule.** A content container may use 680, 1040 or 1280 and no other value. If a layout seems to need 900px, it needs one of the three.

**The Reading-Measure Exemption Rule.** `ch` is banned as a reading measure (#2436): it resolves against the current font's zero-glyph advance, so the same value renders at a different pixel width in serif italic than in sans, and again at a different type size — drift invisible in review. Anything a visitor reads as a paragraph takes `var(--container-prose)` instead, never a `ch` value.

A clamp that turns out never to bind is removed outright rather than converted — a clamp only the token's own arithmetic keeps alive is not a measure, it's dead weight. `ErrorState`'s body lost its `ch` clamp this way (#2645): the whole composition (shirt, heading, body, actions) already sits inside its own `max-w-[40rem]` (640px) wrapper, narrower than the 680px prose token, so a 680 clamp on the body alone would never render — the same redundant-clamp shape #2436 flagged and resolved by removal on `/privacy` and `/club/word-lid`. `ErrorState`'s real measure is that 640px composition wrapper, not the prose token. A clamp that binds only in some variants is kept and converted, with a comment stating where it actually takes over — `EditorialLead` (inert on every article page under `EditorialHeroShell`'s default `width="wide"`; binds only in the homepage's `width="index"` variant) and `OrganigramHero`'s lead (inert at `lg`+, where the grid column itself is narrower than 680; binds only below `lg`) are both this shape.

Two shapes are not reading columns at all and may keep a bare `ch` max-width, each carrying an inline comment naming the exemption and pointing back here:

- **Helper copy that shares a row with controls.** `VolledigOrganigram`'s toolbar caption sits in a `justify-between` row next to the "Blader door het organigram" / "Download als PDF" buttons. Converting it to 680 was tried and reverted (#2560 / PR #2644): the caption claims the whole row, the button group wraps to a second line, and the chart shifts down. The slot is narrow on purpose — the unit was never the defect here.
- **Single-line labels that truncate.** `SiteHeader`'s nav-label cap (`max-w-[14ch] truncate`) bounds a single line against a Sanity team name, scaled to the mono type step it renders at — a truncation cap, not a measure of a paragraph. Truncation is always legal; this is not a case the next audit needs to re-open.

Enforced statically: `cross-page-consistency.test.ts` fails on any bare `ch` max-width in `apps/web/src` that isn't one of these two.

**The Full-Bleed Never Wraps Rule.** Striped seams and coloured bands are viewport-wide by definition. Wrapping one in a max-width container is always a bug.

**The Quiet Column Rule.** An article's 680px reading column is quiet by default: the page's character lives in the hero, the metadata bar, `EndMark`, the credits, the call-to-action band and the related row — not in ornaments scattered through the text. Inside the column an editor has exactly three tools, placed where the story turns, never by count: the star heading (`Tussentitel (groene divider)` → `<QASectionDivider>`), the quote card (`Citaat` → `<PullQuote>`) and photos. There is no frequency rule, and the body's `accent` decorator and the striped seam stay out of the editor's menu — drawn on a live article, they read as noise, and a seam announces a new section rather than a paragraph break. Measured when decided: of the last 9 articles, the 4 interviews were almost entirely `qaBlock`s and 4 of the 5 announcements were 80–250 words, so "one piece per 400 words" would have asked for nothing. Decided on [#2526](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2526).

**The Derived Anchor Offset Rule.** An in-page anchor's landing offset is `scroll-padding-top` on `<html>`, published at runtime by whichever sticky bar sits above the target — never a hand-written `scroll-mt-*` typed on the target itself. `useSectionNav` measures its own bar's rendered height and adds it to `--sticky-header-h` (the header's own token), so the offset tracks the bar's real, current height — including a trailing slot wrapping to its own line — instead of a typed guess that drifts the moment the bar's content changes. Three different hand-written values (`scroll-mt-24`, `scroll-mt-32`, `scroll-mt-[6.5rem]`) existed before this rule and were all wrong in different directions, which is the evidence a typed-per-section number does not stay correct. A route with no section nav falls back to a header-only base rule in `globals.css`. Decided on [#2478](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2478), built by [#2584](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2584).

**The Tap Target Rule.** Argued from the usage scene, not a spec: a thumb pad is ~44px on a phone held outdoors, and an icon gives no text to aim at.

- An icon-only control gets a 44 × 44 hit area.
- A text link gets at least 24px of height — the words are the target.
- A control that stands alone shows a word, not only an icon (`apps/web/PRODUCT.md` → Accessibility & Inclusion: "no unlabelled icons").

Applied narrowly, not as a blanket 44px-everywhere pass: growing every link to 44px would add roughly 320px to the phone footer (19 rows × ~17px) and 5px to the desktop header against its 65px `--sticky-header-h` ceiling, to fix controls that already work — since #2394, every text link already clears 24px (footer 27, desktop nav 39, up-link chip 32, `Privacy`/`Cookie-instellingen` 24), and the phone header's icons are already 44 × 44 (`SiteHeader.tsx`: menu `min-h-11 min-w-11`, search `h-11 w-11`). The rule closed the three controls that were still icon-only and under 24px: `ArticleMetadata`'s share control (merged from two 16px icons into one labelled `Delen` button, 44px tall) and `SiteHeader`'s desktop `Zoeken` link (`h-11 w-11`, icon size unchanged).

**A hit area may only spill into space its own container already owns — its gap or its padding — never onto a neighbour.** This is the mechanism, not an alternative to it: growing a control past its visible box always needs a matching negative margin to cancel the added space back out of the layout (`SiteHeader`'s desktop nav links, `-my-2 py-2`, #2394; the wordmark, `-my-1 py-1`; `HubSearch`'s clear button, `-m-1.5 p-1.5`), and the _only_ question is whether the surrounding container already reserves enough of its own gap or padding for that cancelled-out overhang to land in without touching anything else. `ArticleMetadata`'s `Delen` button follows the same idiom (`-my-3.5 py-3.5`): the metadata row's own `gap-y-3.5` absorbs the overhang above the button's line when the bar wraps (so it reaches the facts line's edge without crossing it), and the bar's own `py-3.5` absorbs it on both sides otherwise (so it reaches the bar's own border without crossing into the hero or the article body next to it). `SiteHeader`'s desktop `Zoeken` link is the same shape read the other way: `-mx-[13px]` cancels the width `h-11 w-11` (44×44) adds around the 18px icon, so the link's contribution to the row stays exactly what it was before the hit area existed, and the nav→icon and icon→CTA gaps stay at the grid's own gap instead of growing unevenly. Decided on [#2529](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2529).

**A control whose visible box carries its own border cannot use that idiom** — padding grows the border along with the hit area. It takes the `hit-area` utility (`apps/web/src/app/globals.css`) instead: the control becomes `position: relative` and a transparent `::before` at `inset: calc(50% - 22px)` supplies a 44 × 44 hit area around any box up to 44px, while the visible box stays exactly as drawn. The same containment rule applies — the overhang lands in the container's own gap or padding, no ancestor may clip it, and it never reaches a neighbour. `ContactCard`'s `E-mail` / `Bel` actions (40px), `OrganigramExplorer`'s sibling arrows (28px) and `MatchStripView`'s result/fixture toggle (36px) use it. `HubSearch`'s clear button has no border and could have grown its pull-back padding instead; it takes the same utility on top of its existing `-m-1.5 p-1.5` (which now only sizes the visible 32px hero / 28px nav box) so every sub-44 icon control answers to one idiom. Its text field gives back an end margin (4px hero, 6px nav) while the button shows, so the hit area never covers the field. `CalendarWidget`'s period arrows take a visible `h-11 w-11` at every width instead — the owner's pick after the invisible variant was measured poking 6px outside the toolbar row on production. Decided on [#3076](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3076).

## Elevation & Depth

The system is **flat-graphic, not lifted**. Depth is drawn, not simulated: a hard offset rectangle of pure ink with zero blur radius, exactly as a print designer would fake a drop shadow with a second black box. There is no ambient light, no spread, no colour bleed.

Three weights carry the cards and chrome (`4px`, `6px`, `8px`). A `3px` compression and a `2px` and `1px` offset serve the small objects. A muted, a warm, a cream, a jersey and an alert sibling serve the surfaces where pure ink would vanish or the state has its own colour. Each of them is a named token: a literal `shadow-[...]` is a lint error (`kcvv/no-arbitrary-shadow`).

### Shadow Vocabulary

- **Paper Small** `--shadow-paper-sm` (`4px 4px 0 0 #0a0a0a`): the default. Buttons, badges, stamps, chrome, and the resting shadow of every form field.
- **Paper Small Hover** `--shadow-paper-sm-hover` (`3px 3px 0 0 #0a0a0a`): the 1px compression a form field makes on hover, beside the 1px nudge of the surface. Also the resting shadow of the `/hulp` question card, the team flagship's link on cream, the alert badge and the `/hulp` loading skeleton.
- **Paper Medium** `--shadow-paper-md` (`6px 6px 0 0 #0a0a0a`): cards at rest — the most common card weight.
- **Paper Lift** `--shadow-paper-lift` (`8px 8px 0 0 #0a0a0a`): the hover target of a tilt-mode card, and emphasis cards.
- **Paper Small Soft** `--shadow-paper-sm-soft` (`4px 4px 0 0 #6b6b6b`): the same offset in ink-muted, for anything sitting on an ink or dark-green surface where pure ink loses its silhouette, and the frozen resting shadow of a disabled form field. **Soft Hover** `--shadow-paper-sm-soft-hover` (`3px 3px 0 0 #6b6b6b`) is its hover compression (the scroll arrows).
- **Paper Small Alert** `--shadow-paper-sm-alert` / **Alert Hover** `--shadow-paper-sm-alert-hover` (`4px 4px 0 0 #e8d5cf` / `3px 3px 0 0 #e8d5cf`): error-state fields only, so the offset reads as part of the alert moment.
- **Paper Small Warm** `--shadow-paper-sm-warm` (`4px 4px 0 0 #f0c264`): the centre node of the organigram spotlight. **Paper Small Hover Cream** `--shadow-paper-sm-hover-cream` (`3px 3px 0 0 #f5f1e6`): a `3px` offset on an ink or dark-green panel (the team flagship's link there).
- **Paper Extra Small** `--shadow-paper-xs` (`2px 2px 0 0 #0a0a0a`): the offset of a small chip, a pressed-in control or a calendar tile, where `4px` would swallow the object. Its siblings: `--shadow-paper-xs-jersey` (`#007c46`, a jersey-deep link), `--shadow-paper-xs-soft` (`#6b6b6b`, the team agenda tile on its jersey-deep fill) and `--shadow-paper-xs-dim` (`2px 2px 0 0 rgb(0 0 0 / 0.45)`, an inactive organigram spotlight node).
- **Paper Hairline** `--shadow-paper-2xs` (`1px 1px 0 0 #0a0a0a`): the in-page section-nav chip, deliberately the quietest shadow on the site (§ Navigation).
- **Paper Print** `--shadow-paper-print` (`1.1mm 1.1mm 0 0 #0a0a0a`): the one print-sheet offset (the club book's frame stamp), in millimetres because the page is a physical sheet.
- **Paper Edge** `--shadow-paper-edge-end` (`1px 0 0 0 #d9d2bd`) / `--shadow-paper-edge-start` (`-1px 0 0 0 #d9d2bd`): a hard 1px line down the cut edge of the pinned columns of `<StandingsTable>` (the right edge of `Ploeg`, the left edge of `Ptn`), shown only once the table overflows. It replaced a 4px blurred shadow.
- **Paper Accent** `--shadow-paper-accent-start` (`inset 3px 0 0 0 #007c46`): the rule down the left edge of the highlighted standings row.
- **Paper Underline** `--shadow-paper-underline-win` / `--shadow-paper-underline-draw` / `--shadow-paper-underline-loss` (`inset 0 -9px 0 0` in jersey-deep, ink-muted or alert, each mixed 34% / 34% / 38% into cream) and their siblings `--shadow-paper-underline-win-dark` / `--shadow-paper-underline-draw-dark` / `--shadow-paper-underline-loss-dark` (each mixed 55% into jersey-deep-dark): the 9px band under a settled match's score, one token per ground and outcome. Cream is the ground of `<TeamAgendaRow>` (including its `featured` jersey-deep card, which keeps the cream-mixed tint), `<CalendarAgenda>` and `<MatchStripView>` by day; `-dark` is the match-day ground of `<MatchStripView>`, where the tint is mixed toward the ground so it still sets off cream text. `OUTCOME_UNDERLINE` in `lib/utils/match-display.ts` maps ground and outcome to the token.

A ring is not a shadow token: a halo that masks a line behind a marker is `ring-*`, and a selection drawn inside a cell is `inset-ring-*` (`<CalendarMonth>`'s selected day, the timeline bullet). Both are a `0` blur by construction.

### Named Rules

**The No Blur Rule.** Nothing in this system blurs: every shadow has a blur radius of `0`, and no element carries a `blur-*`, `backdrop-blur-*` or `drop-shadow-*` utility. A blur is from a different design language and does not belong here — no exceptions, including "just a subtle one". ESLint `kcvv/no-blur` fails a class string that holds one, `inset-shadow-*` and `text-shadow-*` included, and `globals.css` resets the stock `--blur-*`, `--drop-shadow-*`, `--inset-shadow-*` and `--text-shadow-*` namespaces to `initial` (it reads class strings, not inline styles: the `/share` tool's "Affiche wazig" look still blurs a flyer with an inline `blur(16px)` filter in `share/looks/look-parts.tsx`), and `test/lint/design-class-rules.test.ts` fails a `--shadow-paper-*` token whose blur radius is not `0` (#4002). The two old blurs went in the same change: `<StandingsTable>`'s pinned-column shadows (blur `4px`, now the Paper Edge line) and `<YouthBackdrop>`'s `blur-[2px]` photo (now sharp).

**The Press-Down Rule.** Interactive paper does not rise on hover; it presses. The surface translates `+4px, +4px` (buttons and cards — Tailwind's `translate-x-1`/`translate-y-1`, `PRESS_DOWN_CLASSES`) or `+1px/+2px` (fields) and its shadow collapses to `none`, so it appears pushed flat against the page. The translate is gated behind `motion-safe:`; the shadow collapse is not, so reduced-motion users keep the affordance. **One named exception:** the in-page section-nav chip (`<SectionNavChip>`, § Navigation) never presses — no translate, no shadow collapse, at rest or active — because it is chrome rather than the content-you-operate register the press-down exists for. It is deliberately quieter than `<FilterTabs>`'s chip, which keeps the full press-down. [#2478](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2478).

**The Press-Down Overflow Rule.** A press-down consumer that is full-bleed or flush to a container edge (its translating box spans the full page width, so the container's own gutters live _inside_ it and can't absorb the shift) can push the page into a horizontal scrollbar on hover — a translated box still counts toward `scrollWidth` even though nothing looks different at rest. The fix is a **page-level** guard rather than a per-consumer one: `apps/web/src/app/root-document.tsx` carries `overflow-x-clip` on **both** `<html>` and `<body>` — both are required, dropping either one reopens the bug (verified live; Chromium's overflow-propagation between body and the viewport means a clip on only one of the two does not actually stop the page from scrolling). The permanent class must stay `clip`, never `hidden`: `hidden` creates a scroll container that the sticky `<SiteHeader>` positions against, which breaks it (a temporary inline lock on `<html>` while an overlay is open is a different thing — see The Scroll Lock Rule below). A new full-bleed press-down consumer does **not** need its own local `overflow-x-clip` — the page-level guard already covers it by construction, since `<html>`+`<body>` is the outermost box and a clip nested inside it cannot catch anything they miss. **But retiring an existing local clip is a visual change, not a no-op cleanup, and it is not judged on `scrollWidth`.** Under `clip` that number stays inflated whether or not anything is actually reachable (see `root-document.tsx`'s guard comment). E2E asserts no geometry, so the class pair is held by `design-rules.test.ts` (R144) and the scroll is a `play`: the `HoverOpensNoSidewaysScroll*` stories of `EditorialHero` hover the hero and scroll sideways for real, and `SiteHeader`'s `StaysPinnedWhileTheLongPageScrolls` keeps the sticky header pinned. Judge it on the rendered pixels instead, and review the baselines that move. `TeamHero.tsx` carried a clip from #1950, retired in #2920 — and it was **not** dead weight: it was slicing its own `<TapedFigure>`'s offset shadow. All nine TeamHero baselines moved; the rightmost drawn pixel went 7px further right and still stops 9px inside the canvas at every viewport, so nothing reaches the edge to scroll to. **Note which overflow is in play.** This rule's guard is about _hover_ overflow — a press-down consumer translating +4px, present only while pointed at. #1950's clip answered a different class: a `rotation`-tilted `<TapedCard>` whose offset shadow overflows **at rest**, with no press-down anywhere in the component (`<TapedFigure>` passes no `interactive`, so `TapedCard` applies no press classes). The page-level guard covers both, but only the static case shows up in a screenshot. [#2912](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2912). `apps/web/test/design/design-rules.test.ts` reads `root-document.tsx` and fails an `<html>` or `<body>` without `overflow-x-clip`, or with `overflow-x-hidden` (R144).

**The Scroll Lock Rule.** An overlay that freezes the page behind it (`<NavTakeover>`) sets `overflow: hidden` inline on `<html>`, never on `<body>` (#4036). `<html>` carries the permanent `overflow-x-clip` (The Press-Down Overflow Rule), so its overflow is not `visible` and `<body>`'s value is never propagated to the viewport: a body lock only turned `<body>` into a scroll container and the page behind the open menu kept scrolling. `hidden` on `<html>` is the root's own overflow, so it reaches the viewport and makes no scroll container for the sticky `<SiteHeader>`. The lock also reserves the page scrollbar's width as `padding-right` on `<html>` (`window.innerWidth - clientWidth`, `0` with overlay scrollbars), because dropping a classic scrollbar widens the page ~15px and shifts everything sideways on open and back on close. Both inline values are restored on close, which hands the axis back to the class's `clip`. A lock is judged by a real wheel, never by `window.scrollBy` (programmatic scroll ignores `overflow: hidden`): `SiteHeader`'s `ScrollLockWhileMenuOpen` story drives one.

**The Complete Vocabulary Rule.** The 25 tokens above are the entire shadow system of a class string — there is nothing else to reach for. A shadow is a named token: ESLint `kcvv/no-arbitrary-shadow` fails a class string that holds a `shadow-[...]` other than one `var(--shadow-<name>)`, a `shadow-(...)` other than `shadow-(--shadow-<name>)`, or a `[box-shadow:...]`, with no allow list and no old class-string site (#4002). **What the rule does not read is an inline `style={{ boxShadow }}`.** One group of literals remains, the `/share` tool's looks and the OG card, which render an exported image and keep a few soft shadows (see The No Blur Rule): `components/share/looks/`, `components/share/shared/ShareElements.tsx` and `lib/og/share-card.tsx`. The win, draw and loss underlines are inline too (`CalendarAgenda`, `MatchStripView` and `TeamAgendaRow` set `style={{ boxShadow }}`), but the value is a `--shadow-paper-underline-*` token and `lib/utils/match-display.ts` holds no literal shadow (#4071). A surface that needs a new offset or colour gets a new `--shadow-paper-*` token in `globals.css` **and** a line in the vocabulary above; `test/lint/design-class-rules.test.ts` fails a token this section does not name and a count that is not the real one. The pre-redesign blurred family (`--shadow-sm`, `--shadow-DEFAULT`, `--shadow-md`, `--shadow-lg`, `--shadow-card-hover`, `--shadow-input`, `--shadow-input-focus`, `--shadow-soft`) and the orphaned asymmetric pair (`--shadow-photo-tape`, `--shadow-photo-tape-lift`) were removed from `globals.css`; all ten had zero consumers. Adding a blurred token back is a change to the design language, not a convenience.

## Motion

Motion here is **functional, not decorative**. Every duration answers exactly one of three jobs, every curve that starts on demand is the same curve, and a loop exists to say exactly one thing: the system is busy. Nothing spins, sweeps or breathes without meaning it — and nothing waits without picking the one device built for the kind of wait it is.

### Motion Vocabulary

- **Chrome** (`150ms`, `var(--ease-out)`): colour and border changes — nav links, chips, text links, filter bars.
- **The Press** (`300ms`, `var(--ease-out)`): the press-down on cards and buttons, and the travel of a tapped list item into its detail page (#3397, #3405: a fixture row grows into the match hero, a news card's cover into the article's cover, a squad card's photo into the player's — only the photo or the row moves, never titles or text. `useTravel` names the tapped source, `<TravelDestination>` the detail end, `globals.css` cuts the rest of the page; under `prefers-reduced-motion: reduce` no name is set and the page cuts, and back is always a cut).
- **Arrival** (`500ms`, `var(--ease-out)`): anything entering the screen — scroll reveals, and a height change (below).
- **The Curve** (`cubic-bezier(0, 0, 0.58, 1)`): the plain CSS `ease-out`.
- **The Scarf**: the barber-pole spinner (`<Spinner variant="primary">`). Search only.
- **The Dots**: the compact three-dot pulse (`<Spinner variant="compact">`). Any in-flight request that isn't search, and a tap waiting on a navigation (`<LinkPendingDots />` on the tapped link, shown after `150ms`).
- **The Skeleton Pulse**: `motion-safe:animate-pulse` bars. A page arriving.

### Named Rules

**The Three Speeds Rule.** Exactly three durations exist for an on-demand transition, one per job: `150ms` for chrome, `300ms` for the press, `500ms` for arrival. There is no fourth. `240ms` is not a speed — it folds into `300ms`. A loop is not on demand, so it does not draw from this scale; loop periods are answered under the Loop Rule below.

**The One Curve Rule.** Every motion that starts on demand uses `cubic-bezier(0, 0, 0.58, 1)` — the plain CSS `ease-out`. There is no second curve for interaction. This is **not** Tailwind's `ease-out`: Tailwind v4 ships `cubic-bezier(0, 0, 0.2, 1)`, a different, harder deceleration, so the `--ease-*` namespace is reset in `globals.css` and only this curve re-declared — otherwise the class name would lie about which curve it applies. `cubic-bezier(0.22, 1, 0.36, 1)` (easeOutQuint) is removed everywhere it appeared: it front-loads roughly 90% of its travel into the first quarter of the duration, which is what made every duration on a short press feel identical before this rule existed. The curve, not the duration, was the finding that produced this rule (#2508).

**The Loop Rule.** Only three things loop, and all three mean the same thing: the system is busy. The scarf, the dots and the skeleton pulse. Decoration does not loop — a new decorative loop is not banned outright, but it requires its own decision and is never a default. A loop that travels uses `linear`; a loop that breathes uses `ease-in-out`. These are raw CSS values written directly in the keyframes and animation rules, never Tailwind utilities — the project ships exactly one ease utility, `ease-out`; `--ease-in-out` is not re-declared, so `ease-in-out` as a class compiles to nothing. Two of the three loops breathe, and both stay on the compositor: the dots animate `opacity` and `transform`, the skeleton pulse `opacity` alone. A breathing loop animates nothing else — both properties are composited, so a hidden tab costs nothing and no separate "stop when hidden" rule is needed. The scarf is the exception, not a fourth member of that allow-list: it travels by animating `background-position`, a paint property, on the main thread, every frame. That is affordable only because the scarf has exactly two mounts (the `/zoeken` results region and the `/hulp` search popup, never both at once) and runs only for the duration of a search request in flight — bounded, not free. Each loop's period is its own choice, not the Three Speeds scale: the scarf runs `1.5s`, the dots `1.2s` (staggered `0.15s` / `0.3s` per dot), the pulse `2s`. A fourth loop picks its own period the same way; nothing here fixes one.

**The Waiting-Device Rule.** Three devices wait, and they are not interchangeable — each has exactly one home (a fourth waiting job, a tap on a link, is served by an existing one — below). A **page arriving** waits as a **skeleton**: its real opening, unshimmered, with `motion-safe:animate-pulse` bars where its data will be. A **request the visitor made** waits as **`<Spinner>`**: the compact dots inline — the scarf only in search. In search the scarf takes an empty slot (a first search, or the wait after a failed one); on a **re-search** (#3396, decided in #2500) the old list stays, dims to half opacity at the Chrome speed after the same `150ms` delay with `aria-busy` on its region, and the scarf floats over it, absolutely positioned so it adds no height. Arrival is an instant swap back to full opacity — no fade-in, no stagger — because typeahead replays the arrival on every pause and a list is scanned, not read in order. The `/hulp` search popup (`<HubSearch>`, #3399) follows the same answer: while its answer lane loads, the scarf takes the slot the answer will land in (the height of the skeleton row it replaces, so no more) and the member rows that already matched stay on screen and usable; on a re-search only the stale answers dim (member and literal hits already match the typed query) with `aria-busy` on the listbox, and the scarf floats over them after the same `150ms` delay, absolutely positioned. When the request was made from a **filter** (#3388, decided in #3380), the dots sit on the chip that made it (`150ms` delay, cream on the active chip) while the stale content dims to half opacity and carries `aria-busy`: still the same device, not a new job. A **tap waiting on a navigation** (#3386, decided in #2499) waits as the **compact dots on the tapped link** — the fourth job, served by an existing device: no top progress bar, no new loop. `useLinkStatus` reports the tap as pending, and the dots (`<LinkPendingDots />`) appear only after `150ms` (the Chrome speed, so a fast connection never sees them), inline after the label or in the corner of a whole-card link, where they never shift the layout. Under `prefers-reduced-motion: reduce` they still show, static — the Reduced-Motion Rule stops the loop, not the signal. Where a skeleton exists it takes over from the dots; the two never double up. The mobile menu stays open on a tap, with the dots on the tapped row, and closes when the new route arrives (a tap on the page you are already on closes it at once). **The convention: every internal `<Link>` carries `<LinkPendingDots />` as a child** — it must sit inside the `<Link>`, and links to an external URL or a same-page `#hash` are exempt because `useLinkStatus` never pends for them. No lint rule or test enforces it (decided at `/spec`); it is a convention reviewers check, so a new internal link adds the child itself. On a dark ground it takes `tone="light"` (cream dots; the default jersey-deep ones vanish there), and in a flex row that already has a `gap-*` it takes `spaced={false}`. The dots are a visual acknowledgement only — `aria-hidden`, so a screen reader neither renames the link nor hears a live region on every tap. Nothing else waits: a page that simply arrives made no request, so it has nothing to spin about.

**The Reduced-Motion Rule.** Under `prefers-reduced-motion: reduce`, every loop stops and everything that travels arrives instantly. **Colour and border transitions survive.** A colour fade is not motion and causes no vestibular problem; suppressing the 43 `transition-colors` uses on this site would make it read as broken for exactly the users this rule protects. It is the same split the Press-Down Rule already makes on one primitive — the translate gated behind `motion-safe:`, the shadow collapse not — stated here once for the whole system instead of once per primitive.

**The Height Rule.** A height change is Arrival: `500ms`, `var(--ease-out)` (#3396, decided in #2500 — the first height transition on the site). Content that appears above something already on screen grows from zero to its natural height, so what sits below slides down instead of jumping. CSS only, no measuring, spelled once in `<HeightGrow>` (`components/design-system/HeightGrow/HeightGrow.tsx`): a one-row grid whose row track transitions `grid-template-rows` between `0fr` and `1fr`. `grid-template-rows` rather than `interpolate-size: allow-keywords` + `height` because Safari has it, and because a transition runs both ways — `open` flips a wrapper that stays mounted, `enter` grows one on mount through `starting:` (a browser without it appears at once). The transition list names `grid-template-rows`: a bare `transition` would not animate it. **Height only** — the content is fully visible from the first frame, no opacity ramp. Grow only above content already on screen: the `/zoeken` "Slim antwoord" card and the `/hulp` search popup's answer-forward card (#3399; `bleed={false}` there, because the popup scrolls) grow when they land above rows that were already shown, appear at once when they arrive with those rows, and do not grow again when a newer answer replaces them. **A disclosure is the same rule both ways** (#3398, decided in #3381): a `/hulp` question's answer stays mounted inside a `<HeightGrow open>` (`bleed={false}`, `inert` while closed), so when one question opens as another closes, the closing answer shrinks while the opening one grows in the same transition and the tapped question glides up instead of jumping; a lone open or close takes the same path. Once the heights settle, if the tapped header ended up above the visible area (under the sticky bar, whose height is `scroll-padding-top` on `<html>`) it scrolls back to the top, smooth normally and instant under reduced motion, where the height change is also instant. The caret's `150ms` rotate stays Chrome. The clip has no vertical padding; content that paints outside its box brings its own (see `HeightGrow.tsx`). **Under `prefers-reduced-motion` the height change is instant** — it is travel — while the opacity dim beside it stays. No-result and failure states never get an entrance. Assert it on computed style (`transition-property`) in a story's `play`, because a visual-regression capture cannot see a broken transition.

**The Overlay Close Rule.** An overlay panel (`<NavTakeover>`, `<CalendarSubscribePanel>`, `<OrganigramExplorer>`) never unmounts to close (#3389, decided in #2497). It stays mounted and closed is `hidden` + `inert` + `opacity-0`, spelled once in `overlay-fade.ts`: an opacity fade at the Chrome speed (`150ms`, `var(--ease-out)`) with `display` in the transition list and `transition-discrete`, so the `display: none` that preflight's `[hidden]` rule writes lands after the fade. CSS only: no JS exit state and no `transitionend` listener, because under `motion-reduce:transition-none` no transition runs, the event never fires, and a panel waiting on it would stay stuck — there the close is instant. **This is a deliberate exception to the Reduced-Motion Rule above** (which keeps non-travel fades such as an opacity dim): a whole-screen panel fading out is treated as motion, and a transition that is simply absent is the one close that cannot leave a panel waiting on an event; decided in #2497. Focus returns and the scroll lock releases when the close **starts**, not after the fade (`inert` has already taken the panel out of the tab order and the accessibility tree). The close is the helper's; an entrance is opt-in per panel and only `<NavTakeover>` has one (#3392, decided in #2498): its own `starting:opacity-0` fades the menu in at the same `150ms`, `var(--ease-out)`, so its rows' text and the Word lid button arrive with the panel, and under `motion-reduce:transition-none` that fade is absent exactly like the close (the menu simply appears). The other panels open instantly. The menu's row rules draw in on top of that fade (The Sibling Stagger Rule, below). A browser without `allow-discrete` keeps the old hard cut.

**The Sibling Stagger Rule.** There is exactly one sanctioned stagger between siblings, and it is the mobile menu's row rules (#3392, decided in #2498, "the press"): when `<NavTakeover>` opens, the hairline under each row draws left to right (`scaleX(0)` → `scaleX(1)`, `transform-origin: left`, Arrival speed `500ms`, `var(--ease-out)`), each rule starting `30ms` after the one above it, and **no rule starts later than `270ms`**. The menu's row count is not fixed (7 fixed rows plus the senior teams from `buildMenuItems`), so a bigger menu shrinks the step to `270ms / (rows − 1)` — never the cap. CSS only, no TS: `<NavTakeover rowCount>` (required) sets `--rule-count` on its `<nav>`, each `<NavTakeoverItem index>` sets `--rule-index`, and the `::after` rule's `transition-delay` is `index × min(30ms, 270ms / max(count − 1, 1))`, so the 30 ms and the 270 ms are spelled once, in that class. **Decoration only — never the content:** a row's text and the Word lid button arrive with the panel's `150ms` fade and nothing else is animated on them — no opacity of their own, no `pointer-events` gate, tappable from the first frame; a stagger that put the last item's words behind the tap was the reason the cascade register lost. The rule is a `::after` (the row keeps its transparent `border-b`, so height and colour are unchanged), its start state is `starting:` (`@starting-style`, which fires when the panel comes back from `display: none`, so re-opening after the close fade has finished replays the draw; a re-open inside the 150 ms fade finds the rules still drawn and replays nothing), and the transition names `scale` — Tailwind v4's `scale-x-*` sets the CSS `scale` property, so a `transform` list would snap. The close does not reverse the draw: the rules keep their end state while the panel fades. Under `prefers-reduced-motion: reduce` the rules' transition is absent and they are simply drawn, and the panel's fade is absent too. A second sibling stagger needs its own decision.

**The Named Properties Rule.** A transition lists the properties that change; it never says `transition-all` (#2493). The press-down is `transition-[translate,box-shadow]` (`PRESS_DOWN_TRANSITION` in `press-down.ts`, the one place it is spelled) — `translate`, not `transform`, because Tailwind v4's `translate-x-*`/`translate-y-*` set the standalone CSS `translate` property, so a list naming `transform` would snap the press while only the shadow eased; only a CSS-variable `transform` (`<TapedCard>`) names `transform`. A colour-only toggle is `transition-colors`, and a state that also fades (a `disabled:opacity-*`, a tab's fill) adds exactly that property. `all` transitions whatever else changes, so a `grayscale` toggle or a background swap eases along unasked — and a `filter` transition is the most expensive thing in this vocabulary, so it is named (`transition-[filter]`, as `<SponsorTile>`'s logo does) wherever it is meant. Lint fails the literal; the duration and the curve are untouched by this rule.

**The List Row Fill Rule.** The canonical hover for interactive paper is the Press-Down Rule's translate-into-shadow, and that stays canonical everywhere except **list rows** — a full-width row in a vertical list of peers that carries no border-2/shadow frame of its own (the shared hairline between rows belongs to the list, not the row). Translating one such row reads as the list breaking apart, so a list row **fills instead of moving**: hover deepens its background toward an existing surface token (e.g. `cream-soft`, or the row's own tint one step darker), never a new one minted for this rule, and nothing about the row's box changes size or position — the resting state already reserves whatever the fill adds, so there is no shift to gate. This is a background-colour change, which the Motion Vocabulary already classes as **Chrome** (`150ms`, `var(--ease-out)`), not a fourth speed. **`focus-visible` gets the same fill as hover, plus an inset outline** (the `focus-ring-inset` utility, so the ring draws inside the row and can never clip a neighbour in this gap-free list) — the fill alone is easy to miss against a busy row, and a keyboard user is entitled to the identical cue a mouse user gets, not merely an equivalent one. Because it is colour, not translate, none of this is gated behind `motion-safe:` — the Reduced-Motion Rule above already keeps colour and border transitions everywhere, including here. A card — anything that carries its own `border-2` + shadow, however it is arranged or named in code — is never a candidate for this rule and keeps the press-down; this is a single scoped exception, not a second hover vocabulary. Built for `<CalendarAgenda>`'s `AgendaMatchRow`/`AgendaEventRow` (#2624) — the "labelled wall" agenda list, deliberately unbordered so a dense day reads as a list rather than a stack of cards. `<MatchStripView>`'s own flush row list ships this rule's outline half (`focus-ring-inset`) but not the fill half; its rows predate this rule. **The inset focus ring is the one exception to the global ring** (Buttons → Focus): the `focus-ring-inset` utility in `globals.css` (`outline-offset: -2px` on the global ring, colour still from `--focus-ring`, so it is right on any ground). It is the only inset spelling — a component never writes `focus-visible:outline-offset-*` (lint fails it) — and it applies wherever an outset ring would be clipped, paint over a neighbour, or land on the wrong ground:

- **Flush list rows** (this rule's own case): `<CalendarAgenda>`'s and `<MatchStripView>`'s rows (the match-day strip is a dark ground, so its rows ring warm), `<SearchRelated>`'s rows, and `<HubSearch>`'s result rows and answer-forward card (flush rows in a popup whose `overflow-y-auto` would clip an outset ring).
- **Gap-free cells and segments inside a `border-2`:** `<CalendarMonth>`'s day cells and `<CalendarSubscribePanel>`'s segmented side tabs. On a selected day the selection is an inset jersey-deep box-shadow and focus is an inset **ink** ring over it (`[--focus-ring:var(--color-ink)]` on the selected cell), so focus and selection read differently.
- **A link that covers a whole card:** `<NewsCard>`'s overlay link. An outset ring would be drawn on the page ground, not the card's; inset, it lands on the card and takes the card's ground colour.
- **Buttons inside a text-input shell** (`/zoeken`'s clear and submit): inset and jersey-deep, set by the `focus-ring-within` utility (which also draws the shell's own ring around the input), because the shell is `overflow-hidden`.

**The Namespace Rule.** A Tailwind v4 motion namespace this project does not reset is Tailwind's design, not this project's. `@theme` resets `--ease-*` and `--animate-*` to `initial`, then re-declares only what the rules above sanction: one curve, and `animate-pulse` alone among the loop utilities (`animate-bounce` and `animate-ping` generate nothing — both had zero consumers). `--default-transition-duration` and `--default-transition-timing-function` are not namespaces to reset — they are two singular keys, pinned rather than reset, to `150ms` and `var(--ease-out)`, so an author who forgets an explicit duration class still lands on a sanctioned value instead of Tailwind's own default. Scoped to motion: a token not declared under `--ease-*` or `--animate-*` in `globals.css` may not be used for interaction or loop timing. This is not yet a whole-system rule — `--shadow-*`, `--inset-shadow-*`, `--text-shadow-*`, `--drop-shadow-*`, `--blur-*` and `--radius-*` are reset to `initial` (Tailwind's blurred and rounded stock utilities generate nothing, in line with the No Blur and Sharp Corner Rules), but `--color-*` remains unreset and unowned (`bg-gray-100` / `text-slate-500` compile in tension with the No-Grey-UI Rule), and `--text-*` / `--leading-*` (#2490) and `--font-mono` (#2520) are named, owned and tracked elsewhere. Closing the rest of the namespace list is not this section's job.

## Shapes

**Everything rectangular is sharp.** Border radius is `0` on cards, buttons, inputs, selects, textareas, pills, badges, modals, images and bands. The only curve in the system is a true circle (`rounded-full`) for avatars, timeline bullets, spinner dots and score circles. There is no small-radius softening step, and there is no "just 2px" exception.

Borders vary by weight, and the pattern is a tendency rather than a strict switch. A `2px` ink border is this system's most common weight by far: it is what a shadow-casting **object** uses — a card, a button, a filter chip, and a form field — unless the object is a stamp, badge or small pill, which take `1.5px` instead. `2px` is also, more often than not, a plain divider or a loading-skeleton frame that carries no shadow at all. A quieter `1px` hairline — `border-paper-edge`, the alpha-ink steps `ink/10`–`ink/15`, or full-opacity `border-ink` left at its default weight — appears where a divider sits inside a surface that is already framed, and a second full-weight border would double the frame. Two further weights exist by design, not by drift: `1.5px` on stamps, badges and small pills, and a single `4px` accent rule on a left-hand highlight bar.

The ornament vocabulary is physical: **tape strips** (small solid rectangles anchored half-over a card edge at ±2°, ±4° or ±6°, an angle that follows the card's identity), **stamps** (rotated ~2°, mono uppercase, bordered and shadowed), **perforations** (a masked half-disc column with a dashed tear guide, on ticket-stub alerts), **striped seams** (45° two-tone SVG bands used as full-bleed section rules), and **highlighter strokes** (a hand-drawn SVG marker that sweeps left-to-right on hover behind inline links and heading accents).

Photographs get a newsprint treatment: a warm-tint filter (`sepia(0.06) saturate(0.94) hue-rotate(-4deg) contrast(1.02) brightness(1.01)`) plus a 4%-opacity SVG turbulence grain in multiply. They stay in colour.

**The Person-Photo Rule.** A photo _of a person_ additionally multiplies onto the cream it sits on — squad and staff cards, the player and staff detail heroes, the organigram card and its detail panel, and a pull-quote's subject avatar. Multiply erases **white**, so a studio cutout's matte disappears into the paper and the subject sits on the page rather than in a white box. It applies club-wide and without exception (#2901): `<PlayerCard>`'s `blendPhoto` prop survives as an escape hatch but has no production call site.

The cost is stated rather than hidden: multiply darkens a photo that fills its frame instead of erasing anything — measured at roughly **10%** mean luminance on a full-bleed fixture. That is accepted because club portraits are cutouts in practice, and one consistent rule beats a per-surface exception. Note that `imageUrl` resolves `photoUrl ?? psdImageUrl` — the _editorial_ upload wins — so this is a decision about the common case, not a guarantee about every image. Whichever surface renders the blend paints its own cream ground; it never reaches through a parent for one.

### Named Rules

**The Sharp Corner Rule.** If it is a rectangle, its radius is `0`. Circles are circles. There is nothing in between.

**The Tilt Scale Rule.** One site scale, two tiers, as tokens in `globals.css` (decided in [#3302](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3302), built in #3329). **Lean says where a card sits; tape says what the card is.** A card's lean follows its slot and draws from the **slight** tier, `--rotate-lean-a..d`: −1°, −0.5°, +0.5°, +1° (`<TapedCard rotation="a"…"d">`, and the per-slot `--taped-card-rotation` a `<TapedCardGrid>` sets). A tape strip's angle follows the card's identity and draws from the **bigger** tier, `--rotate-tape-a..f`: −6°, −4°, −2°, +2°, +4°, +6° (`<TapeStrip seed>` hashes a stable string, such as a title, a name or an id, into it, so the same card wears the same tape on every page). Neither tier contains 0, so a tilted thing never reads as flat by accident; flat is a separate, explicit `none`, and a strip with no `seed` and no pinned `rotation` is flat. The bigger tier never goes under 2° and never over 6° (−7° was too much), and a card with two strips tilts them in opposite directions at equal size (`a`↔`f`, `b`↔`e`, `c`↔`d`). The tape's inset (`--tape-left`) is placement, so it stays with the grid slot. No local pool survives: the youth directory and the related row adopted the slight tier (#3330), the old `--rotate-tape-polaroid-a/b` folded into the bigger tier, and rule 19 in `cross-page-consistency.test.ts` fails a component that declares a rotation pool or a tilt token of its own.

**The Shadow Needs Ink Rule.** Measured order-independently in `apps/web/src` product code (Storybook and tests excluded, since a demo wrapper is not a shipped surface, and counted per class attribute so Tailwind's arbitrary ordering — or a `cva()` variant split across a base class and a state class — can't hide a match): a `2px` ink border appears **163** times against a combined **96** for the three ways a `1px` hairline is drawn (`border-paper-edge` 32, alpha-ink `ink/10`–`ink/15` 10, full-opacity `border-ink` 54). `2px` ink is the more common weight, not the rarer one — the reverse of what an earlier draft of this rule stated, which counted only the literal adjacent string `border-2 border-ink` and so missed most real uses. The one direction that does hold, with one named exception: a shadow-casting surface takes `2px` ink, or `1.5px` on a stamp or badge. A chip-shaped _link_ is not a badge: it is `2px`, and every one of them is the same chip (`<UpLink>`, the organigram CTAs) — `border-2`, `px-3 py-2`, `text-label`, mono semibold uppercase, `shadow-paper-sm`, fill cream or warm. A leading `‹` goes up to the structural parent, a trailing `→` goes onward ([#3303](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3303), built in #3328). **The exception is the in-page section-nav chip** (`<SectionNavChip>`, § Navigation) — `border` (1px) with a 1px offset shadow, on purpose: it is deliberately quieter than every other shadow-casting object on the site, chrome rather than content, so it takes the chip's own lighter weight instead of the `1.5px` a badge-scale object would otherwise use. [#2478](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2478). The converse does not hold either way: a `2px` ink border does not imply a shadow. Of the 163, only 71 also carry a shadow token; the other 92 are shadowless dividers, mostly loading-skeleton frames and `border-t-2`/`border-b-2` section rules. So the test a reviewer can actually run is one-directional — **giving a surface a shadow means giving it `2px` ink (or `1.5px` on a small badge, or `1px` on the section-nav chip) underneath; the absence of a shadow says nothing about the border weight.**

`border-jersey-deep` (12 uses in product code, plus 2 opacity variants) still stays on the object side, never the hairline side — it marks an active filter chip, a hovered link, a focused tab, never a passive divider by convention. The visually darker `border-jersey-deep-dark` is a distinct token and appears only in Storybook, not in product code. An accent-hairline variant was rendered and rejected on the convention (C2): at the density a divider actually renders — a stacked list, a run of section rules — a line of green hairlines stops reading as individual separators and starts reading as a green section, which is exactly what the Rare Green Rule exists to prevent. What C2 rejected is the _rhythm_, not the colour: green fails when it repeats down a list, because repetition is what turns a line into a field. A single green rule under a heading that labels a group does not repeat and does not read as a wash. That is why `SiteFooter`'s three column headings and `HulpFinder`'s category header (`1.5px` / `2px` under a static label) sit inside the convention rather than against it — three headings labelling three different groups is not a run of rows. Decided on [#2689](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2689).

## Components

### Buttons

- **Shape:** sharp (`0` radius), solid `2px` ink border, hard offset shadow at all times.
- **Primary:** jersey-deep fill, cream text, `4px 4px 0 0` ink shadow. Padding 0.75rem / 2rem at the default size (0.5/1.5 small, 1/2.5 large).
- **Inverted:** cream fill, ink text, muted-ink shadow — for placement on dark surfaces.
- **Secondary:** cream-soft fill, ink text. **Ghost:** transparent, ink text, `ink/5` hover wash.
- **Hover:** the canonical press-down — `translate(4px, 4px)` with the shadow collapsing to none over 300ms, and for primary that is the whole hover. Primary is the only variant with no hover fill: it used to brighten 110%, but a filter-based relight necessarily lands off-token (it pushed jersey-deep to `#00884d`), so #2395 removed it rather than mint a hover green.
- **Focus:** the site-wide ring — a 2px outline at 2px offset, drawn once by a global `:focus-visible` rule in `globals.css`, never per component. On a light ground it is jersey-deep (4.69:1 on cream); ink was rejected because it is the colour of every border, so an ink ring reads as a thicker border instead of "you are here".
- **Dark ground:** a button on `ink`, `jersey-deep` or `jersey-deep-dark` gets a **warm** ring (7.30:1 on jersey-deep-dark, 11.88:1 on ink; a jersey-deep ring is 1.00:1 on jersey-deep and 2.30:1 on jersey-deep-dark). The ground — not the button — switches it, once, in `globals.css`: `:where(.bg-ink, .bg-jersey-deep, .bg-jersey-deep-dark) > *` sets the one CSS variable (`--focus-ring`) the global rule reads to warm, and `:where(.bg-cream, .bg-cream-soft, .bg-cream-deep) > *` sets it back to jersey-deep. The ring is drawn on the ground _around_ the element, so it is the surface the element is a child of that decides, never its own fill: a dark button on a cream page keeps jersey-deep, a cream card inside a dark band gets warm around itself, and deeper descendants inherit from the nearest ground. These are the same utilities the `::selection` inversion keys on — **a new band edits both lists**. No component names the ground for the ring. A ground that is not one of those utilities (a photo, a gradient, an arbitrary `bg-[…]`) sets `[--focus-ring:var(--color-warm)]` on itself; none exists today. `eslint.config.mjs` (`kcvv/no-per-component-focus-ring`) fails the build on an outline or ring utility under `focus-visible:`, `focus-within:`, `group-`/`peer-focus*:` or `has-[…]:`, on a `focus:` ring, and on `outline-hidden`, `outline-0` or `outline-none` under any prefix other than plain `focus:`; the one exception is the inset ring below.
- **The ring survives the press:** the ring is an `outline` on the button's own box, so it rides the press-down translate and the collapsed shadow does not touch it. A focused button that is also pressed keeps its ring.
- **Disabled:** 50% opacity, `not-allowed` cursor, and every hover effect neutralised back to the resting surface so the button visibly does not react.
- An optional trailing `→` glyph translates 4px right on group hover.

### Cards / Containers

- **Corner Style:** sharp (`0`).
- **Background:** cream, cream-soft, ink or jersey-deep — the text colour flips with the surface.
- **Border:** solid `2px` ink on every variant. On an ink card the border merges into the fill and the shadow alone defines the silhouette — which is why ink cards must use the muted shadow.
- **Shadow Strategy:** Paper Medium at rest by default; see Elevation.
- **Internal Padding:** 0.75rem / 1.25rem / 2rem, or none for flush-edge media cards.
- **Rotation:** optional, from the slight tier of the Tilt Scale Rule, applied as a CSS-variable transform so it composes with the press or tilt hover rather than fighting it.
- **Tape:** zero or more tape strips as children, so they translate with the card frame on press.

### Inputs / Fields

An eight-state machine shared identically by text input, select and textarea — the shadow encodes pressure (rest, compressed on hover, collapsed on focus); the border is full ink throughout, going alert on error and `ink/15` when disabled.

- **Style:** cream surface, sharp corners, `2px` ink border, resting Paper Small ink offset shadow. The same skin on every typed-value field — `<Input>`, `<Select>`, `<Textarea>`, the `/zoeken` shell, the `/hulp` hero box. Not a field, so outside this rule: the `/kalender` "+ voeg toe" team picker (a chip) and `<HubSearch variant="nav">` (section-nav chip weight).
- **Hover:** shadow compresses to `3px 3px` (Paper Small Hover), surface nudges 1px. The border is already full ink at rest, so it has nothing left to climb.
- **Filled** (text present, not focused): identical to rest — border `ink`, resting shadow.
- **Focus = press + ring:** shadow snaps to none and the surface settles 2px into the page — the deepest press in the system — and the site-wide focus ring (see Buttons) is drawn around it. The border is already full ink at rest, so focus changes nothing there. The `/zoeken` shell and the `/hulp` search box draw the ring around the whole shell (`focus-ring-within`), not around the input inside it; `/hulp` had no focus state before this.
- **Error:** border and shadow both switch to the alert pair; an `AlertBadge` renders below. Error survives focus: the border and shadow stay alert, and the ring stays **jersey-deep** — one job per colour, green says "you are here", red says "something is wrong".
- **Disabled:** `ink/15` border, cream-soft fill, 50% opacity, all motion frozen — deliberately still inside the paper vocabulary rather than shadowless.
- **Sizes:** 2rem / 2.5rem / 3rem tall with 0.75 / 1 / 1.25rem inline padding. Hints render in italic `ink/60` beneath.

### Chips / Labels

- **Mono Label:** the workhorse. Uppercase mono, 11px, tracking 0.08em, weight 500. Plain (inline, ink or cream) or as a solid pill in jersey, jersey-deep, ink or cream-soft.
- Pills are sharp-cornered with 0.5rem / 0.25rem padding. The `MonoLabel` jersey-deep pill (`pill-jersey-deep`) still uses pure white text, not cream — it was adopted when cream on the old `#008755` was the weaker pairing, and on today's darker green full cream would clear comfortably too, so the white is inherited rather than required. **#2421 left it as-is deliberately**: the variant renders across several surfaces (`EventHero`, `EditorialHubCard`, `StaffHero`, `StaffRoles`), so it stays the design-system owner's call rather than an audit's. `event-type-style.ts`'s `EVENT_TYPE_FILL` map is **not** a primitive — it's a feature map shared with one: its `Clubevent` value feeds `<FilterTabs>`'s selected-tab fill, a primitive's selected-state colour, so #2421 parked it there too. Its other, non-tab consumers (`TicketStub`'s tear-off badge, `CalendarMonth`/`CalendarWeek`'s day chips, `calendar-tags.tsx`) are white on jersey-deep for no reason of their own — they inherit the one shared map value — and are parked alongside the same `FilterTabs` decision rather than reconciled individually. The handful of **feature-component** white-on-jersey-deep sites that had their own, independent white (`TeamFlagship`, `TeamAgendaRow`, `FeaturedSponsorCard`, `QuestionCard`, `CalendarSubscribePanel`, `UpcomingMatchesClient`'s home badge, `EditorialHero`'s credit chip) were reconciled to cream in #2421. Fractional cream, however, is never the answer here: see The Whole-Cream Rule.

### Navigation

The global top-level bar (`<SiteHeader>`) and the sticky in-page section nav are two different registers, not one description stretched over both — see below for why they differ before assuming either applies to the other.

**Global top-level bar:**

- Uppercase mono, weight 600, tracking 0.08em, no underline. The **size** ramp is a fit constraint rather than a ramp step, and § Typography's **The Chrome Fits The Bar Rule** is its single home; the weight and tracking above stay here.
- Default ink; hover and active shift to jersey-deep, colour only, 150ms.
- The utility action carries a 1px ink border that recolours to jersey-deep on hover.
- **The nav is flat — no dropdowns.** Every top-level entry is a plain link. Mobile uses a full takeover drawer of the same flat list, not a squeezed menu.
- **The drawer's own item** (`<NavTakeoverItem>`, the mobile takeover's `ROW`) is not the top-level bar's register — it has no fit constraint (the drawer has no width limit, see the desktop-bar bound above) and sits on the ramp at `text-display-md`, `font-display italic font-bold`. On phones both steps sit at their clamp floors, `display-sm` at 20px and `display-md` at 24px, so the old flat 22px fell exactly halfway between them; a tie on the primary mobile nav goes to the bigger step (#2848, built by #3256). That halfway point holds only at the floors: `display-md` is fluid (`clamp(1.5rem, 1.143rem + 1.43vw, 2rem)`, 24px → 32px), so from roughly 400px wide up to `lg` the drawer item grows past the old flat 22px — about 29.3px at 768px. That growth is intended: the drawer has no width limit to protect.

#### In-page section navigation is the light chip, not the top-level bar's bare link

A sticky in-page section nav (`<TeamSectionNav>` on `/ploegen/[slug]`, `<OrganigramSectionNav>` on `/hulp`) is **chrome, not content** — quieter than both the top-level bar above and `<FilterTabs>`'s heavy chip, which a visitor actively operates. Its item, `<SectionNavChip>`, is one recipe consumed by both navs and both loading skeletons:

- `border` (1px), `bg-cream`, a 1px offset shadow at rest — never `<FilterTabs>`'s `border-2` + Paper Small shadow.
- Active fills `bg-jersey-deep text-cream`, `aria-current="location"`, **and drops the shadow entirely** — no press-down, at rest or active (the chip's one named exception to the Press-Down Rule and the Shadow Needs Ink Rule; see § Elevation & Depth and § Shapes).
- Filled by scroll-spy on every route: the fill means "the section being read right now", never "the one last clicked".
- The bar itself pins at `--sticky-header-h`, `bg-cream-deep`, `border-b-2`; a trailing slot (`<HubSearch variant="nav">` on `/hulp`) takes the chip's exact paper weight **and is never taller than the chip**, so the bar reads as one row of one kind of object. Both halves are load-bearing and only the first was kept until #2821: the slot matched the chip's 1px border and 1px shadow but sat at 41px against the chip's 33px, because it pairs 13px type with `py-2` where the chip pairs 11px with `py-1.5`. A trailing slot that outgrows the chip does not just read wrong — it makes the whole bar change height when it appears mid-scroll, which `useSectionNav` must then re-publish as `scroll-padding-top` and `useHashLandingCorrection` must correct an in-flight hash landing against. Since #3248 the slot matches the chip **by construction**: it stretches to the row's height (`self-stretch`, then `h-full`) and carries no vertical padding, so its type can grow to 16px on touch screens — iOS Safari zooms the page on any smaller field — without growing the bar. `SECTION_NAV_TRAILING_SLOT_CLASSES` in `section-nav.ts` holds the box's half, deliberately beside `SECTION_NAV_CHIP_BASE_CLASSES` rather than in the consumer, because the rule is a comparison between the two. The row does **not** wrap either: the slot carries `min-w-0` and squeezes instead, so a narrow viewport cannot push it onto a second line and take the bar from 52px to 106px.

Decided on [#2478](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2478), built by [#2584](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2584). This is a distinct, lighter weight beside `<FilterTabs>` — see § Chips / Labels — not a variant of it.

#### The top-level bar is exempt from the ≤4 working-memory limit

A persistent nav is **scanned, not memorised**. The reader is not holding nine options in working memory and choosing between them; they are sweeping a fixed bar for the one word they already came for, and it sits in the same place on every page. The ≤4 ceiling governs a decision point — a set of options presented once, weighed against each other, then gone. The top-level bar is not one, so a count alone is not a finding against it.

Two constraints do bite, and they are the ones to measure against:

1. **One-line fit at `lg` (1024px)** with the longest realistic labels. This is a hard limit — the row must never wrap. Senior nav labels come from Sanity team names, so the desktop row bounds each entry itself (`max-w-[14ch] truncate`, exact because every nav label is mono) rather than trusting whatever an editor types. The bound lives at the desktop render site on purpose: the mobile drawer has no width constraint, and truncating the label string instead would chop the drawer too and put the ellipsis into the link's accessible name.
2. **Glance-scannability for any transient panel.** This is what the ≤4 rubric was reaching for, and it is the constraint to apply if a panel is ever proposed again — it governs panels, not the persistent bar.

Decided on [#2409](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2409), built by [#2415](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2415). The four dropdowns were **deleted rather than regrouped**, because each destination page already indexes its own children better than a transient panel can — `<ClubEditorialHub>` on `/club`, `<YouthDirectory>` on `/jeugd`, in-page section anchors on `/ploegen/[slug]`. `nav-reachability.test.ts` is the standing guard on that claim.

The footer is a second, intent-based organisation of the same site and is **not** required to mirror the nav. The rule binding them: **every top-level nav destination appears somewhere in the footer as that same href**; the footer may hold more. One alias is supported, and only one — a `/ploegen/<slug>` team entry is covered by the footer's `/ploegen` index, because a per-team footer link would grow with the roster. Anything else must match exactly: a general "same branch of the route tree" rule reads well but cannot fail where it matters, since `/club` would then count as covered by an unrelated `/club/*` CTA in another column. Enforced by `footerLinks.test.ts`.

### Tables

**The One Table Skin Rule (#2476/#2582).** There is one register for a table, the quiet one, on cream: `font-mono text-xs` throughout, `border-b-2 border-ink` under the header row, `border-b border-paper-edge` between body rows, uppercase tracked headers at `font-normal` weight (never the UA-default bold a bare `<th>` inherits when nothing else says otherwise), no frame, no zebra, no dotted dividers. A `<caption>` takes the kicker register — `font-mono`, `text-label`, `font-medium`, uppercase, `text-ink-muted`, left-aligned, `pb-2` below it — identically wherever it appears (`text-label`'s own lh 1 needs no `leading-none` beside it, #2667).

Exactly two call sites, and the recipe is a literal class string at each rather than a shared component or prop, per the Manila Rule's precedent: one styles arbitrary injected HTML through `<HtmlTableBlock>`'s arbitrary-variant selectors, the other styles known JSX columns directly in `<StandingsTable>` — there is no shared class string to extract, only a shared set of property _values_ to keep in sync by hand.

What varies between them is not the skin but the **anchoring**: `<StandingsTable>` is typed, so it knows which columns are the identifying ones and pins them (#2476 rule 3); `<HtmlTableBlock>` renders an editor's arbitrary columns and anchors none. A typed table may also align its known first/last columns against the table's own edges with extra padding on those two cells — an authored table, not knowing which column is which, does not attempt it and keeps uniform `px-2 py-2` cell padding throughout instead. Both are deliberate, named exceptions to a shared base, not drift.

### Stamp Badge

A rotated, content-bearing paper stamp that pins over the edge of a card — 14px above the parent, 36px in from its anchoring side, rotated ~2°. Uppercase mono 11px bold at 0.08em tracking, `1.5px` ink border, Paper Small shadow, in jersey-deep, ink or alert tone. Distinct from a tape strip: the stamp carries text, the tape is purely graphic.

### Striped Seam

A full-bleed 45° two-tone stripe band (12 / 18 / 24 / 28px tall) rendered as an SVG pattern, used as a section rule. Four pairs: ink-cream (default, high contrast), jersey-cream, jersey-tonal-dark, and cream-jersey-deep. The seam carries two meanings, and both belong to it. **One seam between two blocks** says "the page continues, new subject". **A flipped pair around a block** — the angle flips so the top and bottom seams lean toward each other — "tapes" the section as a discrete package: it ends. No second edge device is needed for either (D3b / T7, decision-sheet §8, #2625).

## The Imageless Card

**A card without a photo shows its own subject's artefact, not a generic texture.** A person (player or staff) takes the jersey-illustration figure; a team takes the shirt; a club (an opponent) takes its crest, contained on `bg-cream-soft`. Two subject kinds have nothing to depict. A document (an article, a page, a gallery, an event) gets the 135° jersey-deep hatch. A nav tile — a destination, not a document, e.g. the pinned nav cards on `/jeugd` — gets the flat `bg-jersey-deep` panel with its Phosphor-fill glyph instead (#2965; see "No Filler Photo, Ever Rule" below): the difference from the hatch is that a nav tile's fallback graduates to a real photo the moment one exists, where a document's hatch never does. One helper, `getCardSubjectArtefact` (`apps/web/src/components/design-system/card-subject-artefact.tsx`), maps subject kind to artefact — nothing enforces that a call site uses it instead of hand-rolling its own no-photo treatment, so treat it as the offered path, not a guarantee. A card learns "render this instead of the hatch" via its `artefact` slot.

Decided on [#2462](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2462) (crest card), [#2472](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2472) (placeholder crest), amended by [#2485](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2485) (the non-playing figure), built by [#2574](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2574).

### Named Rules

**The Subject, Not The Route Rule.** The artefact follows the document the card was built from, never the page it happens to render on — `getCardSubjectArtefact` takes a subject, not a route or a page, as its only input, so the same player document resolves to the same jersey figure wherever a card is built from it. #2574 ships the primitive and the helper; it does not wire any production call site to pass a subject through yet — the divergence this makes it possible to close (the same player reading as a photo card in the squad grid and a meaningless hatch in a related-content row) is a documented open item, not a closed one. Read the shipping PR before assuming a card anywhere renders an artefact today.

**The Player Draws One Figure Rule.** A player's `<JerseyIllustration>` seed is built through `playerFigureSeed`, never a free-form string (the one exception on the allow list of `kcvv/no-free-jersey-seed` is the `JerseyIllustration.vocabulary` story, which shows seeds that are not a player's) — the same identity resolver `<SquadGrid>`'s `<PlayerCard>` and `<PlayerHero>` already use, so a given player draws the same figure wherever the illustration renders them, today and if the seed derivation ever changes.

**The Document Has Nothing To Show Rule.** A document is one of two subject kinds with no artefact, and that is not a gap — there is no illustration for "a piece of writing". The hatch is correct for exactly this case, which is why it stays `<NewsCard>`'s own default rather than becoming a fifth artefact. (The other artefact-less kind, a nav tile, is the "No Filler Photo, Ever Rule" below — it falls back to the flat green panel + glyph, never the hatch, because a destination isn't a document either.)

**The Person Resolves One Level Finer Rule (#2485).** "Person → jersey illustration" is one level too coarse: a player document takes the jersey, a staff document takes a coat off the same figure — same head, torso and shoulder bumps; only the garment-front lines (collar + shirt pattern vs. lapels/placket/notch ticks) and the two-pass palette (inverted: ink underprint, jersey-deep overprint) change. The key is always the document type, never the route and never role text — a role string is missing or generic (`"Staf"`) for most of the site's imageless staff cards, so it cannot carry this decision.

**The Contained, Never Covered Rule.** A crest is `object-contain` at every size, including this artefact's ~121px card scale (measured on a 288px card, #2462) — never `object-cover`, which would crop a square transparent logo the way #2462's own worked example predicted. The team shirt is likewise sized to sit inside its slot rather than fill it edge to edge. The person figure is the exception to "contained": `<JerseyIllustration variant="card">` fills its slot edge to edge on purpose, matching how it already renders in `<SquadGrid>`'s `<PlayerCard>` and in `<PlayerHero>` — this rule governs the crest and the shirt, not every artefact uniformly.

**The Slot Keeps Its Ratio Rule.** The artefact fills the card's existing image region; it never switches that region to a different aspect ratio per subject kind. This is what keeps a slider's cards sharing a top edge — the one thing the rejected "go typographic" candidate at #2462 gave away.

**The Placeholder Crest Is Accepted, Unqualified Rule (#2472).** A club's logo — a real crest, PSD's generic grey-shield placeholder for an unknown club id, or (rarer) a real per-club URL that happens to decode to a fully transparent image — renders through the exact same path, at every scale, with **no detection of any kind**: no byte-hashing, no redirect-target check, no `?v=` sniffing, no deny-list. Judged on render, not on rate: neither failure mode reads as a defect at any measured size, so there is no threshold to defend and nothing to substitute it with. A missing or wrong crest is upstream data work in PSD, not a render-time concern — see `getCardSubjectArtefact`'s docblock for the six ways a detector was tried and found insufficient.

**No Filler Photo, Ever Rule (#2965).** This is the render-time Writer Rule applied to imagery, for the second artefact-less subject kind, the nav tile (see The Document Has Nothing To Show Rule, above). The recipe lives on the primitive, not per-consumer: any `<EditorialHubCard variant="nav">` that receives an `imageUrl` prop shows the photo; omit it (the default) and the card keeps the flat `bg-jersey-deep` + 40px glyph, unchanged — never by switching a call site to `variant="news"` instead. A generic stand-in photo is never substituted for a missing one — a photo on "Blessure of medisch attest?" would read worse than an honest icon, the same trap the Phase 4.5 typographic cards fell into ("they don't shine at all"). Present renders the photo at 16:9 with the same newsprint treatment every cover photo gets (see above), behind a flat `jersey-deep-dark/62` scrim, with the pill and glyph on top. The scrim is deliberately flat, not `--gradient-jersey-deep-overlay` — the mock specified a flat tone for this tile, so that gradient token stays unclaimed by any shipped photographic surface rather than overridden by this one; the next jersey-deep photo surface should read this note before picking one or the other. The photo is decorative (`alt=""`) — see § What an Image Says for why a cover under its own labelled link needs none. On `/jeugd`, the hardcoded `NAV_CARDS` fallback points `image` at `apps/web/public/images/jeugd/` — chrome, not editorial content, so an editor deleting an article can't break a nav tile — while a Sanity-authored nav card (`editorialCards`) carries its own `image` field through the CMS instead.

## What an Image Says

**An image says only what the page does not already say.** If the subject is named in the same section — a card's own title, a figure's own caption, an opening's own `<h1>` — the image is decorative and says nothing. Where nothing else names it, the image carries the whole burden.

This is not only a screen-reader rule. The usage scene is a phone held in daylight on the sideline, possibly on a weak connection; on a weak connection the alt text **is** the page.

Decided on [#2548](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2548), built by [#2559](https://github.com/soniCaH/www.kcvvelewijt.be/issues/2559).

### Named Rules

**The Section Radius Rule.** An image describes at a radius of one section — not the control, and not the page. A card's title silences its own image; an `<h1>` silences its opening's photograph; a caption silences its own figure. A page-level heading does **not** silence a run of distinct photographs, which is the whole difference between one article hero and fifty-five gallery photos.

**The Slot, Not The Tag Rule.** The unit is the image slot, so whatever fills it answers to the same rule: `alt` on a photo, `aria-label` on an artefact fallback, and anything carrying `role="img"`. A slot's two branches do not get two different verdicts.

**The Silent Artefact Rule.** An artefact is not a likeness, so it never speaks — it is `aria-hidden` even where the rule would otherwise let it talk. The jersey illustration is the same drawing for all 294 players and a monogram is two letters; neither identifies anybody. `<JerseyShirt>`, `<SubjectAvatar>` and `<SubjectAvatarCluster>` are all silent, and none of them takes an accessible-name prop (`apps/web/test/design/design-rules.test.ts` fails an `aria-label`, `alt` or `title` on one of the three, and a name prop in their own source, R145).

**The Either-Or Rule.** A figure with a caption needs no alt; a figure without one carries everything the caption would have said. Look for the same shape elsewhere: a sponsor tile renders a logo _with_ an alt **or** a visible wordmark, never both — which is why `formatSponsorAlt` survives, since when the logo paints, the alt is the only naming on the tile.

**The Alone Image Rule.** An image with nothing else on the page to name it says its position and extent — `Foto 12 van 55` — never the collection, which the `<h1>` already named in the same section.

**Authored alt is an override, never a prerequisite.** The derived rule has to be correct on the day it ships with zero authored alts anywhere. No cover image _gains_ an alt field: a cover is structurally incapable of being alone (hero under its own `<h1>`, card under its own title, related row under its own link text), and an optional field that is correct when empty invites a half-filled state. If a cover ever needs to speak, the in-body image slot already exists for it. The one pre-existing exception — the event cover's `alt` — no longer reaches the page; it survives only as the social-share card's description, and its Studio help text says so.

## Failure & Emptiness

**The Silence Is An Answer Rule (#2470/#2580).** A client-initiated failure — a search, a submit, a copy-to-clipboard — gets a visible notice only when nothing else already recovers the visitor's intent. The test: does anything else on screen still let the visitor finish what they were doing? If yes, render nothing; the silence **is** the answer, not a gap to fill. Four sites are ratified under this test, by name, and stay silent on purpose: `/hulp`'s `HubSearch` (falls back to keyword search — the PRD floor, #2057 decision 7o8), `/zoeken`'s semantic augment (`useSemanticAugment` — the lexical results below still serve), `/nieuws/[slug]`'s `navigator.share` rejection (`ArticleMetadata` — a dismissed share sheet is not a failure, and the sibling Facebook link is the explicit alternative), and `/zoeken`'s own failed lexical search when the semantic lane already answered (`SearchInterface` — a high-confidence "Slim antwoord" card recovers the visitor's intent, so the failure is suppressed but still counted via a `search_failed` analytics event, #2824). A fifth site follows the same test, not the shape of these four.

Where a notice is warranted, two more splits apply. **The tier follows the scope of the loss** — the whole surface gone (`<EmptyState tier="surface">`, e.g. `/zoeken`'s failed search) or one slot gone with the page around it intact (`<EmptyState tier="slot" reason="unavailable">`, e.g. a submit or a clipboard copy) — the same split `<EmptyState>`'s two tiers already draw for emptiness, so the visitor learns the register once. **An action appears only where the control it replaced is hidden** — a retry is a substitution, never an addition; a control that still works beside the notice (a submit button, a copy button, a populated search field) means no second control is added.

## Do's and Don'ts

### Do:

- **Do** set every rectangle's border radius to `0` and reserve curves for true circles.
- **Do** give a shadow-casting surface a `2px` ink border, or `1.5px` on a stamp or badge — never a `1px` hairline underneath a shadow, except the in-page section-nav chip, which is deliberately `1px`/`1px` (chrome, not content). A shadowless divider may still be `2px` ink; the implication runs one way only.
- **Do** use hard offset shadows with `0` blur, in exactly the 25 documented tokens.
- **Do** press interactive surfaces into their shadow on hover (`translate(4px, 4px)` + `shadow-none`), gating only the translate behind `motion-safe:` — except the in-page section-nav chip, which never presses at all.
- **Do** pick the right green: `jersey` decorative only, `jersey-deep` for anything carrying text (headings, CTAs, inline prose links), `jersey-bright` for green text on ink.
- **Do** reach for an existing primitive — taped card, ticket stub, mono label, editorial heading, tape strip, stamp badge, striped seam — before writing new markup.
- **Do** route every page through the three container widths (680 / 1040 / 1280).
- **Do** keep photographs in colour with the newsprint warm-tint; greyscale-to-colour-on-hover belongs to sponsor logos alone — except on `/sponsors` itself, see the Don't below, and except the facts of a past `EventDetailBlock` card, which are greyscaled by lock (`docs/design/mockups/go-live-art3-event-hero-strip/locked.md`).
- **Do** author heading emphasis as a Portable Text `accent` decorator, one emphasis per heading.
- **Do** use Phosphor Fill icons from the single icon source.
- **Do** give an image `alt=""` when its own section already names it, and describe the moment when nothing else does.
- **Do** reach for `getCardSubjectArtefact` before hand-rolling a no-photo treatment for a new card — a fifth artefact or a second mapping is exactly the drift #2462 closed.

### Don't:

- **Don't** introduce a blurred shadow, a gradient fill, or a glassmorphic surface — those are the SaaS anti-reference.
- **Don't** reintroduce a blurred shadow token. The pre-redesign family and the orphaned `--shadow-photo-tape*` pair were deleted from `globals.css`; re-adding one changes the design language.
- **Don't** put a radius on a loading skeleton. A skeleton must match the sharp shape of what it stands in for — 44 stray `rounded` / `rounded-sm` classes were removed from eight skeleton files for exactly this reason.
- **Don't** set `jersey` (`#4acf52`) as a text colour, and don't put it on cream.
- **Don't** draw a green divider **between repeating rows** — a list, a table, a run of section rules. Rendered and rejected (C2): at that density a line of green hairlines reads as a green section, which the Rare Green Rule forbids. A green hairline **under a heading that labels a group** is allowed and already ships (`SiteFooter`, `HulpFinder`): it marks one boundary, not a rhythm. The test is repetition — if a reader would see two of them stacked, it is green on a run and it is wrong.
- **Don't** wrap a striped seam or a coloured band in a max-width container.
- **Don't** add a cut, torn or trimmed band edge. Rendered and rejected (D3b / T7, decision-sheet §8, #2625): the striped seam already carries both meanings — one seam says "the page continues", a flipped pair tapes the section as a discrete package — so an edge would be a second device for a job that is taken.
- **Don't** invent a container width outside 680 / 1040 / 1280 (chrome's 1440 is header and footer only).
- **Don't** pin a Display-size heading's italic accent to a heavy weight — Freight Big Pro has no 900 italic.
- **Don't** add a new typeface. Freight Sans Pro, Freight Display Pro, Freight Big Pro and IBM Plex Mono are the whole set (`apps/web/test/design/design-rules.test.ts` fails a face outside them in `globals.css`, the share-card stacks and the Storybook font CSS, a `next/font` loader other than `IBM_Plex_Mono`, and a font package, R146).
- **Don't** build a 16px semibold sans "section label" register between display serif and 11px mono.
- **Don't** reintroduce a neutral grey. `gray-100`, `foundation-gray-light` and the four `table-*` tokens have all been deleted; a section that needs to step down from the page gets `cream-soft`, not a grey.
- **Don't** rely on hover to reveal anything necessary — the primary usage scene is a phone, outdoors. Sponsor logos are the one exception: a logo is fully legible in greyscale, so the colour reveal is brand flavour rather than information. On `/sponsors`, where the logos are the content, they render in colour at rest.
- **Don't** use emoji as icons. Lint rule `kcvv/no-emoji` (`scripts/no-emoji-rule.mjs`, #4000, R73) fails an emoji in a string, template text or JSX text in every workspace, tests aside: the icon comes from the repo's icon set.
- **Don't** feed a heading, a card title or a caption back into the image beside it — a duplicated sentence spends the reader's attention twice for nothing.
- **Don't** give an artefact an accessible name. The jersey illustration and the monogram disc identify nobody, so they take `aria-hidden`, not a label.
- **Don't** add an alt field to a cover image. A cover is never alone, and an optional field that is correct when empty only invites a half-filled one.
- **Don't** try to tell a real crest apart from PSD's placeholder shield. No byte-hashing, no redirect-target check, no `?v=` sniffing, no deny-list — #2472 tried six variants of this and rejected all of them; a missing crest is upstream data work, not a render-time concern.

**A tool checks these** (ESLint in `apps/web`, rule ids in `eslint.config.mjs`, each proven on a bad sample in `test/lint/design-class-rules.test.ts`; an allow list is a named file list in the config, never a suppression): a radius other than `0` or a circle, `rounded-*` in a class and a non-zero `border-radius` in `globals.css` (`kcvv/no-rounded` and a test on the stylesheet); `jersey` as a text colour (`kcvv/no-text-jersey`); a hand-written `scroll-mt-*` (`kcvv/no-scroll-margin-target`); `ease-in`, `ease-in-out`, `ease-linear` and an `animate-*` other than `animate-pulse` and `animate-none` (`kcvv/no-off-curve-motion`); a hover lift (`kcvv/no-hover-lift`); greyscale outside `components/sponsors/` and the past `EventDetailBlock` card (`kcvv/no-grayscale`, whose allow list names both); an icon-library import outside `src/lib/icons.redesign.ts` (`kcvv/no-icon-library-import`); a `<table>` outside `<StandingsTable>` and `<HtmlTableBlock>` (`kcvv/no-table-element`); a black italic Freight Big Pro accent (`kcvv/no-black-italic-accent`); a free `<JerseyIllustration seed>` (`kcvv/no-free-jersey-seed`); a bare `opacity-0` with `group-hover:opacity-100` (`kcvv/no-bare-hover-reveal`); the soft status tints outside `<Alert>` (`kcvv/no-soft-tint`); the held-open frame copied by hand (`kcvv/no-hand-copied-held-open-frame`); `max-w-[1440px]` outside the chrome (`kcvv/no-chrome-width`); a gradient fill outside the three files of `<ScrollHint>` and `<IdentityBand>` (`kcvv/no-gradient-fill`); `✦` outside `<QASectionDivider>` and the search answer card (`kcvv/no-stray-sparkle`).
