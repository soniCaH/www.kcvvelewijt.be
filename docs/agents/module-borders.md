# Module borders

Which file may import which is a tool check, not a habit (#3966). A new import across a border turns `lint` red. An old break sits on a list that may only shrink. This file says what the rules are, how to read a red check and how to change a list.

## How it runs

- **dependency-cruiser**, one root config: `.dependency-cruiser.cjs`. Type-only imports count (`tsPreCompilationDeps`), `@/…` resolves through the workspace's `tsconfig.json`, and every module is named from the repo root (`apps/web/src/lib/constants.ts`).
- Each workspace's `lint` script ends in `node ../../scripts/check-borders.mjs`. It cruises that workspace's folder only, then runs the ratchet. There is no fifth task name: `pnpm turbo run lint` is the gate. `pnpm lint:borders` (repo root) cruises every workspace in one run, 2 to 3 seconds; it reports the stale entries of the list too.
- The list of known breaks is `.dependency-cruiser-known-violations.json`. Its lists are registered in `scripts/ratchet-lists.json`.

## The rules

| Rule name                               | What it forbids                                                                                                                                                                     |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package-through-exports-<package>`     | A file outside `packages/<package>` importing anything its `package.json` `exports` does not name.                                                                                  |
| `package-unexported-subpath`            | `@kcvv/<package>/<subpath>` for a subpath the package does not export (it cannot resolve).                                                                                          |
| `app-not-to-app`                        | An app importing another app's file. Shared code goes in a package.                                                                                                                 |
| `package-not-to-app`                    | A package importing an app (R37: the Studio package never imports a studio app's internals).                                                                                        |
| `web-lib-not-to-components-or-app`      | `apps/web/src/lib` importing `apps/web/src/components` or `apps/web/src/app`. Tests under `lib` count too.                                                                          |
| `no-circular`                           | A cycle of imports, type-only included.                                                                                                                                             |
| `test-only-code-from-tests-and-stories` | `test-helpers/`, `apps/api/src/lint/`, `*.fixtures.ts`, `*.mocks.ts` and `apps/web/test/` and `apps/web/tests/` imported from anything but a test, a story or other test-only code. |
| `studio-migrations-not-in-root-barrel`  | R36: `packages/sanity-studio/src/migrations/` reachable from the package's root barrel (`src/index.ts`).                                                                            |
| `api-job-alert-not-to-incident-or-gate` | R142: `apps/api/src/psd/job-alert.ts` importing `psd/incident.ts` or `psd/gate.ts`.                                                                                                 |
| `api-gate-do-only-from-worker-entry`    | R114: anything but the worker entry (`src/index.ts`) and the workerd test entry importing `psd/gate-do.ts`.                                                                         |

Not here: the entry points of a feature folder or module (#3967) and the `vi.mock` of an own module (#3968).

## Reading a red check

A violation prints as `error <rule name>: <importer> → <imported>`. A cycle prints every file of the loop.

1. Read the rule name in the table above, or its `comment` in `.dependency-cruiser.cjs`.
2. **Fix the import.** Move the shared code to the lower layer (a type or constant that `lib` and `components` both need goes into `lib`), import through the package's `exports`, or break the cycle by moving what both files need into a third file.
3. **Never add the break to the list** to get green. The ratchet fails a PR whose list holds an entry the merge-base did not.
4. A break you removed leaves the list with `pnpm borders:shrink` (it deletes fixed entries, adds none and formats the file). Commit the changed file.

A red `ratchet:` line means a list gained an entry: `[<rule name>] <importer> -> <imported>` is the entry. Move a file that has a break and its entry changes name, so the move reads as a new break; fix the break in the same PR.

## The ratchet

`scripts/check-ratchet.mjs` (tested in `scripts/check-ratchet.test.mjs`) compares each list in `scripts/ratchet-lists.json` with the merge-base of `HEAD` and `origin/main`. An entry that the merge-base does not have fails, and so does a higher `count` in an ESLint suppressions list. A list that shrinks passes.

- **A list** has a `file`, a `format` (`dependency-cruiser` or `eslint-suppressions`; a new format is one function in `check-ratchet.mjs`) and `groups`: every rule name (or ESLint rule id) the list holds, each with its kind.
- **The kinds** (#3959): `short` holds old breaks that get fixed and ends empty; `guarded` holds old breaks that go only when their file changes for another reason; `allow` holds sites that are on purpose. On every kind a new break is red and the list may only shrink.
- **A new rule** is added in the same PR as its old breaks: declare the group in `scripts/ratchet-lists.json` and run the rule's baseline once (`pnpm exec depcruise apps packages scripts/sanity-ops --config .dependency-cruiser.cjs --ts-config apps/web/tsconfig.json --baseline .dependency-cruiser-known-violations.json`). A group the merge-base did not declare may gain entries; from the next PR on it is frozen. An entry in a group the file does not declare fails. Known limit: a group the merge-base did not have may be seeded freely, so renaming a rule re-seeds its breaks without a red check. A reviewer must check every renamed group in `scripts/ratchet-lists.json`.
- **A new list** (an ESLint list for #3968, #3977) is registered in `scripts/ratchet-lists.json`. It leaves the ratchet only by being deleted.
- **The merge-base.** Locally it is `git merge-base HEAD origin/main`. A checkout without `origin/main` fetches it. CI checks out a pull request as one merge commit with no history: there `git merge-base` finds nothing, and the ratchet compares with the tip of `origin/main`, which is the merge's first parent. If that fails on an entry you did not add, rebase on `origin/main`. `RATCHET_BASE` names another base: `<remote>/<branch>` for a remote that exists (`origin/main`; fetched when missing), or a ref that resolves (a local branch, a tag, a commit). Anything else fails with a message that says so. Turbo runs several lints at once and each may fetch: a fetch that fails is retried twice and forgiven when the ref is there afterwards.
- **Turbo.** `lint` hashes the root config, the lists and the packages' `package.json` (`turbo.json`), so a change there is never served from the cache.
