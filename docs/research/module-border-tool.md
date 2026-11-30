# Which tool enforces module borders in this monorepo?

> Research for [#3939](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3939), child of the map
> [#3936](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3936). Written 2026-11-30.
> Measured on `origin/main` at `d4e2babf1`, in a throwaway worktree, on an Apple M1 Pro with Node
> 24.22.3. **Nothing was installed in the repo.** The dependency-cruiser config lived in the session
> scratchpad and ran through `pnpm dlx` (dependency-cruiser 18.9.0 with typescript 6.0.3). The ESLint
> numbers come from a temporary config file that was deleted after the run.

## Answer

1. **Pick dependency-cruiser.** It is the only candidate that expresses all six rules, cycles
   included, and it checks all eight workspaces as one graph in **2.3 to 2.8 s**.
2. It needs no type information. It resolves `@/…` from `apps/web/tsconfig.json` through its
   `--ts-config` option: 0 unresolved imports of our own code in 2 045 modules.
3. Matt Pocock's config carries over almost unchanged. Its `$1` back-reference gives "free inside
   one module, entry point only from outside" in one rule for all 25 feature folders.
4. It costs one new devDependency, a second command chained inside each workspace's `lint` script,
   and no editor squiggles or pre-commit check. It reports file pairs, not line numbers.
5. The tool is not the hard part. The count for rule 1 is **69, 370 or 477** depending on what
   counts as a feature folder's entry point, and that is a decision for the map, not for this note.

## The four rules and where they come from

Matt Pocock's `setup-ts-deep-modules` skill installs dependency-cruiser and states four rules, all
errors: entry-point boundary, intra-package freedom, tests through the entry points, no cycles
([SKILL.md](https://github.com/mattpocock/skills/blob/adadb05629fd2a12717e1db6b4aa698116b6c3c9/skills/in-progress/setup-ts-deep-modules/SKILL.md)).
In his shape the public surface is **every root file** of a package, and any subfolder is private:
"The public surface is the package's root files, not one designated `index.ts`" (same file). The
config is
[dependency-cruiser.config.cjs](https://github.com/mattpocock/skills/blob/adadb05629fd2a12717e1db6b4aa698116b6c3c9/skills/in-progress/setup-ts-deep-modules/dependency-cruiser.config.cjs):
five `forbidden` rules, with layering ("which packages may depend on which") left as a commented
stub. Rules 5 and 6 of the ticket are that layering.

His `codebase-design.md` ranks the options for enforcing an interface: "Effect is the best and
dependency-cruiser the second-best"
([codebase-design.md](https://github.com/mattpocock/skills/blob/adadb05629fd2a12717e1db6b4aa698116b6c3c9/docs/engineering/codebase-design.md)).

## Definitions used for the measurement

- **Module, kind 1: a workspace package.** `packages/api-contract`, `packages/sanity-schemas`,
  `packages/sanity-studio`. Entry points are the five files their `package.json` `exports` name.
- **Module, kind 2: a feature folder.** Each of the 25 immediate children of
  `apps/web/src/components`. The repo has no single rule for their entry point, so three
  definitions were measured:
  - **A, barrel only:** only the folder's own `index.ts` is public. 10 of 25 folders have one.
  - **B, Pocock:** every root file of the feature folder is public, every subfolder is private.
  - **C, as built:** root files, plus the `index.ts` of a component folder one level down
    (`components/match/MatchEvents/index.ts`). 161 of the 182 component folders have that index.
- **Not treated as modules:** the folders under `apps/api/src`, `apps/web/src/lib` and
  `apps/web/src/app`. See the open questions.
- **Test file:** a name ending in `.test.*` or `.spec.*`, anything under `__tests__/`,
  `__mocks__/`, `test-helpers/`, `apps/web/test/` or `apps/web/tests/`.
- **Stories are ordinary code.** A `*.stories.tsx` file counts as a non-test importer.
- **A violation is one importer file paired with one imported file.** Two import lines between the
  same two files count once. Type-only imports count (`tsPreCompilationDeps: true`), except where
  the table says "runtime".
- **Excluded from the scan:** `node_modules`, `.next`, `dist`, `storybook-static`, `.turbo`,
  `coverage`, `.sanity`. Rules 1, 5 and 6 exclude test importers, because rule 3 counts them.
  Rule 5 includes them.

## Rule by tool: can it be expressed?

None of the four tools needs type information. All work from the import statement, three of them
after resolving it to a file.

| Rule                           | dependency-cruiser                                      | `eslint-plugin-boundaries`                                  | `import/no-restricted-paths`                           | core `no-restricted-imports`                      |
| ------------------------------ | ------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------- |
| 1 entry point only             | Yes. `to.path` on internals, `to.pathNot` on entries    | Yes. Element per folder, `fileInternalPath` names the entry | Partly. One zone per feature folder, entry in `except` | Weak. Matches the written string, not the file    |
| 2 free inside a module         | Yes. `$1` from `from.path` reused in `to.pathNot`       | Yes, by default: same-element imports are skipped           | Yes, as a side effect of one zone per folder           | Only by one config block per folder               |
| 3 tests through the entry      | Yes. Same rule with a test pattern in `from.path`       | Yes. File category `test` in a policy                       | Partly. Zone `target` can be a test glob               | Weak, same reason as rule 1                       |
| 4 no cycles                    | Yes. `circular: true`; `viaOnly` drops type-only cycles | **No.** The plugin has no cycle rule                        | No. Sister rule `import/no-cycle` does it              | No                                                |
| 5 no app-to-app                | Yes. `^apps/([^/]+)/` to `^apps/` minus `^apps/$1/`     | Yes, if ESLint sees the other app as a local element        | Yes. Zone `target` one app, `from` the others          | Partly. Pattern on `../../../web/**` strings      |
| 6 `lib` not to `components`    | Yes. Two paths                                          | Yes. Two element types and one policy                       | Yes. Two zones (measured, see below)                   | Partly. `@/components/**` only; relative slips by |
| Alias `@/…`                    | Resolved through `--ts-config` (measured)               | Resolved by `eslint-import-resolver-typescript`             | Resolved by the same resolver (measured)               | **Not resolved.** Plain text match                |
| Known-violation list (ratchet) | `--ignore-known` plus a baseline file                   | ESLint bulk suppressions                                    | ESLint bulk suppressions                               | ESLint bulk suppressions                          |
| Editor and pre-commit          | No                                                      | Yes                                                         | Yes                                                    | Yes                                               |
| Reports a line number          | No, file pairs only                                     | Yes                                                         | Yes                                                    | Yes                                               |

Sources, all read 2026-11-30:

- **dependency-cruiser.** Group matching: "You can reference the part matched between brackets by
  using `$1` in `path` and `pathNot` rules"
  ([rules-reference.md, "group matching"](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md#group-matching)).
  Cycles and `viaOnly`
  ([rules-reference.md, "circular"](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md#circular)).
  Aliases: use `tsConfig` "if you have `baseDir`/ `paths` keys in your `tsconfig`"
  ([options-reference.md, "tsConfig"](https://github.com/sverweij/dependency-cruiser/blob/main/doc/options-reference.md#tsconfig-use-a-typescript-configuration-file-project)).
  Type-only imports are ignored unless `tsPreCompilationDeps` is on, and turning it on "will make
  cruising typescript code bases faster"
  ([options-reference.md, "tsPreCompilationDeps"](https://github.com/sverweij/dependency-cruiser/blob/main/doc/options-reference.md#tsprecompilationdeps)).
  Baseline: `--ignore-known` and `--baseline`
  ([cli.md](https://github.com/sverweij/dependency-cruiser/blob/main/doc/cli.md#--ignore-known-ignore-known-violations)).
  It needs a TypeScript compiler it can load: versions 2 to 6 work, 7.0 does not, 7.1 and later do
  ([faq.md](https://github.com/sverweij/dependency-cruiser/blob/main/doc/faq.md#q-does-dependency-cruiser-work-with-typescript-7-the-native-compiler)).
  The FAQ recommends a local devDependency over `npx`, so that it uses the project's compiler
  (same file, "Should I run dependency-cruiser as a global install").
- **`eslint-plugin-boundaries`** 7.4.5. "The plugin ships four active rules": `dependencies`,
  `no-unknown-files`, `no-unknown-dependencies`, `no-ignored-dependencies`; none is a cycle rule
  ([rules.md](https://github.com/javierbrea/eslint-plugin-boundaries/blob/master/packages/website/docs/rules/rules.md)).
  `boundaries/entry-point` is deprecated in favour of `boundaries/dependencies`
  ([entry-point.mdx](https://github.com/javierbrea/eslint-plugin-boundaries/blob/master/packages/website/docs/rules/entry-point.mdx)).
  "A dependency is skipped when … it is internal to the same element", and a captured folder name
  can be reused in the target selector
  ([dependencies.md](https://github.com/javierbrea/eslint-plugin-boundaries/blob/master/packages/website/docs/rules/dependencies.md)).
  Aliases need `eslint-import-resolver-typescript`, which "automatically detects custom path
  mappings defined in your `tsconfig.json`"
  ([typescript-support.md](https://github.com/javierbrea/eslint-plugin-boundaries/blob/master/packages/website/docs/guides/typescript-support.md)).
  Its monorepo guide assumes "eslint is executed from the monorepo root"
  ([monorepo-setup.md](https://github.com/javierbrea/eslint-plugin-boundaries/blob/master/packages/website/docs/guides/monorepo-setup.md));
  here ESLint runs once per workspace, from that workspace. Peer range `eslint >=6.0.0`; the plugin's
  own repo develops against ESLint 9.39.5
  ([package.json](https://github.com/javierbrea/eslint-plugin-boundaries/blob/master/packages/eslint-plugin/package.json)).
- **`import/no-restricted-paths`.** A zone is a `target`, a `from` and an optional `except`; `from`
  "is NOT matched literally against the import path string … it's matched against the path to the
  imported file after it's been resolved"
  ([no-restricted-paths.md](https://github.com/import-js/eslint-plugin-import/blob/main/docs/rules/no-restricted-paths.md)).
  Zones are static globs with no back-reference, so "another feature's internals" takes one zone per
  feature folder; a flat config is JavaScript, so a loop can generate the 25. `import/no-cycle`
  "ignores type-only imports" and "is comparatively computationally expensive"
  ([no-cycle.md](https://github.com/import-js/eslint-plugin-import/blob/main/docs/rules/no-cycle.md)).
  The plugin is already installed, but only in `apps/web`, as a dependency of `eslint-config-next`,
  which also sets the TypeScript resolver. The installed 2.32.0 declares ESLint up to `^9` as peer;
  the repo runs ESLint 10.15.0.
- **Core `no-restricted-imports`.** `paths` "takes exact import paths"; `patterns` are
  gitignore-style globs or regular expressions over the import string
  ([no-restricted-imports](https://eslint.org/docs/latest/rules/no-restricted-imports#patterns)).
  It never resolves a file, so `@/components/match/types` and `../../components/match/types` are two
  different strings. It is in use today for one rule, at `apps/web/eslint.config.mjs:660`.

## Measured violations on `origin/main`

Tool: dependency-cruiser 18.9.0, one run over `apps`, `packages` and `scripts/sanity-ops`:
2 045 modules, 5 142 dependencies.

| Rule                                                  |           Count | Three examples (importer `file:line`, then the file it reaches)                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------- | --------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1 package entry point, from any workspace             |               0 | none                                                                                                                                                                                                                                                                                                                                                                                       |
| 1 feature entry point, definition A                   |             477 | 244 from outside `components`, 233 across features. `apps/web/src/app/(landing)/(home)/loading.tsx:43` to `home/FeaturedUitgelichtRow/index.ts`; `apps/web/src/components/article/ArticleBody/ArticleBody.tsx:18` to `design-system/DownloadButton/index.ts`; `apps/web/src/components/article/ArticleBody/ArticleBody.stories.tsx:5` to `related/RelatedRow/index.ts`                     |
| 1 feature entry point, definition B                   |             370 | 183 from outside, 187 across features. Same three files as A                                                                                                                                                                                                                                                                                                                               |
| 1 feature entry point, definition C                   |              69 | 45 from outside, 24 across features; 7 of the 69 importers are stories. `apps/web/src/app/(main)/club/ultras/page.tsx:6` to `design-system/Button/button-styles.ts`; `apps/web/src/components/darts/DartsSignup/DartsSignup.tsx:30` to `club/MembershipForm/TurnstileWidget.tsx`; `apps/web/src/components/sponsors/SponsorTiers/SponsorTiers.tsx:2` to `team/SquadGrid/PersonCardRun.tsx` |
| 2 free imports inside a module                        |               0 | A permission, not a ban. Checked: none of the rule-1 violations has importer and target in the same feature folder                                                                                                                                                                                                                                                                         |
| 3 tests, another module's internals, packages         |               0 | none                                                                                                                                                                                                                                                                                                                                                                                       |
| 3 tests, another module's internals, features (A/B/C) |    48 / 27 / 16 | Under C: `apps/web/src/app/__tests__/reservation-never-links.test.tsx:97` to `calendar/CalendarAgenda/CalendarAgenda.tsx`; `apps/web/src/components/layout/nav-reachability.test.ts:39` to `club/ClubEditorialHub/ClubEditorialHub.tsx`; `apps/web/src/components/organigram/HubSearch/HubSearch.test.tsx:37` to `hulp/TeamCard/team-card.fixture.ts`                                      |
| 3 tests, own module's internals, packages             |              73 | 10 in `api-contract`, 63 in `sanity-studio`. `packages/api-contract/src/darts-facts.test.ts:2`; `packages/api-contract/src/schemas/common.test.ts:3`; `packages/api-contract/src/schemas/darts.test.ts:3`                                                                                                                                                                                  |
| 3 tests, own module's internals, features (A/B/C)     | 345 / 286 / 281 | `apps/web/src/components/article/ArticleBody/ArticleBody.test.tsx:4`; `apps/web/src/components/article/ArticleBody/qaBlocksToTailSection.test.ts:3`; `apps/web/src/components/analytics/PageViewTracker.test.tsx:3` (A only)                                                                                                                                                               |
| 4 cycles, type-only imports included                  |              18 | 13 in `apps/web`, 5 in `apps/api`. `apps/api/src/cache/daily-ceiling.ts:2` and `apps/api/src/cache/kv-cache.ts`; `apps/api/src/cache/kv-cache.ts:18` and `apps/api/src/psd/background.ts`; `apps/web/src/components/design-system/Button/Button.tsx:6` and its `button-styles.ts`, which imports a type back                                                                               |
| 4 cycles, runtime imports only                        |               6 | All in `apps/web`. `apps/web/src/components/search/SearchFilters.tsx:9` and `SearchInterface.tsx`; `apps/web/src/components/article/ArticleBody/ArticleBody.tsx:33` through `blocks/EventFactInline`; `apps/web/src/components/article/ArticleBody/QaTailSection.tsx:2` through `blocks/QaBlock` and `QARow`                                                                               |
| 5 app to app                                          |               3 | `apps/api/src/handlers/darts.ts:10`, `apps/api/src/forms/darts-emails.ts:8`, `apps/api/src/forms/darts-emails.test.ts:4`, all to `apps/web/src/data/darts.json`. Package to app: 0                                                                                                                                                                                                         |
| 6 `lib` to `components`                               |              11 | `apps/web/src/lib/mappers/match.mapper.ts:9` to `match/types.ts`; `apps/web/src/lib/server/match-data.ts:7` to `match/transform.ts`; `apps/web/src/lib/repositories/event.repository.ts:6` to `event/event-type-style.ts`. Another 6 from test files under `lib`                                                                                                                           |
| 6 `lib` to `app`                                      |               0 | none                                                                                                                                                                                                                                                                                                                                                                                       |
| Extra: `components` to `app`                          |              17 | 10 of the 17 importers are stories. `apps/web/src/components/calendar/CalendarWidget/CalendarWidget.tsx:30` to `kalender/utils.ts`; `apps/web/src/components/calendar/calendar-mocks.ts:4` to the same file; `apps/web/src/components/club/BestuurPage/BestuurPage.stories.tsx:10` to `club/bestuur/loading.tsx`                                                                           |

Reading the table:

- **The repo already follows definition C.** Of the 319 non-test file pairs that cross from one
  feature folder to another, 24 reach past a root file or a component-folder index.
- **Rule 3's "own internals" half is every co-located unit test.** `Foo.test.tsx` beside `Foo.tsx`
  imports `./Foo`. Pocock's rule assumes tests in a `tests/` folder that go through the entry point.
  Only the cross-module half (16 under C) is a border problem today.
- **The 6 runtime cycles are two knots:** `ArticleBody` with three of its blocks, and the three
  search components. `SearchFilters.tsx:9` imports a type without `import type`, so that one may
  vanish with a keyword.
- **Checks against the map's numbers.** `lib` to `components` 11 and the `darts.json` import match.
  The map's "57 cross-feature imports" was not reproduced: this run finds 319 non-test file pairs
  across features, 82 without `design-system` as target, 68 without stories too. The map's "21 into
  `@/app/`" compares with 17 from `components` plus 0 from `lib`.

### ESLint, measured as a bonus (apps/web only)

A temporary flat config extended `apps/web/eslint.config.mjs` with rule 6 written twice.

| Rule under ESLint 10.15.0                                         | Violations               | Wall time for `eslint .` |
| ----------------------------------------------------------------- | ------------------------ | -----------------------: |
| Today's config, nothing added                                     | n/a                      |                   17.8 s |
| `import/no-restricted-paths`, `./src/lib` from components and app | 11, plus 6 in test files |                   19.6 s |
| `no-restricted-imports`, patterns `@/components/**`, `@/app/**`   | 11, plus 6 in test files |               (same run) |
| `import/no-cycle` added                                           | none: stopped unfinished |     over 10 min, stopped |

Both ESLint rules find the same 11 and 6 as dependency-cruiser. Core `no-restricted-imports` ties
only because every one of those imports is written with the alias. The `import/no-cycle` run was
killed by hand after 10 minutes without output, so it has no count; dependency-cruiser found the
cycles in under 3 seconds. Part of that run overlapped with other measurements on the same machine.

## How the pick runs inside `lint` and CI

The gate is four Turbo task names, so the check goes inside each workspace's existing `lint` script.
No new task, no workflow edit.

- `turbo.json:27` defines `lint` with `dependsOn: ["^build"]` and nothing else.
- `.github/workflows/ci.yml:186`, `:241`, `:257` and `:265` already run `turbo lint` for every
  workspace.
- `apps/web/package.json:12` is the web script; the other seven workspaces have `"lint": "eslint ."`.

Sketch, not applied anywhere:

```json
{
  "scripts": {
    "lint": "eslint . --ignore-pattern 'src/__wiring-probes__/' && depcruise --config ../../.dependency-cruiser.cjs --ts-config tsconfig.json apps/web"
  }
}
```

```javascript
// One config at the repo root, shared by every workspace.
module.exports = {
  forbidden: [
    /* the rules, written as repo-root paths: ^apps/web/src/components/([^/]+)/ */
  ],
  options: {
    baseDir: __dirname, // every workspace reports the same repo-root paths
    tsPreCompilationDeps: true,
    doNotFollow: { path: "node_modules" },
  },
};
```

What was checked: with `baseDir` set to the repo root, a run started from inside each of six
workspaces gave the same counts as the whole-repo run (`apps/web`: 69, 6 runtime cycles, 11;
`apps/api`: 3 and 5 cycles). `baseDir` has no command-line flag
([options-reference.md](https://github.com/sverweij/dependency-cruiser/blob/main/doc/options-reference.md#basedir-specify-a-directory-to-cruise-from)),
and `--ts-config` is read from the working directory, not from `baseDir`: a repo-root path failed
with `TS5083` until it was made absolute.

Wiring details the build ticket must settle:

- **Turbo cache.** `lint` has no `inputs`, so a package's hash holds its own files only. A root
  config file needs an entry such as `$TURBO_ROOT$/…` in `lint`'s `inputs`, the pattern
  `turbo.json` already uses for `@kcvv/web#test`. Without it, a rule change serves a cached green.
- **Existing violations.** Either fix them in the same change or commit a baseline file made with
  `--baseline` and run with `--ignore-known`. `apps/web` already keeps an ESLint list of the same
  kind (`apps/web/eslint-suppressions.json`, 108 files); the dependency-cruiser file would be a
  second one.
- **knip.** CI runs `pnpm run knip` on dependencies and binaries. The `depcruise` binary must be a
  devDependency of every workspace whose script calls it, or of the root if knip accepts that.
- **Not in lint-staged.** The root `package.json` lint-staged block runs ESLint per staged file. A
  graph check does not fit there, so a border violation shows at the gate, not at commit.
- **Release age.** `pnpm-workspace.yaml` holds back packages younger than three days. 18.9.0 was
  published on 2026-11-22.

## Run time, measured

| Run                                                             | Wall time                     |
| --------------------------------------------------------------- | ----------------------------- |
| dependency-cruiser, all workspaces, all rules, three runs       | 2.79 s, 2.40 s, 2.29 s        |
| dependency-cruiser, `apps/web` only                             | 2.05 s                        |
| dependency-cruiser, per workspace, started inside the workspace | 0.7 s to 3.0 s (machine busy) |
| First run, including the `pnpm dlx` download                    | 4.9 s                         |
| `eslint .` in `apps/web` today                                  | 17.8 s                        |

Every dependency-cruiser time includes `pnpm dlx` start-up. No cache was used; the tool has a
`--cache` option that was not needed.

## Open questions

1. **Which entry-point definition for a feature folder?** A, B or C decides between 477, 370 and 69
   violations. It belongs to the map's "deep-module layout for `apps/web/src/components`".
2. **Does rule 3 apply to co-located tests?** As Pocock writes it, 281 to 345 web test files and 73
   package test files break it by importing the file beside them. The cross-module half is 16.
3. **Do type-only cycles count?** 18 with them, 6 without.
4. **Are the folders under `apps/api/src` modules?** They were not measured as modules. Neither
   were `apps/web/src/lib` and `apps/web/src/app`.
5. **Are stories a third importer class?** They are 7 of the 69 under C and 10 of the 17
   `components` to `app` imports.
6. **One run per workspace, or one root run?** The sketch above keeps the four task names. A root
   Turbo task would be faster to wire but the root `lint` script is `turbo lint` today.

## What could not be measured

- **`vi.mock("@/…")` strings.** dependency-cruiser reads import and require statements. A mocked
  module path is a string argument, so the 113 test files the map names reach internals this run
  does not see. Its `exoticRequireStrings` option covers renamed `require` functions, not this
  ([options-reference.md](https://github.com/sverweij/dependency-cruiser/blob/main/doc/options-reference.md#exotic-ways-to-require-modules---exoticrequirestrings)).
- **`eslint-plugin-boundaries` was not run.** Its column in the comparison is from its docs. Whether
  it works on ESLint 10 and with one ESLint run per workspace is untested.
- **Line numbers** in the examples are the first line in the importer that names the target's
  specifier. dependency-cruiser itself reports file pairs only.
- **dependency-cruiser with `tsgo`.** The run used classic `typescript` 6.0.3, which every workspace
  keeps installed. Its behaviour with TypeScript 7 is from the FAQ, not from a run.
