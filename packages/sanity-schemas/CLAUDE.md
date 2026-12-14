# sanity-schemas Package

Shared Sanity schema definitions consumed by both `apps/studio` (production) and `apps/studio-staging`. See the root `.claude/CLAUDE.md` — **Sanity Studio — Dual Environment** section — for the authoritative dual-environment policy.

## Key Rule: Every Change Ships to Both Studios

Editing any file here updates **both** `apps/studio` and `apps/studio-staging` simultaneously. There is no per-studio schema override. If a schema change requires a data migration, the migration must run in both environments before merging.

## Structure

```text
src/
├── <schema>.ts          ← one file per document/object type, named like its type
├── preview/             ← previewSelect + prepare helpers (one file per schema that needs them)
├── validation/          ← custom Rule.custom() validators (one file per validator)
└── index.ts             ← barrel: named exports + schemaTypes array
```

## Scaffold From a Peer

Before writing a new schema, open the nearest peer schema and mirror its shape. Recommended reference for:

- **Document types**: `article.ts` — shows orderings, field groups, validation, hidden conditions
- **Object types embedded in arrays**: `subject.ts`, `transferFact.ts`
- **PSD-synced documents (readOnly fields)**: `player.ts`

One grep of `defineType` across the peers prevents the most common review flags.

## Field Naming Conventions

- `camelCase` for all field names (`publishedAt`, `articleType`, `firstName`): lint rule `kcvv/field-name-camel-case` (#3971) fails a `defineField({ name })` or an inline `fields: [{ name }]` entry whose string starts with anything but a lowercase letter or holds anything but letters and digits. It does not see a name built from a variable or template.
- Titles are sentence-cased (`"Article type"`, `"Published at"`)
- Boolean fields use affirmative names (`featured`, `archived`, `keeper`) with `initialValue` set where a sensible default exists
- Date/time fields: use `datetime` for moments, `date` for calendar dates (no time component)

### Image Field Semantic Prefixes

An image field name says what the picture is. Never `image`, `mainImage`, `picture` or `img`: lint rule `kcvv/no-generic-image-field` (#4001) fails those four names on a `type: 'image'` field in `defineField({ ... })` or an inline `fields: [{ ... }]` entry. The table shows examples:

| Prefix             | Role                                                               | Used in                                       |
| ------------------ | ------------------------------------------------------------------ | --------------------------------------------- |
| `coverImage`       | Editorial content image (article, event)                           | `article`, `event`                            |
| `heroImage`        | Generic page banner                                                | `page`                                        |
| `galleryImage`     | Gallery photo — array item carrying alt/caption/credit fields      | `photoGallery`                                |
| `teamImage`        | Team squad photo                                                   | `team`                                        |
| `logo`             | Brand mark                                                         | `sponsor`                                     |
| `photo`            | Person portrait                                                    | `staffMember`                                 |
| `psdImage`         | Rectangular player photo — synced from PSD, do not edit            | `player`                                      |
| `transparentImage` | Transparent-background player photo — synced from PSD, do not edit | `player`                                      |
| `ogImage`          | Open Graph image override (optional, on all document types)        | `article`, `event`, `page`, `team`, `sponsor` |
| `bannerImage`      | Homepage banner artwork, shown uncropped                           | `banner`                                      |
| `backgroundImage`  | Background picture of a card                                       | `jeugdLandingPage` editorial cards            |
| `bodyImage`        | Picture in the body of an article or a page                        | `articleImage`                                |

## Validation Rules

- Every required field carries `validation: (r) => r.required().error('Verplicht. …')`: lint rule `kcvv/required-needs-message` (#4000) fails a `required()` chain with no `.error(...)` and no `.warning(...)`. A `.warning(...)` is the same required rule that only warns (an alt text an editor may skip); everything else blocks, so it carries an `.error(...)`. A `required()` next to `max`, `uri` or another constraint goes in an array of rules, so its message is not the message of the other constraint: `(r) => [r.required().error('Verplicht. …'), r.max(240)]`. The message is read in the same chain, not through a variable that holds the rule.
- Complex cross-field rules go in `src/validation/<name>.ts`, exported from `index.ts`, and imported where used
- A validator never changes anything. It may be async only to read the dataset (`context.getClient().fetch(...)`). Lint rule `kcvv/no-mutating-validator` (`eslint.config.mjs`, #3971) fails a write on a client (`.create(`, `.createOrReplace(`, `.createIfNotExists(`, `.patch(`, `.commit(`, `.delete(`, `.transaction(`, `.mutate(` on a `getClient(...)` call or a `client` / `*Client` name) and a raw `fetch(` (also `globalThis.fetch`, `window.fetch`, `self.fetch`). It reads every file of `src/validation/` in both Sanity packages, and the function handed to `.custom(...)` or given as `validation:` anywhere else in `src/` (inline validators in a schema file too). `Object.create(null)` and `set.delete(x)` pass; a client held in a variable with another name is not seen.

## Preview Blocks

- An inline `prepare` has at most 3 statements (ruled in #3959). A longer one moves, with its `select`, to `src/preview/<schema>-preview.ts` as `<schema>PreviewSelect` and `prepare<Schema>Preview`, exported by name from the barrel. Lint rule `kcvv/prepare-at-most-three-statements` (#4000) counts statements, not lines: a `prepare` that is one `return` of a tall object literal is one statement and stays inline (the card preview in `jeugdLandingPage.ts`).
- Simple previews (select only, or a `prepare` of up to 3 statements) can be inlined directly in `defineType`
- A preview icon is a component of `@sanity/icons` (`media: SparklesIcon`), never an emoji in the title: lint rule `kcvv/no-emoji` (#4000, R73) fails an emoji in any string of this package.

## Descriptions

- Write `description` for any field whose purpose or constraints aren't obvious from name + type
- Write descriptions in Dutch when they are editor-facing UI copy; write in English for developer-facing intent

## Editor-UX Convention (Editor-UX Rework)

The editor-UX rework (`docs/prd/archive/2026/sanity-studio-editor-ux-rework.md`) gives every reworked document type three schema-side ingredients. The pattern shipped on `responsibility` (#1499/#1500) and `article` (#1501); copy from `responsibility.ts` when reworking a new type. There are **no** `withPlaceholder` / `sectionIntro` / `*-guidance.ts` abstractions — guidance lives entirely in inline `description` + `.error(...)` copy (lint rules `kcvv/no-guidance-abstraction` and `kcvv/no-guidance-file`, #3971, in both Sanity packages). (The always-visible guide panel is a separate, layered feature — see `packages/sanity-studio` `GuideFormInput` / `guideContent` (#2180, #2196) — not a schema concern.)

### 1. Field groups — one `default: true`

Declare `groups` on the document and assign every field a `group`. Exactly one group is `default: true` (`packages/sanity-studio/src/prose-rules.test.ts` reads every document type of `schemaTypes` and fails one with no groups, no default or two) — make it the tab the editor should land on first (often the one whose value drives `hidden:` conditions, e.g. `responsibility` defaults to `vraag`, `article` to `type`).

```typescript
groups: [
  {name: 'vraag', title: 'Vraag', default: true},
  {name: 'antwoord', title: 'Antwoord'},
  {name: 'meta', title: 'Meta'},
],
```

### 2. Teaching `description` — 1–3 Dutch sentences

Every field whose purpose isn't self-evident gets a Dutch `description` of **1–3 sentences** covering: **what** the field is, a **concrete example**, and the **public-site impact** of the choice. This is editor-facing UI copy, so it is always Dutch (English is for developer-facing intent only — see `Descriptions` above).

### 3. Teaching `.error(...)` on required rules

Every `Rule.required()` carries an `.error('…')` written to teach, not to scold: state that it's required **and why** / what breaks on the site without it. Start with `Verplicht.` and follow with the consequence. Lint rules `kcvv/required-needs-message` and `kcvv/error-starts-with-verplicht` (#4000) fail a `required()` with no message (an empty one counts as none), or whose last `.error(...)` text starts any other way (a string and the first chunk of a template are read). A rule holds one message and each `.error(...)` replaces it, so a constraint with its own message goes in its own rule of an array. A required rule that must not block (an optional alt text) says `.warning('…')` instead.

### Good / bad example pair

```typescript
// GOOD — group, teaching description (what + example + site impact), teaching error
defineField({
  name: "question",
  title: "Question",
  type: "string",
  group: "vraag",
  description:
    'De vraag in spreektaal, zoals een gebruiker hem zou typen (bijv. "heb een ongeval op training"). Lowercase, geen punt op het einde. Dit is de tekst die getoond wordt in zoekresultaten op de site.',
  validation: (Rule) =>
    Rule.required().error(
      "Verplicht. Zonder vraag verschijnt dit info-pad niet in zoekresultaten — gebruikers kunnen het dan niet vinden.",
    ),
});

// BAD — no group, no description, generic non-teaching error
defineField({
  name: "question",
  title: "Question",
  type: "string",
  validation: (Rule) => Rule.required(),
});
```

## Documents vs Objects

- `type: "document"` — top-level content a Studio user creates/manages directly (article, player, team, sponsor, event, page…)
- `type: "object"` — embedded value types used as array items or nested fields (subject, transferFact, eventFact…); never appear as standalone Studio documents

## Barrel Export Pattern (`index.ts`)

`index.ts` has two responsibilities:

1. **Named exports** — every schema, preview helper, validator, and type is exported by name so consumers can import selectively
2. **`schemaTypes` array** — the ordered array passed to `defineConfig({ schema: { types: schemaTypes } })` in both studios

When adding a new schema:

1. Add the named export at the top of `index.ts`
2. Add the import below the exports block
3. Append the schema to `schemaTypes`

Keep `schemaTypes` order stable — reordering changes Studio sidebar ordering for editors. `scripts/check-code-rules.test.mjs` fails a schema that is not exported by name or not in `schemaTypes`, and a `validation/` or `preview/` file that no name of is exported from the barrel (R174); it also fails a schema file that holds two `defineType` calls or exports its type under another name than its file, so `qaPair` lives in `qaPair.ts`, not in `qaBlock.ts` (R173).

## Migrations

Renaming or restructuring a field (not adding an optional one) needs a Sanity migration. See `apps/studio/CLAUDE.md` → Migrations (logic in `@kcvv/sanity-studio/migrations`, a facade in both studios).

**No `let`** — lint rule `kcvv/no-let` (`eslint.config.mjs`, #3717), tests included. A `let` + `try/catch` becomes a helper that returns; a counter becomes `reduce`/`map`; shared state in a test is a `const` holder object.

**No nested ternary** — lint rule `no-nested-ternary` (`eslint.config.mjs`, #3855), tests included. A multi-way choice becomes a small arrow helper whose `switch`/`if` chain returns, or a lookup object when every branch is a plain value; a single ternary inside a branch may stay.

**Arrow functions only** — write arrow functions. Lint (`eslint.config.mjs`, #3867) fails every `function` declaration, `export default function` included (core `func-style: ["error", "expression"]` plus a `kcvv/no-default-function` selector), tests included; it does not check function expressions such as `const f = function () {}`. A helper is `const name = () => …` and goes above its first use at module load (a `const` has no hoisting). A default export is `const Name = () => …;` then `export default Name;`. A generator is `const name = function* () { … }`; `Effect.gen(function* () { … })` is an expression and passes. Class and object methods are not declarations.

## No Duplication With Root CLAUDE.md

This file covers package-local concerns. For monorepo-wide conventions (TypeScript compiler setup, commit style, PR workflow, Turborepo tasks), see `.claude/CLAUDE.md`.
