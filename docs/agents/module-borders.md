# Module borders

Which file may import which is a tool check, not a habit (#3966). A new import across a border turns `lint` red. An old break sits on a list that may only shrink. This file says what the rules are, how to read a red check and how to change a list.

## How it runs

- **dependency-cruiser**, one root config: `.dependency-cruiser.cjs`. Type-only imports count (`tsPreCompilationDeps`), `@/…` resolves through the workspace's `tsconfig.json`, and every module is named from the repo root (`apps/web/src/lib/constants.ts`).
- Each workspace's `lint` script ends in `node ../../scripts/check-borders.mjs`. It cruises that workspace's folder only, runs the two module rules dependency-cruiser cannot express (`scripts/check-modules.mjs`, below), then runs the ratchet. There is no fifth task name: `pnpm turbo run lint` is the gate. `pnpm lint:borders` (repo root) cruises every workspace in one run, 2 to 3 seconds; it reports the stale entries of the list too.
- The known breaks of the dependency-cruiser rules are in `.dependency-cruiser-known-violations.json`. The known breaks of the two script rules are in `.module-borders-known-violations.json`, the same shape. Both are registered in `scripts/ratchet-lists.json`.

## Modules: entry point and where tests live

Three trees are made of modules (#3958 for `components`, #3961 for the other two). **A module is an immediate child folder of the tree**:

| Tree                      | Module                        | Example             |
| ------------------------- | ----------------------------- | ------------------- |
| `apps/web/src/components` | a feature folder              | `components/match/` |
| `apps/web/src/lib`        | a folder of `lib`             | `lib/effect/`       |
| `apps/api/src`            | a folder of the Worker's code | `apps/api/src/psd/` |

The files directly in `apps/web/src/lib` and `apps/api/src` (`config.ts`, `env.ts`, `index.ts`, `constants.ts` …) are not in a module: they are shared, and every module may import them.

**The entry point of a module is its root files**: every file directly in the module folder. Each of them is public, and several small root files are better than one big barrel. **Every sub-folder is private, its `index.ts` included.** Code outside the module reaches the module through a root file only. A type that outsiders need moves to a root file: an `import type` past the entry point is a break like any other import, and `tsPreCompilationDeps` makes the tool see it. Code inside the module may import its own sub-folders freely. A story is ordinary code: free inside its module, a break when it reaches into another module's sub-folder.

**Tests live in `<module>/tests/`** (a test of a file in the tree root lives in `<tree>/tests/`) **and import root files only**, also of their own module: a test never imports a sub-folder, and never the file beside it. `tests/` is private to tests: a story or a source file never imports it, so a fixture that a story also uses lives outside `tests/`. A new test goes in `tests/`; the tests that sit beside their code today are old breaks, and the slice that touches a module moves that module's tests (no test file moves in #3967).

In `apps/web/src/lib` and `apps/api/src` only, **two sibling modules never import each other**, type-only imports included. A one-way import is fine (`handlers` may import `psd`). Test code and the test-only module `apps/api/src/lint` do not count.

| Rule name                                                                                         | What it forbids                                                                                                                                   | Tool                        |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `web-components-deep-import`, `web-lib-deep-import`, `api-deep-import`                            | A file that is not a test importing a sub-folder file of a module it is not in. Type-only imports count.                                          | dependency-cruiser          |
| `web-components-test-through-entry`, `web-lib-test-through-entry`, `api-test-through-entry`       | A test importing anything but a root file: a sub-folder file of its own module, of another module, or another module's `tests/`.                  | dependency-cruiser          |
| `web-components-tests-folder-private`, `web-lib-tests-folder-private`, `api-tests-folder-private` | A file that is not a test importing `<module>/tests/` of its own module (stories included).                                                       | dependency-cruiser          |
| `web-components-test-location`, `web-lib-test-location`, `api-test-location`                      | A `*.test.*` or `*.spec.*` file outside `<module>/tests/` (a tree-root test outside `<tree>/tests/`). Written `<test file> → <where it belongs>`. | `scripts/check-modules.mjs` |
| `web-lib-sibling-modules`, `api-sibling-modules`                                                  | Two modules that import each other. Written `<module> → <module>` with the first import of each direction in brackets.                            | `scripts/check-modules.mjs` |

The trees are listed in `scripts/module-trees.json`, and what counts as a test file or a test directory in `scripts/test-code.json`; the config and the script both read them. A rule depcruise can judge is a `forbidden` rule; two cannot be expressed as one import, so a small script reads the tool's JSON output (the siblings) and the file list (the test location) inside the same `lint` step. The script costs about 0.6 s in `apps/web` and `apps/api`, and nothing in the other workspaces.

## The rules

| Rule name                               | What it forbids                                                                                                                                                                     |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package-through-exports-<package>`     | A file outside `packages/<package>` importing anything its `package.json` `exports` does not name.                                                                                  |
| `package-unexported-subpath`            | `@kcvv/<package>/<subpath>` for a subpath the package does not export (it cannot resolve).                                                                                          |
| `app-not-to-app`                        | An app importing another app's file. Shared code goes in a package.                                                                                                                 |
| `package-not-to-app`                    | A package importing an app (R37: the Studio package never imports a studio app's internals).                                                                                        |
| `web-lib-not-to-components-or-app`      | `apps/web/src/lib` importing `apps/web/src/components` or `apps/web/src/app`. Tests under `lib` count too. Its list is empty (#3998): a break is fixed at the import.               |
| `no-circular`                           | A cycle of imports, type-only included. No runtime cycle is left (#3998); the list holds type-only cycles.                                                                          |
| `test-only-code-from-tests-and-stories` | `test-helpers/`, `apps/api/src/lint/`, `*.fixtures.ts`, `*.mocks.ts` and `apps/web/test/` and `apps/web/tests/` imported from anything but a test, a story or other test-only code. |
| `studio-migrations-not-in-root-barrel`  | R36: `packages/sanity-studio/src/migrations/` reachable from the package's root barrel (`src/index.ts`).                                                                            |
| `api-job-alert-not-to-incident-or-gate` | R142: `apps/api/src/psd/job-alert.ts` importing `psd/incident.ts` or `psd/gate.ts`.                                                                                                 |
| `api-gate-do-only-from-worker-entry`    | R114: anything but the worker entry (`src/index.ts`) and the workerd test entry importing `psd/gate-do.ts`.                                                                         |

Not here: the `vi.mock` of an own module (#3968) is an ESLint rule, `kcvv/no-mock-own-module`, with its own list in each workspace (`docs/agents/testing-ops.md` → "A test fakes an edge"). The module rules are in the section above.

## Reading a red check

A violation prints as `error <rule name>: <importer> → <imported>`. A cycle prints every file of the loop. A module rule that is not an import prints what it found as `<test file> → <where it belongs>` or `<module> → <module>`.

1. Read the rule name in the table above, or its `comment` in `.dependency-cruiser.cjs`.
2. **Fix the import.** Move the shared code to the lower layer (a type or constant that `lib` and `components` both need goes into `lib`), import through the package's `exports`, or break the cycle by moving what both files need into a third file.
3. **Never add the break to the list** to get green. The ratchet fails a PR whose list holds an entry the merge-base did not.
4. A break you removed leaves the list with `pnpm borders:shrink` (it deletes fixed entries from both list files, adds none and formats them). Commit the changed files.

A red `ratchet:` line means a list gained an entry: `[<rule name>] <importer> -> <imported>` is the entry. Move a file that has a break and its entry changes name, so the move reads as a new break; fix the break in the same PR.

## The ratchet

`scripts/check-ratchet.mjs` (tested in `scripts/check-ratchet.test.mjs`) compares each list in `scripts/ratchet-lists.json` with the merge-base of `HEAD` and `origin/main`. An entry that the merge-base does not have fails, and so does a higher `count` in an ESLint suppressions list. A list that shrinks passes.

- **A list** has a `file`, a `format` (`dependency-cruiser` or `eslint-suppressions`; a new format is one function in `check-ratchet.mjs`) and `groups`: every rule name (or ESLint rule id) the list holds, each with its kind.
- **The kinds** (#3959): `short` holds old breaks that get fixed and ends empty; `guarded` holds old breaks that go only when their file changes for another reason; `allow` holds sites that are on purpose. On every kind a new break is red and the list may only shrink.
  The check treats the kinds alike: it reads the kind to validate the descriptor and nothing else, so a `guarded` entry is not exempt from the ratchet and is not removed by the tool. The kind says how an entry leaves: a `short` entry is fixed in a ticket of its own (`web-lib-deep-import` and `web-lib-test-through-entry`: every one is an import into `lib/effect/services` or `lib/effect/schemas`, and #3989 empties both lists), a `guarded` one is fixed by the PR that touches its file for another reason (the `tests/` moves of the module rules, the sibling pairs), and a reviewer is the one who asks for it.
- **A new rule** is added in the same PR as its old breaks: declare the group in `scripts/ratchet-lists.json` and run the rule's baseline once (`pnpm exec depcruise apps packages scripts/sanity-ops --config .dependency-cruiser.cjs --ts-config apps/web/tsconfig.json --baseline .dependency-cruiser-known-violations.json`; for the two script rules, `node scripts/check-modules.mjs --baseline` from the repo root writes `.module-borders-known-violations.json`). A group the merge-base did not declare may gain entries; from the next PR on it is frozen. An entry in a group the file does not declare fails. Known limit: a group the merge-base did not have may be seeded freely, so renaming a rule re-seeds its breaks without a red check. A reviewer must check every renamed group in `scripts/ratchet-lists.json`.
- **An ESLint list** is `eslint-suppressions.json` of a workspace (`apps/web`, `apps/api`), as `eslint --suppress-rule <id>` writes it. Its groups are rule ids: `kcvv/no-mock-own-module` (#3968, guarded), the three `kcvv/no-off-ramp-*` rules of `apps/web` (guarded: a call site goes when its file changes for another reason), and the Effect bans of #3977 (`kcvv/effect-service-shape`, `kcvv/no-live-layer-name`, `kcvv/no-own-error-class` in both workspaces; `kcvv/no-throw-in-effect-service`, `kcvv/no-direct-time`, `kcvv/no-global-fetch`, `kcvv/no-service-yield-outside-group` and `kcvv/no-or-die-in-handler` in `apps/api`; `kcvv/unstable-rethrow-first`, `kcvv/no-bare-catch-to-empty`, `kcvv/no-try-around-run-promise` and `kcvv/or-die-needs-reason` in `apps/web`: all short). A short Effect entry goes in the slice ticket that moves its service, and the slice removes it with `eslint . --prune-suppressions`. These lists count per file and rule, so in a listed file swapping one own-module mock for another passes and a mock added on top fails.
- **A new list** is registered in `scripts/ratchet-lists.json`. It leaves the ratchet only by being deleted. `packages/api-contract` has no list: its Effect bans (#3977) found no old site, and a break there is fixed at the site.
- **The merge-base.** Locally it is `git merge-base HEAD origin/main`. A checkout without `origin/main` fetches it. CI checks out a pull request as one merge commit with no history: there `git merge-base` finds nothing, and the ratchet compares with the tip of `origin/main`, which is the merge's first parent. If that fails on an entry you did not add, rebase on `origin/main`. `RATCHET_BASE` names another base: `<remote>/<branch>` for a remote that exists (`origin/main`; fetched when missing), or a ref that resolves (a local branch, a tag, a commit). Anything else fails with a message that says so. Turbo runs several lints at once and each may fetch: a fetch that fails is retried twice and forgiven when the ref is there afterwards.
- **Turbo.** `lint` hashes the root config, the lists, the shared ESLint rules `scripts/no-mock-own-module.mjs` and `scripts/effect-rules.mjs` and the packages' `package.json` (`turbo.json`), so a change there is never served from the cache.
