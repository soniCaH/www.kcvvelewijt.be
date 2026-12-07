# KCVV Elewijt — Claude Code

## Project

Turborepo monorepo (pnpm). TypeScript strict, Effect 4 (one `effect` package; HTTP from `effect/http` and `effect/http-api`, never `@effect/platform`; renames and traps: `.claude/skills/kcvv-stack/SKILL.md`), Tailwind v4.

| App/Package         | Path                       | Host               | Test layers ([notes](../docs/agents/testing-ops.md#test-layers-per-workspace))                                                     |
| ------------------- | -------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Next.js web         | `apps/web/`                | Vercel             | Static, Build, Vitest, Storybook VR (owns accessibility, gates), E2E                                                               |
| Sanity Studio       | `apps/studio/`             | sanity.io          | Static, Build                                                                                                                      |
| Sanity Studio (stg) | `apps/studio-staging/`     | sanity.io          | Static, Build                                                                                                                      |
| Sanity schemas      | `packages/sanity-schemas/` | (library)          | Static                                                                                                                             |
| Sanity Studio UI    | `packages/sanity-studio/`  | (library)          | Static, Vitest                                                                                                                     |
| API contract        | `packages/api-contract/`   | (library)          | Static, Vitest, Build                                                                                                              |
| BFF (CF Workers)    | `apps/api/`                | Cloudflare Workers | Static, Vitest, Contract (real workerd)                                                                                            |
| Sanity ops scripts  | `scripts/sanity-ops/`      | (run by hand)      | Static, Vitest                                                                                                                     |
| Root scripts        | `scripts/*.mjs`            | (run by hand, CI)  | Static, node:test (`pnpm test:doc-paths`: check-doc-paths, check-prose-rules, check-ratchet, eslint-allow-lists, check-code-rules) |

App-specific rules → `apps/web/CLAUDE.md` | api-contract conventions → `packages/api-contract/CLAUDE.md`

### Sanity Studio — Dual Environment

`apps/studio/` (production) and `apps/studio-staging/` (staging) are two independent Sanity Studio configurations. Schemas are NOT copies — both studios consume `@kcvv/sanity-schemas` from `packages/sanity-schemas/`.

- **All schemas live in `packages/sanity-schemas/src/`** — the shared `@kcvv/sanity-schemas` package. Both studios import from this package and are identical in terms of schema types.
- **When touching any schema file:** edit `packages/sanity-schemas/src/<file>.ts` — changes there automatically apply to both studios. No per-studio counterpart check is needed.
- **Multi-file comparison signals:** when a review comment contains "out of sync", "sync", "match", or "parity" between two environments, read both sides before responding — confirming one side is correct does not falsify the claim.

## Git Workflow

1. **Worktree per issue:** `~/personal-skills/ralph-afk/scripts/new-worktree.sh <N>` for work in this session, or `/ralph-afk` to have agents build issues; this repo's setup is in `docs/agents/ralph.md`. The branch is `feat/issue-<N>`; the pull request job (`.github/workflows/pr-rules.yml`, logic in `scripts/check-pr-rules.mjs`, tested in `scripts/check-pr-rules.test.mjs`) fails any other head ref, a bot prefix such as `renovate/` aside (R179).
2. **Commit messages** are checked by commitlint (`commitlint.config.js` lists the allowed types and scopes) in the `commit-msg` hook. Write a multi-line message to a file, check it with `pnpm exec commitlint --edit <file>` (a body line over 100 characters fails the hook, and a failed `--amend` keeps the old message), then `git commit -F <file>`. The commit-msg hook never sees a squash title, so the pull request job checks it: a conventional commit with a scope (R67), a body with `Closes #N`, or `Part of #N` for one part of an issue (R68), no `Co-Authored-By` or "Generated with Claude Code" line and no `[skip ci]` on a baseline commit in the pull request's own commits (R66, R70), a `## VR baselines` section in the body when the pull request changes baselines (R69), every fixture image it adds or changes listed in the body with its shape, slug and source `_id` (R151), and no edit of a frozen research document (R166). The `commit-msg` hook refuses a skip marker on a commit that stages VR baselines (`.husky/skip-ci-guard.sh`), since GitHub skips every workflow, this job included, on a head commit that says it. Never start a body line with `#`: `-e` and `--cleanup=strip` drop it, so write `Issue #N …`; the agent-command guard below refuses such a message (R178).
3. **Quality before commit:** `pnpm --filter @kcvv/web lint:fix` (web only — no other workspace has `lint:fix`) then `pnpm turbo run lint type-check test build --filter=@kcvv/web`. Changed another workspace? Filter on it instead; a shared package gets a leading `...` so its dependents are checked too: `--filter=...@kcvv/api-contract`, and `--filter=...@kcvv/sanity-schemas` for either Sanity package (that one also reaches studio typegen and the web build). **The gate is exactly four task names — lint, type-check, test, build.** What Turbo pulls in through `dependsOn` (upstream builds, studio typegen) is part of those four, not extra steps. A fifth task name is a decision, not a drift: add it to this command by ticket, never as a composite script (the old `check-all` was deleted in #3157 for running outside the task graph). `scripts/check-repo-rules.test.mjs` fails a `check-all` script, task or mention anywhere outside this file and the ledger, which name it only to say it is deleted (R181). The gate has **no clock budget** — the same suite measured 130 s, 295 s and 337 s on one machine, so a timer would fire because a browser is open.
4. **Branch guards:** two layers refuse a commit that would land on `main`/`master`, both worktree-aware and both allowing a detached HEAD. `.husky/branch-guard.sh` is the backstop — called from `.husky/pre-commit` (first, before `lint-staged`) and from `.husky/pre-merge-commit` (merges, which `pre-commit` does not fire for). It reads the branch inside git, so no command-string trick gets past it. `.claude/hooks/check-branch.sh` is the Claude Code `PreToolUse` layer that fails earlier with a friendlier message; it parses the command, so `cd` may appear anywhere in it and an explicit `git -C <dir>` is honoured. `.claude/hooks/check-agent-commands.sh` (a shim for `check-agent-commands.py`) is a second `PreToolUse` hook on `Bash`, beside it, for the commands the prose rules forbid an agent. It exits 2 with the rule and the right way for: `gh issue list` or `gh pr list` with no `--limit` (R65), `git add -A`, `git add .`, `git add ./*`, `git add ..` or `git add -u` with no path (R71), `ALLOW_MAIN_COMMIT=1` or `VR_FULL_RUN=1` (R72), a commit message line that starts with `#` (R178), a VR scoping pattern with a `|` (R196), a blanket `git checkout` of the VR baselines (R197), `pkill` and anything that kills or starts a server on port 3000 (R204), a `sanity migration run` without `--dry-run` (R205), and `prettier --write` on a wide glob over `docs/design/mockups/` (R206). `apps/web/test/hooks/check-agent-commands.test.ts` feeds each rule a refused command and a safe one; a command it cannot read (a variable, `eval`, a substitution inside double quotes) gets through. It fails open: without `python3`, or when the Python crashes, it warns on stderr and lets the command run, since it runs on every Bash call.
5. **Not covered:** `git cherry-pick` and `git revert` run no commit hooks at all — a git design choice no hook can close.
6. **`ALLOW_MAIN_COMMIT=1` is a human escape hatch, not an agent one.** If a guard blocks you, the answer is a worktree (`~/personal-skills/ralph-afk/scripts/new-worktree.sh <N>`), never this variable — do not reach for it to get past a block, and do not suggest it. It exists so a human can make one deliberate commit on `main` without `--no-verify`, which would also skip commitlint and lint-staged. `check-branch.sh` lets it through on purpose, so the agent-command guard refuses it (and `VR_FULL_RUN=1`) in any command an agent runs (R72).
7. **`main` is branch-protected (#3133).** Squash or rebase only; merge commits are refused. Before you change `.github/workflows/` or the required checks, read `docs/agents/branch-protection.md`. `scripts/check-workflow-rules.test.mjs` holds what that file says about the workflows (R54, R192 to R195).

## Development Guidelines

### Adding a New Workspace Package

- **Scaffold from a peer, not from scratch:** Before writing any `package.json` or `tsconfig.json`, open the nearest sibling package's copies and reconcile every field. Use `packages/api-contract/` as the reference for library packages in this monorepo.
- **Audit `turbo.json` after every new package:** For every script in the new package, add or verify a task entry. Source-only packages (no build output) must have `"outputs": []` to prevent Turbo from expecting `dist/**`. `scripts/check-doc-rules.test.mjs` fails a script that is a task in another workspace and has no entry here, a `<pkg>#<task>` entry for a script that does not exist, and a type-check-only build without `outputs: []` (R52).

### Scaffold Individual Builders / Hooks From a Peer

**Exception: an Effect service, an own error class and a repository never copy a peer.** Every one of them is in the old shape and sits on a list; write the shape of `.claude/skills/kcvv-stack/SKILL.md` → "The Effect Shape" (see "Effect Code Has One Shape" below).

Before writing a new JSON-LD builder, `use*Analytics` hook, or any single file landing in a folder with ≥ 2 existing peers, grep the peers first and mirror: return type (e.g. `WithContext<T>` vs a loose document), import ordering, how optional fields are omitted (spread-conditional vs direct undefined), and param-shape conventions. Peer-drift was the most frequent review-flag class in #1333 (5 of 22 items) — one grep of `buildXxxJsonLd` or `use*Analytics` would have caught all five.

### A `readOnly` Field Needs a Named Writer

Declaring a Sanity field `readOnly: true` with a description like "gesynchroniseerd vanuit PSD" is a claim that something writes it. Verify the claim **before** declaring the field, not after:

- **A sync-owned field needs a named write site** in `apps/api/src/sync/psd-sanity-sync.ts` (or the equivalent sync module) — grep for the field name before adding it to a schema's read-only group, and confirm the upstream source (e.g. `PsdTeam`, `PsdMember`) actually carries the value. `scripts/check-code-rules.test.mjs` (R58) fails a `readOnly` field that no writer file of its schema names; the writers are listed there, per schema file.
- **No write site exists → delete the field, don't declare it "for later."** `team.season` was invented this way during the redesign: `readOnly: true`, "gesynchroniseerd vanuit PSD", and nothing ever wrote it — it went dark on every document and survived a full redesign unnoticed (#2535/#2567).

This is the **declaration-time** half of the Writer Rule. The **render-time** half (never fill a slot from a neighbour or a generic literal) lives in `apps/web/CLAUDE.md`; the concrete before/after lives in `docs/domain-reference.md`.

### `llms.txt` Is Hand-Maintained

Re-verify `apps/web/public/llms.txt` whenever routes are renamed/removed or club facts change — it hand-lists navigation paths and club facts that silently drift (it shipped `/club/organigram` long after the route was removed). `apps/web/src/app/__tests__/route-rules.test.ts` fails a path that is not a route (R47); a Studio page under `/club/[slug]` is named in its `CMS_PAGES` list. Cross-check its facts against `apps/web/PRODUCT.md` → **Brand Commitments**, which is the authority. Note the club has **no** founding year on any surface but `/club/geschiedenis`: 1909 is inherited via mergers and is never asserted bare — `jsonld.ts` carries no `foundingDate` and the footer carries no year, so neither is a cross-check source (#2435).

### A Test May Not Use More Than Half Its Own Timeout

In every Vitest workspace, a test body spends at most half its own timeout (2 500 ms under the default 5 000 ms). Fix an over-budget test at the cause — never raise the timeout (lint rule `kcvv/no-test-timeout`, `scripts/test-rules.mjs`, #4008: the files that spawn or load a real ESLint are on its allow list, one reason each). A breach opens an issue, never a red check. The fake-timer recipe and the on-demand census over CI logs live in `apps/web/CLAUDE.md` → "A test may not use more than half its own timeout" (#3143).

### Shell Scripts Are Linted

Run `pnpm lint:sh` after touching a `*.sh` or `.husky/` file; CI runs it with no exceptions. A hook with no shebang gets `# shellcheck shell=sh`.

### Module Borders Are a `lint` Check

Which file may import which is held by dependency-cruiser (`.dependency-cruiser.cjs`), run by every workspace's `lint`: a package is imported only through its `exports`, no app imports another app, `apps/web/src/lib` never imports `components` or `app`, no cycles (type-only included), test-only code is imported by tests and stories only, and the folders of `apps/web/src/components`, `apps/web/src/lib` and `apps/api/src` are modules: only their root files are public, every sub-folder is private, a new test lives in `<module>/tests/` and imports root files only, and two sibling modules of `lib` or `apps/api/src` never import each other. A red check is fixed at the import; the old breaks sit on `.dependency-cruiser-known-violations.json` and `.module-borders-known-violations.json`, lists that may only shrink (`scripts/check-ratchet.mjs` fails a PR whose list gained an entry; the allow lists kept as `ignores` arrays in the ESLint configs are pinned in `scripts/eslint-allow-lists.json` and held the same way). Never add a break to the list to get green. Rules, how to read a red check and how a list changes: `docs/agents/module-borders.md`.

### Effect Code Has One Shape — a `lint` Check

A service is a `Context.Service` class with `static readonly layer` members, id `@kcvv/<workspace>/<ClassName>`, a class name that ends in `Service`, and no layer named `*Live`; an error of our own is a `Schema.TaggedError`; in `apps/api` nothing reads `Date.now()` / `new Date()` (one Durable Object file excepted) or the global `fetch`, and a handler group reads its services once, in its build function. Lint holds it in `apps/api`, `apps/web` and `packages/api-contract` (rules in `scripts/effect-rules.mjs`; table and target code in `.claude/skills/kcvv-stack/SKILL.md` → "The Effect Shape"). The old files sit on each workspace's `eslint-suppressions.json`, a list that only shrinks (`pnpm lint:ratchet`): never add an entry to get green, and do not copy a peer, because every peer is on that list. `@effect/vitest` is in `apps/web` and `packages/api-contract`.

### Documentation Standards

- **Fenced code blocks name their language** (` ```typescript `, ` ```json `, ` ```bash `, ` ```text `). `pnpm lint:md` (markdownlint, MD040 only) fails a bare fence in CI.
- **A path in backticks in a `CLAUDE.md` or `docs/` file must exist.** `pnpm lint:doc-paths` (`scripts/check-doc-paths.mjs`) fails CI on a missing one; the archived and point-in-time docs it skips are listed in the script.
- **Every row of `docs/agents/prose-rules-ledger.md` ends in one of four states** (`check:`, `ticket: #N`, `cannot check:`, `dropped:`), and a `check:` names an ESLint rule id, a dependency-cruiser rule (`depcruise/<name>`) or a test that exists. `pnpm lint:prose-rules` (`scripts/check-prose-rules.mjs`) fails CI otherwise; the forms are written at the top of the ledger (#3969). A ticket that builds a check flips its rows in that file in the same PR.
- **A `'use client'` file exports components and types only.** ESLint rule `kcvv/use-client-exports` (`apps/web/eslint-rules/use-client-exports.mjs`, background in `docs/research/use-client-exports-lint-rule.md`) fails `lint` on any other export: a Server Component importing it gets a client reference, not the value, so a constant or object read on the server is silently `undefined`. A React context (`createContext(...)`) is allowed whatever its name. A component is a PascalCase name, so what still slips through is a PascalCase non-component (an object, a class instance, a `memo(...)` of a non-component), an enum or context that is imported and re-exported (it needs type information); default exports always pass. Review those by hand.

### TypeScript Compiler — Dual-Install (tsgo + tsc)

`@typescript/native-preview` (`tsgo`) is the primary type-checker and runs every workspace's `type-check` script (and `packages/api-contract`'s `build`). Classic `typescript` (`tsc`) stays installed in every workspace because `typescript-eslint`, `knip`, `@sanity/cli` typegen, and Next.js's `next build` all resolve the `typescript` package name and consume its (unstable) compiler API. **Do not remove `typescript` from any workspace.** `scripts/check-repo-rules.test.mjs` fails a workspace that has no `typescript` (R51). Revisit when `@typescript/native-preview` leaves `-dev`.

## Issue Tracking

Current work: `gh issue list --label in-progress --limit 100`

## Agent skills

### Issue tracker

The `gh` commands for issues, sub-issues and blocking: `docs/agents/issue-tracker.md`.

### Triage labels

Labels and what each means: `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout — glossary at `GLOSSARY.md` (code names, rules and history per term in `docs/domain-reference.md`) + ADRs under docs/adr (created with the first ADR). See `docs/agents/domain.md`.
