# apps/studio-staging — Staging Sanity Studio

Staging Sanity Studio deployed to sanity.io. Near-mirror of `apps/studio` (production) but pointed at the staging dataset. See the root `.claude/CLAUDE.md` — **Sanity Studio — Dual Environment** section — for the authoritative dual-environment policy.

## Identity

| Field                  | Value                               |
| ---------------------- | ----------------------------------- |
| Project ID             | `vhb33jaz` (shared with production) |
| Dataset                | `staging` (hardcoded)               |
| Production counterpart | `apps/studio`                       |

## Where Things Live

- **Schemas and validation** — defined in `packages/sanity-schemas` (schema types in `packages/sanity-schemas/src/`, validation rules in `packages/sanity-schemas/src/validation/`). Never add `defineType`/`defineField` (lint rule `kcvv/no-define-schema-outside-schemas`, #3971) or validation logic here.
- **Studio UI customizations** (Document Actions, custom inputs, structure fragments) — defined in `packages/sanity-studio`. Never add React components here: lint (#3971) fails a `react`, `react-dom` or `@sanity/ui` import (`kcvv/no-react-import`) and a `.tsx` file (`kcvv/no-tsx-file`); `import()` and `require()` of them are not seen.
- **App-level wiring** — `sanity.config.ts` and `structure.ts` assemble the above into a runnable Studio. This is the only place those packages are composed together.

## sanity.config.ts — Hardcoded Dataset

The dataset is hardcoded to `'staging'`, so no env var or `.env` file can repoint it. Lint rule `kcvv/no-env-dataset` (#3971) fails `process.env` and `import.meta.env` in `sanity.config.ts` and `sanity.cli.ts`; `kcvv/document-actions-spread-prev` and `kcvv/preview-action-once-at-module-level` hold the `document.actions` and `createPreviewAction` rules of `apps/studio/CLAUDE.md` here too.

## sanity.config.ts — "Voorbeeld" Origin

"Voorbeeld" (`createPreviewAction`) is registered exactly as in `apps/studio/sanity.config.ts`; only the web origin differs: `http://localhost:3000`, the web app run locally against the staging dataset (#3661). Known limit: the button works only while the web app runs locally on port 3000. Start the web app with `NEXT_PUBLIC_SANITY_DATASET=staging pnpm --filter @kcvv/web dev`: the web client defaults to the production dataset when the variable is unset. Never point it at the production site: lint rule `kcvv/no-production-site` (#3971) fails a `kcvvelewijt.be` string or template in any `.ts` file of this app.

## structure.ts — Must Mirror Production

`structure.ts` must stay identical to `apps/studio/structure.ts`, and `sanity.config.ts` may differ only in its comments, its `dataset` and the `webOrigin` of "Voorbeeld": `scripts/check-code-rules.test.mjs` fails any other difference (R57). When editing either file, apply the equivalent change to the other in the same PR.

## Deploy Workflow

```bash
# Local dev server (hot-reload)
pnpm --filter @kcvv/studio-staging dev

# Deploy to sanity.io (staging)
pnpm --filter @kcvv/studio-staging run deploy
```

`deploy` pushes to the hosted Studio at sanity.io and uploads the schema and manifest. Never use bare `pnpm --filter @kcvv/studio-staging deploy` (pnpm's built-in). `scripts/check-repo-rules.test.mjs` fails it in a tracked doc, workflow, script or `.husky` file (R161; tests and dated docs are not scanned).

Staging has no CI deploy: run it by hand (it goes to https://kcvv-elewijt-staging.sanity.studio). Deploy reads the schema packages from source, so run it from a checkout that has the merged schema change (for example `main`), not from whatever branch you are on.

## Migrations

`migrations/` mirrors `apps/studio/migrations/`: every migration has a facade in **both** folders. Adding or removing one here means doing the same there, in the same PR. A facade here may only re-export from `@kcvv/sanity-studio/migrations` (`scripts/check-code-rules.test.mjs` holds both, R55). The rules, the run command, and the rollback-only exception live in `apps/studio/CLAUDE.md` → **Migrations**.

`sanity.cli.ts` here defaults to the **`staging`** dataset (#3210). Always pass `--dataset` to `sanity migration run` anyway — an explicit flag beats relying on either studio's default.

**No `let`** — lint rule `kcvv/no-let` (`eslint.config.mjs`, #3717), tests included. A `let` + `try/catch` becomes a helper that returns; a counter becomes `reduce`/`map`; shared state in a test is a `const` holder object.

**No nested ternary** — lint rule `no-nested-ternary` (`eslint.config.mjs`, #3855), tests included. A multi-way choice becomes a small arrow helper whose `switch`/`if` chain returns, or a lookup object when every branch is a plain value; a single ternary inside a branch may stay.

**Arrow functions only** — write arrow functions. Lint (`eslint.config.mjs`, #3867) fails every `function` declaration, `export default function` included (core `func-style: ["error", "expression"]` plus a `kcvv/no-default-function` selector), tests included; it does not check function expressions such as `const f = function () {}`. A helper is `const name = () => …` and goes above its first use at module load (a `const` has no hoisting). A default export is `const Name = () => …;` then `export default Name;`. A generator is `const name = function* () { … }`; `Effect.gen(function* () { … })` is an expression and passes. Class and object methods are not declarations.

## No Duplication With Root CLAUDE.md

This file covers app-local concerns. For monorepo-wide conventions (TypeScript compiler setup, commit style, PR workflow, Turborepo tasks), see `.claude/CLAUDE.md`.
