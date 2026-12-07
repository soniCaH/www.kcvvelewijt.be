# sanity-studio Package

Studio UI layer consumed by both `apps/studio` (production) and `apps/studio-staging`. See the root `.claude/CLAUDE.md` — **Sanity Studio — Dual Environment** section — for the authoritative dual-environment policy.

## Boundary: sanity-studio vs sanity-schemas

| Concern                                                                     | Lives in                        |
| --------------------------------------------------------------------------- | ------------------------------- |
| Schema definitions (`defineType`, `defineField`)                            | `packages/sanity-schemas`       |
| Document Actions, custom inputs, structure builders, validators, migrations | `packages/sanity-studio` ← here |

Never put `defineType`/`defineField` calls in non-schema packages (lint rule `kcvv/no-define-schema-outside-schemas`, #3971, in this package's source; its tests build fixture types with them). Do not add Document Actions or general Studio UI React components to `packages/sanity-schemas`. Small schema preview helpers (e.g. the existing `organigramNode-preview` utility) may remain in `packages/sanity-schemas` until they are migrated here.

## Key Rule: Every Change Ships to Both Studios

Editing any file here updates **both** `apps/studio` and `apps/studio-staging` simultaneously. Within `packages/sanity-studio`, there is no per-studio UI override. If a UI change requires feature-flagging, it must be expressed in the component logic itself (e.g. conditional on document type or env var), not by forking the package.

## Structure

```text
src/
├── actions/          ← Document Action components + their pure helpers
├── inputs/           ← Custom input components + apply-* registration helpers
├── migrations/       ← One-off data migration scripts (run manually via CLI)
├── preview/          ← previewSelect + prepare helpers shared with sanity-schemas
├── structure/        ← Structure builder fragments (desk sidebar ordering)
├── templates/        ← LauncherTemplate manifests grouped per schema type
├── tools/            ← Studio Tools (top-nav tabs); one folder per Tool
│   └── launcher/     ← LauncherTool — `Create` card grid (a `ComposeSparklesIcon` tab) (#1499)
├── validation/       ← Custom Rule.custom() validators
├── schema-types.ts   ← Re-exports schemaTypes from @kcvv/sanity-schemas
└── index.ts          ← Barrel: everything exported by name
```

## Document Actions

- One Action per file in `src/actions/`
- Extract pure logic (mutation builders, queries) into a sibling `build-<action>-mutations.ts` — keeps the React component thin and the logic unit-testable
- Actions are registered in the studio `defineConfig` in `apps/studio/` and `apps/studio-staging/` — this package exports the component, the studio app wires it in
- Gate visibility with early-return null checks: `if (type !== 'staffMember') return null`
- A factory action (`createPreviewAction({webOrigin})`, "Voorbeeld", #3619) is created **once at module level** in each studio's `sanity.config.ts` (a new component per `actions` call would remount it; lint rule `kcvv/preview-action-once-at-module-level`, #3971: a call in a function, a second call or none is red), then registered for the types that should have it. It writes a short-lived per-user secret via `@sanity/preview-url-secret/create-secret` (an `@internal` export — the version is pinned exactly) and opens the web app's `/api/preview/enable` in a new tab; the public path comes from `buildPreviewPath` (`actions/build-preview-path.ts`), the one type-to-URL table. `apps/studio` registers it for every type `hasPreviewPath` accepts (article, event, page, photoGallery — add a new type to the table in `build-preview-path.ts`, not to the config); `apps/studio-staging` does not register it yet (#3661, staging origin undecided). The per-studio difference is the `webOrigin`.

## Tools (top-nav tabs)

Custom Studio Tools live under `src/tools/<name>/`. Each Tool exports:

- A factory function (`<name>Tool()`) returning a Sanity `Tool` object — wired in both `apps/studio/sanity.config.ts` and `apps/studio-staging/sanity.config.ts` via `tools: (prev) => [...prev, <name>Tool()]`.
- A root React component (`<Name>Tool`) referenced by the factory's `component` field.
- Sub-components (cards, grids, etc.) kept pure where possible — receive data via props, dispatch intent via `useRouter()` from `sanity/router` only at the root.

### LauncherTool — `tools/launcher/`

The `Create` card grid (a `ComposeSparklesIcon` tab) in the top nav. Reads launcher-eligible templates from the workspace via `useTemplates()` and dispatches `router.navigateIntent('create', { type, template })` when an editor picks a card. Sanity routes the intent to a new draft seeded by the template's `value`.

**When a doc type earns a launcher card (IVT):** add one only when there is **shape variation worth seeding** — a field whose value changes which groups/fields the form shows (e.g. `article`'s `articleType` → 4 cards), or a single zero-prefill card that is the teaching on-ramp for a hand-created type (e.g. `responsibility`). **Skip** singletons (`homePage`, `jeugdLandingPage`) and rarely-created types (`matchPreview`/`matchRecap`: the editor picks the type and pastes the PSD match id) — those keep working through Sanity's default `+ Create` button.

**Adding a launcher card** for an existing schema type:

1. Create or edit `src/templates/<schemaType>-templates.ts` and export a `<schemaType>Templates: LauncherTemplate[]` constant. Each entry needs `id`, `title`, `schemaType`, `value` (zero-prefill `{}` unless seeding form-shape fields like `articleType` — per design decision D6, **never** prefill editorial content), and a `ui` block (`icon`, Dutch ≤100-char `description`, `group`). `src/prose-rules.test.ts` fails a `description` over 100 characters and an `icon` that is not a kebab-case string (R175).
2. Re-export the manifest from `src/templates/index.ts`, **append it to the `launcherTemplates` aggregate** in that same file, and re-export it from the package barrel.
3. **No `sanity.config.ts` edit.** Both studios register the grid once via `schema.templates: (prev) => [...prev, ...launcherTemplates]`, so appending to the aggregate (step 2) is the only registration step.

The `ui.icon` is a kebab-case icon name string (e.g. `'mic'`, `'help-circle'`, `'arrow-left-right'`). It is stored on the template but not yet rendered on the card; pick the card icon set when the icon slot renders (the public site uses Phosphor, and no Lucide package is installed). Do **not** use `@sanity/icons` PascalCase component names here — those are for Tool/Action `icon` slots (e.g. `launcherTool`'s `ComposeSparklesIcon`), not the launcher card `ui.icon`.

**Filtering rules** (enforced by `filterLauncherTemplates`):

- Templates without a `ui` block are ignored by the launcher grid — third-party and not-yet-curated types still create via the default `+ Create` button. (For launcher-backed types, that default is hidden from `+ Create` by the curated-menu resolver below; the curated card creates them instead.)
- Templates whose `schemaType` is not registered in the workspace schema are ignored and a single console warning is logged per unknown type per render.

The pure filter (`filterLauncherTemplates`) lives in its own file separate from the React hook so vitest can import it without dragging Sanity's runtime CSS bundle into the module graph. Keep new pure helpers in their own files for the same reason.

**Curated `+ Create` menu** (`curatedNewDocumentOptions`, wired in both studios' `document.newDocumentOptions`): Sanity surfaces every type's auto-generated **default** template in the global `+` menu (and structure / reference create menus), which would show a bare `+ Type` beside our curated `+ Nieuwe type`. The resolver hides the default for any type that has a launcher template, so only curated cards remain. Types **without** a launcher template keep their default and stay creatable — the menu converges to fully-curated as more types earn a card. It reads the `launcherTemplates` aggregate, so a new type needs no extra wiring here. (Sanity ids a type's default template after the type itself, so the pure `curateDefaultTemplateItems` drops items whose `templateId` is a launcher-backed schema type; curated templates use compound ids like `sponsor-new` and survive.) This `document.newDocumentOptions` wiring is one-time infra (like `actions` / `form.components.input`), not a per-doc-type step.

## Custom Inputs

- One input component per file in `src/inputs/`
- Graft each component onto its field with `applyFieldInput(schemaTypes, Component, {typeName, fieldName})` in `src/schema-types.ts`: non-mutating, and a safe no-op when the target type or field is absent. Older inputs still have their own `apply-<input>.ts` helper.
- Export both the component and the apply helper from `src/inputs/index.ts`, then re-export from the package barrel

**Person / contact references:** reuse **`RespondentPicker`** instead of a raw `reference` input. It is grafted onto the target field via `applyRespondentPicker` in `schema-types.ts` (see above) — the schema keeps a plain field, so no React leaks into `@kcvv/sanity-schemas` and no per-studio config edit is needed.

## Structure Builders

- One structure fragment per file in `src/structure/` (e.g. `staff.ts`, `responsibility.ts`)
- Export a single named function per file (`staffStructure`, `responsibilityStructure`); `src/prose-rules.test.ts` fails a second export, a default export and a type beside it (R176)
- Structure fragments are composed in `apps/studio/` and `apps/studio-staging/` — do not import studio-app internals here
- A list item gets its icon with `.icon(...)` from `@sanity/icons` (`.icon(UsersIcon)`), never an emoji in the title: lint rule `kcvv/no-emoji` (#4000, R73) fails an emoji in any string of this package, tests aside. A filter table carries the icon in its rows (`{title, value, icon}`)

## Validators

- Same conventions as `packages/sanity-schemas/src/validation/` — a validator never changes anything and may be async only to read the dataset (lint rule `kcvv/no-mutating-validator`, #3971), exported from `src/validation/`
- When a validator is used by both a schema field and a Studio UI component, it lives here (not in sanity-schemas) so both packages can import it

## Preview Helpers

- `previewSelect` + `prepare` pairs in `src/preview/` — mirrored from sanity-schemas for Studio UI consumers that need them outside a schema definition
- An inline `prepare` has at most 3 statements (lint rule `kcvv/prepare-at-most-three-statements`, #4000, twin of the one in `packages/sanity-schemas`); the long ones live in that package's `src/preview/`

## Migrations

- One script per migration in `src/migrations/`, with a test beside it that imports it (`scripts/check-code-rules.test.mjs` fails a migration with no `<name>.test.ts`, R56). **Every migration with logic lives here** — the facades in `apps/studio/migrations/` and `apps/studio-staging/migrations/` may only re-export it (#3153; `scripts/check-code-rules.test.mjs` holds it, R55)
- Export the logic as a pure function (`migrateX(doc)` returning patches, or `auditX(doc)` returning the log line) so the test needs no dataset
- Migrations are one-off: run manually via `sanity migration run` against staging, then production, then **deleted** (module, test, both facades, barrel export) once done on every dataset — a spent migration is dead code that can damage production on a re-run (#3120, #3479). Not yet run everywhere, or kept for rollback, stays with its test; a rollback-only migration (`title-portable-text-to-string`) throws inside `migrate` unless `ALLOW_TITLE_ROLLBACK=yes` (never at module top level — that breaks the barrel) — see `apps/studio/CLAUDE.md` → Migrations
- Export a default function and any helper types from the migration file
- **Never re-export migrations from the root `src/index.ts` barrel.** Migrations import `sanity/migrate`, a Node/CLI-only entry point. With `autoUpdates: true`, the deployed Studio resolves it via `modules.sanity-cdn.com/.../bare/migrate.mjs`, which 404s and crashes both deployed studios with a black screen. Surface migrations through the dedicated `src/migrations/index.ts` sub-barrel and consume them via `@kcvv/sanity-studio/migrations` (the CLI entry points in `apps/studio/migrations/*` already do this)

## Barrel Export Pattern (`index.ts`)

Everything public is exported by name from `src/index.ts`. Rules:

- Export the component and its registration helper separately (`ArticleTagsInput` + `applyArticleTagsInput`)
- Export types with `export type { ... }` to avoid runtime leakage
- No default exports from the barrel — named only (lint rule `kcvv/no-default-export-in-barrel`, #3971: every `src/**/index.ts`, the sub-barrels too; `export { default as X } from` is a named export and passes)
- **Migrations are an exception**: they live in the separate `src/migrations/index.ts` sub-barrel (consumed as `@kcvv/sanity-studio/migrations`). See the **Migrations** section above for why mixing them into the root barrel breaks the deployed Studio

## Editor-UX Rework — Adding a New Doc Type (Checklist)

Used verbatim by the Phase 5+ propagation issues (#1503–#1511, #2181). Everything below lands **once** in `@kcvv/sanity-schemas` / `@kcvv/sanity-studio` and applies to **both** studios — there is **no** per-studio `sanity.config.ts` step. Copy the shipped `responsibility` / `article` types as the reference.

**Schema** (`packages/sanity-schemas/src/<type>.ts` — see that package's CLAUDE.md "Editor-UX Convention"):

1. [ ] Declare `groups` with exactly one `default: true`; assign every field a `group` (`src/prose-rules.test.ts` fails a document type with none or two defaults, R60).
2. [ ] Give every non-obvious field a 1–3 sentence Dutch teaching `description` (what + concrete example + public-site impact).
3. [ ] Give every `Rule.required()` a teaching `.error('Verplicht. …')` stating what breaks on the site without it (lint rules `kcvv/required-needs-message` and `kcvv/error-starts-with-verplicht`, #4000).
4. [ ] For person/contact references, leave the field plain — it gets the `RespondentPicker` graft (step 6), not a raw `reference` input.

**Studio** (`packages/sanity-studio/`):

5. [ ] **Guide entry (required for every editor-authored type; `src/prose-rules.test.ts` fails a document type with none, R59):** add a `guideContent['<type>']` entry in `src/inspectors/guide-content.ts` with `intro` (intention), `placement` (where it surfaces on the site), and optional `tips` (config guidance for non-obvious choices). The guide panel then appears automatically at the top of the document form (always visible, no toggle — via the global `GuideFormInput` registered in `form.components.input`). It is a pure curation aid — it does **not** show a publish-readiness list; Sanity's native validation owns "what's still outstanding". Match the `responsibility` reference; plain Dutch. Skip only for a type no editor authors, and then add it to `NOT_EDITOR_AUTHORED` in `src/prose-rules.test.ts` with its reason (today only `membershipApplication`: the public form creates it).
6. [ ] **Launcher card (only if earned):** if the type has shape variation worth seeding (or is a hand-created singleton-on-ramp), add `src/templates/<type>-templates.ts`, re-export it from `src/templates/index.ts`, **append it to the `launcherTemplates` aggregate**, and re-export from the barrel. `value` seeds only form-shape fields (never editorial content); `ui.icon` is a Lucide name string. Skip for singletons / data-driven types.
7. [ ] **Custom inputs (if any):** graft via an `apply-<input>.ts` helper composed in `src/schema-types.ts` (reuse `RespondentPicker` for contacts). Schema stays React-free.

**Verify:**

8. [ ] `pnpm turbo run lint type-check test build --filter=...@kcvv/sanity-schemas` passes — the leading `...` checks everything that depends on the schemas: this package, both studios, typegen and the web build.
9. [ ] Manual smoke against the staging dataset: create the type (via launcher if it has a card), confirm groups/descriptions/errors + the guide sidebar render, publish.

**No `let`** — lint rule `kcvv/no-let` (`eslint.config.mjs`, #3717), tests included. A `let` + `try/catch` becomes a helper that returns; a counter becomes `reduce`/`map`; shared state in a test is a `const` holder object.

**No nested ternary** — lint rule `no-nested-ternary` (`eslint.config.mjs`, #3855), tests included. A multi-way choice becomes a small arrow helper whose `switch`/`if` chain returns, or a lookup object when every branch is a plain value; a single ternary inside a branch may stay.

**Arrow functions only** — write arrow functions. Lint (`eslint.config.mjs`, #3867) fails every `function` declaration, `export default function` included (core `func-style: ["error", "expression"]` plus a `kcvv/no-default-function` selector), tests included; it does not check function expressions such as `const f = function () {}`. A helper is `const name = () => …` and goes above its first use at module load (a `const` has no hoisting). A default export is `const Name = () => …;` then `export default Name;`. A generator is `const name = function* () { … }`; `Effect.gen(function* () { … })` is an expression and passes. Class and object methods are not declarations.

## No Duplication With Root CLAUDE.md

This file covers package-local concerns. For monorepo-wide conventions (TypeScript compiler setup, commit style, PR workflow, Turborepo tasks), see `.claude/CLAUDE.md`.
