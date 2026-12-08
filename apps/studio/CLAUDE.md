# apps/studio — Production Sanity Studio

Production Sanity Studio deployed to sanity.io. See the root `.claude/CLAUDE.md` — **Sanity Studio — Dual Environment** section — for the authoritative dual-environment policy.

## Identity

| Field               | Value                      |
| ------------------- | -------------------------- |
| Project ID          | `vhb33jaz`                 |
| Dataset             | `production` (hardcoded)   |
| Deployment app ID   | `spu38xebdj9gax6q21ibckzf` |
| Staging counterpart | `apps/studio-staging`      |

## Where Things Live

- **Schemas** — defined in `packages/sanity-schemas`. Never add `defineType`/`defineField` here (lint rule `kcvv/no-define-schema-outside-schemas`, #3971).
- **Studio UI customizations** (Document Actions, custom inputs, structure fragments, validators) — defined in `packages/sanity-studio`. Do not add Document Actions or general Studio UI React components to `apps/studio`; those belong in `packages/sanity-studio`. Lint (#3971) fails a `react`, `react-dom` or `@sanity/ui` import (`kcvv/no-react-import`) and a `.tsx` file (`kcvv/no-tsx-file`); `import()` and `require()` of them are not seen.
- **App-level wiring** — `sanity.config.ts` and `structure.ts` assemble the above into a runnable Studio. This is the only place those packages are composed together.

## sanity.config.ts Rules

- Import `schemaTypes` from `./schemaTypes` (which re-exports from `@kcvv/sanity-studio`)
- Import the `structure` resolver from `./structure`
- Register Document Actions via `document.actions` — always spread `prev` first: `(prev) => [...prev, MyAction]`. Lint rule `kcvv/document-actions-spread-prev` (`scripts/studio-actions-spread-prev.mjs`, #3971) fails an `actions` that is not an inline function returning a list that starts from its first parameter, and a block body that does not end in a `return`.
- "Voorbeeld" (`createPreviewAction`, lint rule `kcvv/preview-action-once-at-module-level`, `scripts/studio-preview-action-once.mjs`, #3971: a call inside a function, a second call, or no call at all is red) is built once at module level with this Studio's web origin (`https://www.kcvvelewijt.be`, the site that reads this dataset) and registered for every schema type `hasPreviewPath` accepts (the one table in `@kcvv/sanity-studio`); staging must never point at the production site (its origin is `http://localhost:3000`, see `apps/studio-staging/CLAUDE.md`).
- Dataset is hardcoded to `'production'`. Never read it from env: an untracked `.env.local` must not be able to bind this studio to staging. Lint rule `kcvv/no-env-dataset` (#3971) fails `process.env` and `import.meta.env` in `sanity.config.ts` and `sanity.cli.ts`.
- **`dev` edits PRODUCTION data.** Try unreleased studio code in `@kcvv/studio-staging`.

## structure.ts Conventions

- Import structure fragments from `@kcvv/sanity-studio` (`staffStructure`, `responsibilityStructure`, …)
- Use `S.divider()` to group related document types visually
- Singleton documents (e.g. `homePage`, `jeugdLandingPage`) use `.document().schemaType().documentId()` — the `documentId` must match the singleton `_id` in the dataset
- Keep the sidebar order stable — reordering changes the editor UX for content editors

## Typegen

`sanity.cli.ts` points typegen output at `apps/web/src/lib/sanity/sanity.types.ts`. Run after any schema or GROQ query change:

```bash
pnpm --filter @kcvv/studio typegen
```

Commit the updated `sanity.types.ts` alongside the schema change. **CI enforces this** (`.github/workflows/ci.yml`, the "Sanity types in sync" step in `quality-checks`): it regenerates the types and fails the build if that produces a diff, so a forgotten regeneration is caught on the PR, not discovered later (#2862).

The local gate runs typegen too: `turbo.json` makes web `build` and `type-check` depend on `@kcvv/studio#typegen`, so commit the regenerated file with the query change. Nothing type-checks the query string itself: a projection change moves the `*_QUERY_RESULT` type (which `SanityService.query` reads from the query string) and is caught, but a filter or slice change is not.

## Migrations

One-off data migrations live in `apps/studio/migrations/`. **Rule: a migration with logic lives in `@kcvv/sanity-studio/migrations` with a test; the `index.ts` here may only re-export it** ([#3153](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3153)). A facade holds a docblock, one import, one `export default` — nothing else. Every facade in both studio folders follows this today; `scripts/check-code-rules.test.mjs` fails a migration with no facade in either folder, a facade of no migration and a facade that holds more than the import and the default export (R55).

Dry-run first. The CLI dry-runs by default, so this changes nothing:

```bash
npx sanity@latest migration run <name> --project vhb33jaz --dataset <staging|production>
```

Then apply with `--no-dry-run` (add `--no-confirm` when non-interactive). Run against staging first, then production. Document the migration as a manual step in the PR body.

- **Migrations are idempotent**: re-running one on already-migrated documents is a no-op.
- **Always pass `--dataset`.** `apps/studio/sanity.cli.ts` defaults to `production`; `apps/studio-staging/sanity.cli.ts` defaults to `staging` (#3210). Relying on either default is fragile — pass the flag explicitly every time.
- **Every migration has a facade in both folders** — `apps/studio/migrations/<name>/` and `apps/studio-staging/migrations/<name>/`, differing only in the docblock. A migration in one folder only is drift ([#3120](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3120)). Being rollback-only is not an exemption.
- **The folders are not a run ledger.** Sanity records no history of which migration ran against which dataset. To know, dry-run it against both datasets and query the data for the old shape — zero patches on staging can mean "no such documents" rather than "already ran" (staging once had no `homePage` at all).
- **`title-portable-text-to-string` is rollback-only.** Never run it as a sync: it flattens every article title backwards.
- **Finding unrun migrations:** dry-run every folder in `apps/studio/migrations/` against `production` and count the lines that start with `[patch]`. A non-zero count is not proof that a migration is unrun: read its docblock first. A rollback-only migration always shows patches.
- **A migration can change behaviour beyond its own fields.** Before you run one that unsets a field, grep the web app for code that reads that field.

## Dev / Deploy Workflow

```bash
# Local dev server (hot-reload)
pnpm --filter @kcvv/studio dev

# Deploy to sanity.io (production) — CI does this on merge to main
pnpm --filter @kcvv/studio run deploy
```

Production: let CI deploy it, never from a laptop. CI deploys exactly what is on `main`.

`deploy` pushes to the hosted Studio at sanity.io and uploads the schema and manifest. Never use bare `pnpm --filter @kcvv/studio deploy` (pnpm's built-in). `scripts/check-repo-rules.test.mjs` fails it in a tracked doc, workflow, script or `.husky` file (R161; tests and dated docs are not scanned).

## Sync With Staging

`apps/studio-staging` is the staging counterpart. `sanity.config.ts` and `structure.ts` in both apps must stay in sync: `scripts/check-code-rules.test.mjs` (R57) fails a `structure.ts` that is not identical and a `sanity.config.ts` that differs in anything but its comments, its `dataset` and the `webOrigin` of "Voorbeeld". When editing either file here, apply the equivalent change to `apps/studio-staging` in the same PR.

**No `let`** — lint rule `kcvv/no-let` (`eslint.config.mjs`, #3717), tests included. A `let` + `try/catch` becomes a helper that returns; a counter becomes `reduce`/`map`; shared state in a test is a `const` holder object.

**No nested ternary** — lint rule `no-nested-ternary` (`eslint.config.mjs`, #3855), tests included. A multi-way choice becomes a small arrow helper whose `switch`/`if` chain returns, or a lookup object when every branch is a plain value; a single ternary inside a branch may stay.

**Arrow functions only** — write arrow functions. Lint (`eslint.config.mjs`, #3867) fails every `function` declaration, `export default function` included (core `func-style: ["error", "expression"]` plus a `kcvv/no-default-function` selector), tests included; it does not check function expressions such as `const f = function () {}`. A helper is `const name = () => …` and goes above its first use at module load (a `const` has no hoisting). A default export is `const Name = () => …;` then `export default Name;`. A generator is `const name = function* () { … }`; `Effect.gen(function* () { … })` is an expression and passes. Class and object methods are not declarations.

## No Duplication With Root CLAUDE.md

This file covers app-local concerns. For monorepo-wide conventions (TypeScript compiler setup, commit style, PR workflow, Turborepo tasks), see `.claude/CLAUDE.md`.
