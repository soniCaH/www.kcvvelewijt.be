# Prose-rules ledger

The 227 rules that live only in prose and that a tool could check (#3946), with the end state of each (#3969, check 5 of #3941). It is the living copy of the research file `prose-rules-ledger.md` on branch `research/prose-rules-ledger` (commit `d2ababafa`); that branch is never merged and the research docs are frozen. The 28 rulings of #3959 are applied: a ruled rule carries its new sentence, and a rule the ruling dropped says so.

`pnpm lint:prose-rules` (`scripts/check-prose-rules.mjs`, tested in `scripts/check-prose-rules.test.mjs`) runs in CI beside `pnpm lint:doc-paths`. It fails on a row with no state, on a state that is not one of the four forms below, on a duplicate or missing row id, and on a `check:` that points at nothing.

## The four states

Every row ends in exactly one, in its last cell:

| State                    | Meaning                                                                                                           |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `check: <target>`        | A tool holds the rule today. The target must exist (see the three forms below).                                   |
| `ticket: #N`             | A ticket builds the check. `N` is checked for shape only (`#` and digits); the script does not look the issue up. |
| `cannot check: <reason>` | No cheap check exists. The reason says why.                                                                       |
| `dropped: <ruling>`      | The rule is gone, with the ruling that dropped it (for example `dropped: #3959 R40 ...`).                         |

A `check:` target has one of three forms, and the script verifies each against the tracked files:

- **An ESLint rule id**, for example `check: kcvv/no-let`. A tracked `eslint.config.mjs` must have the id as a rules key with a level that is not `off`. A `kcvv/<name>` id must also be a rule the `kcvv` plugin object in that config registers.
- **A dependency-cruiser rule**, written `depcruise/<rule name>`, for example `check: depcruise/no-circular`. The root `.dependency-cruiser.cjs` must name the rule (`name: "<rule name>"`). The rules and their lists: `docs/agents/module-borders.md`.
- **A test**, written `<path>::<test name>`, for example `check: apps/web/test/vr/structural-assertions.test.ts::every story file carries vr`. The path must be a tracked `*.test.*` or `*.spec.*` file, and the name must be the first string argument of a `test(`, `it(` or `describe(` call (a `.skip` or `.todo` call does not count).

When a ticket builds its check, it flips its rows by editing the last cell of each row, one line per row. The table is not padded (`prettier-ignore`), so that edit is a one-line diff.

## Rows

<!-- prettier-ignore -->
| #   | Rule | Source | State |
| --- | ---- | ------ | ----- |
| R01 | No `eslint-disable` comments; fix the site. | `docs/agents/ralph.md:124`, `apps/web/CLAUDE.md:139` | ticket: #3999 |
| R02 | A story uses no non-null assertion on a fixture lookup. | `apps/web/CLAUDE.md:42` | ticket: #4007 |
| R03 | Branching on a discriminated union is exhaustive (the `switch` form). | `apps/web/CLAUDE.md:133` | cannot check: needs type-aware ESLint (`switch-exhaustiveness-check`) for 0 breaks in five workspaces, and #3941 ruled a forced `assertNever` is not required (#3946). |
| R04 | The BFF secret is never read in a `"use client"` file. | `apps/api/CLAUDE.md:134` | check: kcvv/server-only-env |
| R05 | A story's type is `StoryObj<typeof meta>`, not `StoryObj<typeof Component>`. | `apps/web/CLAUDE.md:41` | ticket: #4007 |
| R06 | Story handlers use `fn()`, never `argTypes: { x: { action } }`. | `apps/web/CLAUDE.md:40` | check: kcvv/no-story-argtypes-action |
| R07 | No `as unknown as` cast in story args. | `apps/web/CLAUDE.md:43` | ticket: #4007 |
| R08 | A story title starts with `Foundation/`, `UI/`, `Features/<Domain>/`, `Layout/` or `Pages/`. | `apps/web/CLAUDE.md:49`, `apps/web/CLAUDE.md:59` | check: kcvv/story-title-group |
| R09 | Never wrap `runPromise` in `try/catch` in a Server Component (two named exceptions). | `apps/web/CLAUDE.md:125` | check: kcvv/no-try-around-run-promise |
| R10 | Never a bare per-fetch `Effect.catch(() => Effect.succeed([]))`. | `apps/web/CLAUDE.md:127`, `docs/agents/code-patterns.md:17` | check: kcvv/no-bare-catch-to-empty |
| R11 | No web-side data cache in front of a BFF read. | `apps/web/CLAUDE.md:128` | check: kcvv/no-unstable-cache |
| R12 | A PSD id from a URL goes through `parsePsdId`, never `parseInt`. | `apps/web/CLAUDE.md:137` | check: kcvv/no-parse-int |
| R13 | One function decides `kind`: `matchRowKind()`. Code that holds a raw match calls it; code that holds a view-model reads `.kind`. | `apps/web/CLAUDE.md:134`, `docs/domain-reference.md:65` | check: kcvv/no-match-row-kind-import |
| R14 | No E2E spec skips on data (`test.skip` for a viewport is fine). | `docs/agents/testing-ops.md:129` | check: kcvv/no-e2e-data-skip |
| R15 | E2E asserts no geometry. | `apps/web/CLAUDE.md:219` | ticket: #4008 |
| R16 | Never raise a test's timeout to make room. | `apps/web/CLAUDE.md:233`, `.claude/CLAUDE.md:65` | ticket: #4008 |
| R17 | No `S.Unknown` in api-contract or in PSD schemas (the `S.Array(S.Unknown)` wrapper is fine in `apps/api` only). | `packages/api-contract/CLAUDE.md:38`, `apps/api/CLAUDE.md:255`, `.claude/skills/kcvv-stack/SKILL.md:15` | check: kcvv/no-schema-unknown |
| R18 | No `.js` extension in an api-contract import. | `packages/api-contract/CLAUDE.md:46`, `.claude/skills/kcvv-stack/SKILL.md:73` | check: kcvv/no-js-extension-import |
| R19 | An HTTP error's status is never a bare third argument `{ status }`. | `packages/api-contract/CLAUDE.md:48` | check: kcvv/no-bare-status-third-arg |
| R20 | HttpApi groups live in the contract's `api` folder. | `packages/api-contract/CLAUDE.md:44`, `docs/agents/code-patterns.md:8` | check: kcvv/http-api-group-in-api-folder |
| R21 | `apps/web/src/lib/effect/schemas/` holds re-exports only. | `packages/api-contract/CLAUDE.md:43` | ticket: #3989 |
| R22 | No club-id literal `1235` in `apps/api`. | `docs/agents/code-patterns.md:19` | check: kcvv/no-club-id-literal |
| R23 | Every KV access goes through `KvCacheService`. | `apps/api/CLAUDE.md:270`, `docs/agents/api-ops.md:235` | check: kcvv/no-raw-kv-access |
| R24 | Never rate-limit off `Date.now()` inside the `PsdGate` Durable Object. | `apps/api/CLAUDE.md:271` | ticket: #3988 |
| R25 | No CORS middleware on the worker. | `apps/api/CLAUDE.md:131` | check: kcvv/no-cors |
| R26 | An Effect service has no `throw`: errors are typed in the error channel. | `docs/agents/code-patterns.md:7` | check: kcvv/no-throw-in-effect-service |
| R27 | `defineType` / `defineField` only in `packages/sanity-schemas`. | `apps/studio/CLAUDE.md:16`, `packages/sanity-studio/CLAUDE.md:12`, `apps/studio/README.md:5` | check: kcvv/no-define-schema-outside-schemas |
| R28 | The schema package stays React-free. | `packages/sanity-studio/CLAUDE.md:12`, `packages/sanity-schemas/README.md:16` | check: kcvv/no-react-import |
| R29 | A studio's dataset is hardcoded, never read from env. | `apps/studio/CLAUDE.md:26`, `apps/studio-staging/CLAUDE.md:21`, `apps/studio/README.md:13` | check: kcvv/no-env-dataset |
| R30 | The staging studio never points at the production site. | `apps/studio-staging/CLAUDE.md:25`, `apps/studio/CLAUDE.md:25` | check: kcvv/no-production-site |
| R31 | A validator never changes anything. It may be async only to read the dataset. | `packages/sanity-schemas/CLAUDE.md:58`, `packages/sanity-studio/CLAUDE.md:90` | check: kcvv/no-mutating-validator |
| R32 | Every `Rule.required()` carries a teaching `.error(...)`. | `packages/sanity-schemas/CLAUDE.md:92`, `packages/sanity-studio/CLAUDE.md:122` | ticket: #4000 |
| R33 | An image field name says what the picture is. Never `image`, `mainImage`, `picture`, `img`. | `packages/sanity-schemas/CLAUDE.md:52` | ticket: #4001 |
| R34 | An inline `prepare` has at most 3 statements. A longer one goes to `src/preview/<schema>-preview.ts`. | `packages/sanity-schemas/CLAUDE.md:62` | ticket: #4000 |
| R35 | A barrel has no default export. | `packages/sanity-studio/CLAUDE.md:111` | check: kcvv/no-default-export-in-barrel |
| R36 | Migrations are never reachable from the Studio package's root barrel. | `packages/sanity-studio/CLAUDE.md:103`, `packages/sanity-studio/CLAUDE.md:112` | check: depcruise/studio-migrations-not-in-root-barrel |
| R37 | The Studio package does not import a studio app's internals. | `packages/sanity-studio/CLAUDE.md:86` | check: depcruise/package-not-to-app |
| R38 | Every `UI/` and `Features/` story file sets `tags: ["autodocs"]`. | `apps/web/CLAUDE.md:44`, `apps/web/CLAUDE.md:28` | check: apps/web/test/vr/story-source-rules.test.ts::every UI/ and Features/ story file sets tags autodocs on its meta (R38) |
| R39 | A design-system component has a story titled `UI/<Name>` and is in the barrel. | `apps/web/CLAUDE.md:28`, `apps/web/CLAUDE.md:100`, `docs/design/mockups/phase-3-b-editorial-hero/announcement-locked.md:137` | check: apps/web/test/vr/story-source-rules.test.ts::every design-system component folder has a story titled UI/Name and a barrel line (R39) |
| R40 | Dropped by #3959: the icon grid generates itself from every export of `apps/web/src/lib/icons.redesign.ts`; the `CLAUDE.md` step and the "representative subset" line are deleted. | `apps/web/CLAUDE.md:29`, `apps/web/src/stories/foundation/SpacingAndIcons.mdx:94` | dropped: #3959 R40 (the icon grid generates itself from every export of `icons.redesign.ts`) |
| R41 | A new colour or type token gets its Foundation MDX entry. | `apps/web/CLAUDE.md:34`, `apps/web/CLAUDE.md:35` | ticket: #4003 |
| R42 | `vr: { disable: true }` carries the four-line comment (reason, repro, approver, date). | `docs/agents/testing-ops.md:695`, `docs/agents/testing-ops.md:735` | ticket: #4007 |
| R43 | A `vr-skip` tag has its reason on a comment line. | `docs/agents/testing-ops.md:814` | ticket: #4007 |
| R44 | No pipe table in an `.mdx` file. | `apps/web/CLAUDE.md:63` | check: apps/web/test/vr/story-source-rules.test.ts::no .mdx file holds a pipe table (R44) |
| R45 | A Foundation page is one `.mdx` with a `<Meta title>`, no `.stories.tsx` wrapper. | `docs/agents/testing-ops.md:644` | check: apps/web/test/vr/story-source-rules.test.ts::every Foundation page is one .mdx with a Meta title and no story wrapper (R45) |
| R46 | No `loading.tsx` or `Suspense` in or above the short-link segment. | `apps/web/CLAUDE.md:9` | check: apps/web/src/app/__tests__/route-rules.test.ts::the short-link segment and the root layout have no loading file and no Suspense (R46) |
| R47 | Every path in `llms.txt` is a live route. | `.claude/CLAUDE.md:61`, `apps/web/PRODUCT.md:69` | check: apps/web/src/app/__tests__/route-rules.test.ts::every path in llms.txt is a live route (R47) |
| R48 | Every page route exports `metadata` or `generateMetadata`. | `apps/web/CLAUDE.md:175` | check: apps/web/src/app/__tests__/route-rules.test.ts::every page route exports metadata or generateMetadata (R48) |
| R49 | Every `trackEvent` name starts with a prefix in the analytics taxonomy. | `apps/web/CLAUDE.md:160`, `apps/web/CLAUDE.md:158`, `docs/analytics-ga4-setup.md:786` | check: apps/web/test/scripts/analytics-taxonomy.test.ts::every trackEvent and eventName literal starts with a prefix of the taxonomy (R49) |
| R50 | A new top-level route gets an E2E smoke test. | `docs/agents/testing-ops.md:250` | ticket: #4008 |
| R51 | `typescript` stays installed in every workspace. | `.claude/CLAUDE.md:84`, `README.md:77` | check: scripts/check-repo-rules.test.mjs::R51 typescript stays installed in every workspace |
| R52 | `turbo.json` has a task for every workspace script, and a source-only one has `outputs: []`. | `.claude/CLAUDE.md:44` | ticket: #4009 |
| R53 | The Playwright version is the same everywhere it is pinned. | `docs/agents/testing-ops.md:225`, `docs/agents/testing-ops.md:275` | check: scripts/check-repo-rules.test.mjs::R53 the Playwright version is the same everywhere it is pinned |
| R54 | A workflow that owns a required check has no `paths` / `paths-ignore` on its triggers. | `docs/agents/branch-protection.md:5`, `docs/agents/testing-ops.md:230` | check: scripts/check-workflow-rules.test.mjs::R54 a workflow that owns a required check has no paths filter on its triggers |
| R55 | Every migration has a facade in both studio folders, and a facade only re-exports. | `apps/studio/CLAUDE.md:62`, `apps/studio-staging/CLAUDE.md:47`, `packages/sanity-studio/CLAUDE.md:99` | check: scripts/check-code-rules.test.mjs::every migration has a facade in both studio folders and each facade only re-exports |
| R56 | Every migration with logic has a test. | `packages/sanity-studio/CLAUDE.md:99` | ticket: #4000 |
| R57 | Both studios' `structure.ts` are identical and their `sanity.config.ts` stay in step. | `apps/studio-staging/CLAUDE.md:29`, `apps/studio/CLAUDE.md:84`, `packages/sanity-studio/CLAUDE.md:47` | ticket: #4000 |
| R58 | A `readOnly` field has a named writer. | `.claude/CLAUDE.md:54`, `docs/domain-reference.md:156` | check: scripts/check-code-rules.test.mjs::every read-only field of the schemas is named by a writer |
| R59 | Every editor-authored document type has a guide entry. | `packages/sanity-studio/CLAUDE.md:127` | ticket: #4000 |
| R60 | A document type declares groups with exactly one `default: true`. | `packages/sanity-schemas/CLAUDE.md:76`, `packages/sanity-studio/CLAUDE.md:120` | ticket: #4000 |
| R61 | A glossary term has its section in the domain reference, or links to a parent section. | `docs/agents/domain.md:31`, `GLOSSARY.md:5` | ticket: #4009 |
| R62 | `@sanity/preview-url-secret` is pinned to an exact version. | `packages/sanity-studio/CLAUDE.md:41` | check: scripts/check-repo-rules.test.mjs::R62 @sanity/preview-url-secret is pinned to an exact version |
| R63 | A secret is never a `[vars]` entry in `wrangler.toml`. | `apps/api/CLAUDE.md:262`, `apps/api/README.md:22`, `apps/api/CLAUDE.md:74` | check: scripts/check-repo-rules.test.mjs::R63 a secret is never a vars entry in wrangler.toml |
| R64 | A narrowed story leaves no baseline PNG behind. | `docs/agents/testing-ops.md:775` | ticket: #4009 |
| R65 | `gh issue list` and `gh pr list` always get `--limit`. | parent `CLAUDE.md:27`, `docs/agents/issue-tracker.md:9` | ticket: #4009 |
| R66 | No `Co-Authored-By` or "Generated with Claude Code" line in a commit. | parent `CLAUDE.md:20` | check: scripts/check-pr-rules.test.mjs::R66 no commit carries a Co-Authored-By or Generated with Claude Code line |
| R67 | A pull request title is a conventional commit with a scope from `commitlint.config.js`. | `docs/agents/ralph.md:120`, parent `CLAUDE.md:19`, `README.md:211`, `.claude/CLAUDE.md:32` | check: scripts/check-pr-rules.test.mjs::R67 a pull request title is a conventional commit with a scope from commitlint.config.js |
| R68 | A pull request body closes its issue with `Closes #N`; a pull request that is one part of an issue says `Part of #N` instead (`docs/agents/issue-tracker.md`). GitHub's own reading applies: a keyword in a code fence or an inline code span does not count, and `owner/repo#N` or the issue URL of this repository does. | parent `CLAUDE.md:28`, `.claude/commands/tdd.md:103` | check: scripts/check-pr-rules.test.mjs::R68 a pull request body closes its issue with Closes #N |
| R69 | A pull request that changes baselines has a `## VR baselines` section. | `docs/agents/testing-ops.md:598`, `docs/agents/testing-ops.md:615` | ticket: #4009 |
| R70 | No `[skip ci]` in a baseline commit (a commit that changes a file under `apps/web/test/vr/__snapshots__/`). The `commit-msg` hook refuses it on the commit itself; the pull request job reads the older commits of the pull request, because GitHub skips every workflow when the newest commit says it. A commit made outside the hooks as the head commit is the one gap. | `docs/agents/testing-ops.md:941` | check: scripts/check-pr-rules.test.mjs::R70 no baseline commit says skip ci |
| R71 | Stage by path: never `git add -A` or `git add .`. | parent `CLAUDE.md:21` | ticket: #4009 |
| R72 | An agent never sets `ALLOW_MAIN_COMMIT=1` or `VR_FULL_RUN=1`. | `.claude/CLAUDE.md:36`, `docs/agents/testing-ops.md:368`, `docs/agents/ralph.md:125` | ticket: #4009 |
| R73 | No emoji as icons in UI, code or commits. | parent `CLAUDE.md:35`, `apps/web/DESIGN.md:627`, `docs/design/mockups/phase-5-article-detail/match-locked.md:68` | ticket: #4000 |
| R74 | A `"use server"` export decodes its arguments on its first line. | `apps/web/CLAUDE.md:126` | check: kcvv/use-server-decodes-first |
| R75 | No hand-rolled content container; only the three widths. | `apps/web/CLAUDE.md:83`, `apps/web/DESIGN.md:326` | cannot check: whether an element-sizing exemption applies (a photo, a quote, a diagram keeps its own `max-w`) is a judgment per site; a frozen list is the only cheap form. |
| R76 | An internal id is hashed before it reaches `trackEvent`. | `apps/web/CLAUDE.md:189`, `docs/analytics-ga4-setup.md:792` | cannot check: needs data flow (where the value came from); no selector sees that. |
| R77 | An `AbortController` is aborted on every exit path. | `apps/web/CLAUDE.md:186` | cannot check: needs control-flow analysis per function. |
| R78 | An if-chain or IIFE over a discriminated union handles its last case explicitly. | `apps/web/CLAUDE.md:133` | cannot check: needs type information and flow, and no existing rule does it; R03 covers the `switch` form. |
| R79 | The required checks on `main` never name the VR shards. | `docs/agents/branch-protection.md:5` | cannot check: the setting lives in GitHub; reading it needs an admin-scoped token in CI. |
| R80 | The Sanity webhook's GROQ filter lists every type the index handler accepts. | `docs/agents/api-ops.md:9` | cannot check: the filter lives in the Sanity project; reading it needs a management token. |
| R81 | The one Vercel firewall rate-limit rule exists with its documented values. | `docs/agents/vercel-firewall.md:5` | cannot check: the rule lives in the Vercel dashboard; reading it needs a Vercel token. |
| R82 | Dropped by #3959: no coverage floor; the README loses "target 80%+". | `README.md:198` | dropped: #3959 R82 (no coverage floor, #3941) |
| R83 | A rectangle has radius 0: no `rounded-*` other than `rounded-none`/`rounded-full`, no non-zero `border-radius` in CSS (a circle is 50%). | `apps/web/DESIGN.md:427`, `apps/web/DESIGN.md:441`, `apps/web/DESIGN.md:599`, `apps/web/DESIGN.md:616` | check: kcvv/no-rounded |
| R84 | No blur anywhere: no blurred shadow, `blur-*`, `backdrop-blur-*`, `drop-shadow-*`. | `apps/web/DESIGN.md:374`, `apps/web/DESIGN.md:601`, `apps/web/DESIGN.md:614` | ticket: #4002 |
| R85 | A shadow is a named token. A new offset is a new token in `globals.css` and in `DESIGN.md`, never a literal. `DESIGN.md` states the real token count. | `apps/web/DESIGN.md:380`, `apps/web/DESIGN.md:601`, `apps/web/src/stories/foundation/Colors.mdx:278` | ticket: #4002 |
| R86 | White is a sheet of paper: `<ClippedCard>`, the "Wit" card of `<PackageExplainer>`, the scheurkalender print sheet. `bg-black` never. | `apps/web/DESIGN.md:235`, `apps/web/DESIGN.md:625` | ticket: #4003 |
| R87 | Every colour is a token: no hex or `rgb()` literal in component code (the seven `FILE_TYPES` values in DownloadButton are the one exception). | `apps/web/DESIGN.md:239`, `apps/web/DESIGN.md:241`, `.design-sync/conventions.md:24` | ticket: #4003 |
| R88 | Alpha ink text only inside `apps/web/src/components/design-system/`. | `apps/web/DESIGN.md:231` | ticket: #4003 |
| R89 | The twelve role steps are the ramp. `text-xs` to `text-6xl` are legacy: no new use. The table skin (`font-mono text-xs`) is the one named use. | `apps/web/DESIGN.md:256`, `apps/web/DESIGN.md:276` | ticket: #4004 |
| R90 | Every slot with `hyphens-auto` also carries `break-words`. | `apps/web/DESIGN.md:306` | ticket: #4003 |
| R91 | `jersey` (the bright green) is never a text colour. | `apps/web/DESIGN.md:195`, `apps/web/DESIGN.md:617`, `apps/web/src/stories/foundation/Colors.mdx:82` | check: kcvv/no-text-jersey |
| R92 | An anchor target never carries a hand-written `scroll-mt-*`; the offset is `scroll-padding-top`. | `apps/web/DESIGN.md:343` | check: kcvv/no-scroll-margin-target |
| R93 | One curve, three loops: no `ease-in`/`ease-in-out`/`ease-linear` utility and no `animate-*` other than `animate-pulse`/`animate-none`. | `apps/web/DESIGN.md:400`, `apps/web/DESIGN.md:402`, `apps/web/DESIGN.md:423` | check: kcvv/no-off-curve-motion |
| R94 | Interactive paper presses down, it never lifts: no `hover:-translate-y-*`. | `apps/web/DESIGN.md:376`, `apps/web/DESIGN.md:602` | check: kcvv/no-hover-lift |
| R95 | Greyscale belongs to sponsor logos alone. | `apps/web/DESIGN.md:606`, `apps/web/PRODUCT.md:75`, `docs/design/mockups/phase-7-sponsors/data-reality-locked.md:72` | check: kcvv/no-grayscale |
| R96 | Icons come from the single icon source: no icon-library import outside `apps/web/src/lib/icons.redesign.ts`. | `apps/web/DESIGN.md:608`, `apps/web/PRODUCT.md:74`, `apps/web/src/stories/foundation/SpacingAndIcons.mdx:88`, `apps/web/CLAUDE.md:29`, `docs/plans/2026-04-27-redesign-master-design.md:769` | check: kcvv/no-icon-library-import |
| R97 | The table skin has exactly two call sites: `<StandingsTable>` and `<HtmlTableBlock>`. | `apps/web/DESIGN.md:529`, `apps/web/DESIGN.md:531` | check: kcvv/no-table-element |
| R98 | A Freight Big Pro accent is never black italic (no 900 italic exists). | `apps/web/DESIGN.md:282`, `apps/web/DESIGN.md:622`, `docs/design/mockups/phase-10-scheurkalender/sk2-poster-layout-locked.md:42` | check: kcvv/no-black-italic-accent |
| R99 | A player's `<JerseyIllustration seed>` is built by `playerFigureSeed`, never a free string. | `apps/web/DESIGN.md:553` | check: kcvv/no-free-jersey-seed |
| R100 | A hover reveal rests on the `reveal-on-hover` utility, never a bare `opacity-0` with `group-hover:opacity-100`. | `apps/web/src/stories/foundation/CardInteractions.mdx:93` | check: kcvv/no-bare-hover-reveal |
| R101 | The three soft status tints (`alert-soft`, `warning-soft`, `success-soft`) are used by the Alert variants only. | `apps/web/src/stories/foundation/Colors.mdx:55` | check: kcvv/no-soft-tint |
| R102 | A flat pattern fill reads `var(--pattern-*)`; no component redefines a repeating gradient inline, and none reads `--pattern-paper-grain` directly. | `apps/web/src/stories/foundation/Patterns.mdx:7`, `apps/web/src/stories/foundation/Patterns.mdx:37` | ticket: #4003 |
| R103 | `font-display-big` is always set with `font-black`. | `apps/web/src/stories/foundation/Typography.mdx:83` | ticket: #4003 |
| R104 | Story and mock imagery is local (`fixtureImage(...)` or `/images/*`), never a remote placeholder service. | `apps/web/test/fixtures/images/README.md:3`, `apps/web/test/fixtures/images/README.md:9`, `apps/web/CLAUDE.md:45` | ticket: #4007 |
| R105 | A raw `Psd*` shape is a BFF implementation detail and never appears outside `apps/api`. | `docs/domain-reference.md:22`, `docs/domain-reference.md:728` | check: kcvv/no-raw-psd-shape |
| R106 | The domain word is Match: no `game` in an identifier outside the raw PSD layer. | `docs/domain-reference.md:13`, `GLOSSARY.md:13` | ticket: #4006 |
| R107 | API contract fields are `camelCase`. | `docs/domain-reference.md:718` | ticket: #4004 |
| R108 | A Sanity field name is `camelCase`. | `docs/domain-reference.md:720`, `packages/sanity-schemas/CLAUDE.md:31` | check: kcvv/field-name-camel-case |
| R109 | No "Footbalisto" in new code: say PSD or BFF. | `docs/domain-reference.md:659`, `GLOSSARY.md:206`, `GLOSSARY.md:210` | ticket: #4005 |
| R110 | Youth divisions are Onderbouw/Middenbouw/Bovenbouw: never "scholieren" or "duiveltjes". | `docs/domain-reference.md:254`, `GLOSSARY.md:77`, `docs/plans/2026-04-27-redesign-master-design.md:525` | ticket: #4003 |
| R111 | The dark held-open frame is the one `HELD_OPEN_FRAME` constant, imported, never hand-copied. | `docs/domain-reference.md:479`, `docs/domain-reference.md:481` | check: kcvv/no-hand-copied-held-open-frame |
| R112 | A staff function is a "role": "position" is for players only. | `docs/domain-reference.md:317`, `GLOSSARY.md:93`, `GLOSSARY.md:86` | check: kcvv/no-staff-position-field |
| R113 | In `scripts/sanity-ops`, a Sanity client is built only in `scripts/sanity-ops/src/shared/sanity-client.ts`; no script copies it. | `scripts/sanity-ops/README.md:29` | check: kcvv/no-sanity-client-build |
| R114 | `apps/api/src/psd/gate-do.ts` is imported only by the worker entry (and the workerd test entry), never by code the Node tests load. | `apps/api/README.md:86` | check: depcruise/api-gate-do-only-from-worker-entry |
| R115 | `gate.reportOutcome` is called from `apps/api/src/cache/kv-cache.ts` and nowhere else. | `apps/api/CLAUDE.md:265` | check: kcvv/report-outcome-in-kv-cache-only |
| R116 | `reportScheduledJobOutcome` (and the `reportJobOutcome` wrapper of `index.ts`) is never called inside the sync's own `try`. | `apps/api/CLAUDE.md:265` | check: kcvv/no-job-outcome-in-sync-try |
| R117 | `normaliseClubName()` runs at the emission site in `apps/api/src/psd/transforms.ts`, never at decode time, and no consumer re-cases a club name. | `apps/api/CLAUDE.md:280`, `docs/design/mockups/phase-10-scheurkalender/sk2-poster-layout-locked.md:62` | check: kcvv/no-normalise-club-name-outside-transforms |
| R118 | Never `Effect.orDie` in a handler: a typed error keeps its declared status, a defect is a 500. | `apps/api/CLAUDE.md:262` | check: kcvv/no-or-die-in-handler |
| R119 | A studio app holds no React component: no .tsx file and no `react` import in `apps/studio` or `apps/studio-staging`. | `apps/studio/CLAUDE.md:17`, `apps/studio-staging/CLAUDE.md:16` | check: kcvv/no-react-import |
| R120 | `document.actions` spreads `prev` first. | `apps/studio/CLAUDE.md:24` | check: kcvv/document-actions-spread-prev |
| R121 | `createPreviewAction(...)` is called once, at module level, in each studio's sanity.config.ts. | `apps/studio/CLAUDE.md:25`, `packages/sanity-studio/CLAUDE.md:41` | check: kcvv/preview-action-once-at-module-level |
| R122 | No `withPlaceholder`, `sectionIntro` or `*-guidance.ts` abstraction: guidance is inline `description` and `.error(...)`. | `packages/sanity-schemas/CLAUDE.md:72` | check: kcvv/no-guidance-abstraction |
| R123 | A required rule's `.error(...)` text starts with `Verplicht.`. | `packages/sanity-schemas/CLAUDE.md:92`, `packages/sanity-studio/CLAUDE.md:122` | ticket: #4000 |
| R124 | A schema file imports Effect Schema as `import { Schema as S } from "effect"` (no other schema library, no other alias). | `packages/api-contract/CLAUDE.md:37` | check: kcvv/schema-import-alias |
| R125 | `max-w-[1440px]` is chrome-only: `SiteHeader` and `SiteFooter`. | `apps/web/CLAUDE.md:92` | check: kcvv/no-chrome-width |
| R126 | A `try/catch` around a read calls `unstable_rethrow` first and never tests for a `NEXT_` digest. | `apps/web/CLAUDE.md:122` | check: kcvv/unstable-rethrow-first |
| R127 | Preview mode is decided in one place: `draftMode()` is read only in `apps/web/src/lib/sanity/fetch-groq.ts` and the root layout (the two preview endpoints toggle it). | `apps/web/CLAUDE.md:123` | ticket: #4006 |
| R128 | A function expression exists only where the function reads `this` or `arguments`. No list of names. | `apps/web/CLAUDE.md:140` | ticket: #4006 |
| R129 | A test sets env with `vi.stubEnv` + `vi.unstubAllEnvs`, never by writing `process.env`. | `apps/web/CLAUDE.md:141` | ticket: #4008 |
| R130 | The search decoders are loaded with `import()`, never statically. | `apps/web/CLAUDE.md:142` | check: kcvv/no-static-search-decoders |
| R131 | `apps/web/src/lib/env/client.ts` imports no `effect`. | `apps/web/CLAUDE.md:141` | check: kcvv/no-effect-in-client-env |
| R132 | JSON-LD renders only through `<JsonLd>`: no `application/ld+json` literal elsewhere. | `apps/web/CLAUDE.md:177`, `apps/web/CLAUDE.md:180` | check: kcvv/no-json-ld-literal |
| R133 | No story overrides `parameters.a11y`; `color-contrast` is switched off in `apps/web/.storybook/preview.ts` only. | `docs/agents/testing-ops.md:983` | check: kcvv/no-story-a11y-override |
| R134 | A story never imports `vitest/browser` to set the viewport by hand; it sets `globals.viewport`. | `docs/agents/testing-ops.md:1015` | check: kcvv/no-story-vitest-browser |
| R135 | `webServer.reuseExistingServer` is `false`. | `docs/agents/testing-ops.md:69` | check: apps/web/test/lint/playwright-config.test.ts::webServer.reuseExistingServer is false |
| R136 | An Effect service interface has no `Promise`. | `docs/agents/code-patterns.md:7` | check: kcvv/no-promise-in-effect-service |
| R137 | No global `fetch` in `apps/api` source, no list of files (#3944 rule 5): every outgoing call is an Effect that requires `HttpClient`. Every PSD call takes a gate token first; the type system holds that half, not this lint rule (a layer that builds a PSD client must provide `PsdGateService`). | `docs/agents/api-ops.md:211`, `docs/agents/api-ops.md:77` | check: kcvv/no-global-fetch |
| R138 | No production caller overrides `backgroundTimeoutMs` or `fetchTimeoutMs` on `getOrFetch`; they are for tests. | `docs/agents/api-ops.md:279`, `docs/agents/api-ops.md:282` | check: kcvv/no-timeout-override-in-get-or-fetch |
| R139 | The search-index manifest array has exactly one writer: `writeManifest` is called only from `apps/api/src/search/sanity-index-sync.ts` (never read-modify-write from `apps/api/src/search/vectorize.ts`). | `docs/agents/api-ops.md:33`, `docs/agents/api-ops.md:41` | check: kcvv/no-write-manifest-outside-sweep |
| R140 | A Sanity read goes through `fetchGroq`, never `sanityClient.fetch` directly. | `.claude/skills/kcvv-stack/SKILL.md:24` | ticket: #4006 |
| R141 | A test never mocks a module this repo owns; only third-party edges (npm packages, the network) are faked. | `.claude/commands/tdd.md:30` | check: kcvv/no-mock-own-module |
| R142 | `apps/api/src/psd/job-alert.ts` never imports `apps/api/src/psd/incident.ts` or `apps/api/src/psd/gate.ts`. | `apps/api/CLAUDE.md:265` | check: depcruise/api-job-alert-not-to-incident-or-gate |
| R143 | `bg-manila` appears once per page, on an index page only. | `apps/web/DESIGN.md:208`, `apps/web/DESIGN.md:237`, `docs/research/decision-sheet.md:734` | check: apps/web/test/design/design-rules.test.ts::bg-manila is used once, on one index page (R143) |
| R144 | `<html>` and `<body>` both carry `overflow-x-clip`, never `overflow-x-hidden`. | `apps/web/DESIGN.md:378` | check: apps/web/test/design/design-rules.test.ts::html and body both carry overflow-x-clip, never overflow-x-hidden (R144) |
| R145 | An artefact never takes an accessible name: `<JerseyShirt>`, `<SubjectAvatar>`, `<SubjectAvatarCluster>` have no `aria-label`/`alt` prop. | `apps/web/DESIGN.md:581`, `apps/web/DESIGN.md:629`, `docs/design/mockups/phase-3-a-tier-c-figures/jerseyshirt-locked.md:59` | check: apps/web/test/design/design-rules.test.ts::no artefact takes an accessible name (R145) |
| R146 | No new typeface: Freight (Typekit) and IBM Plex Mono are the whole set. | `apps/web/DESIGN.md:623`, `apps/web/PRODUCT.md:73` | check: apps/web/test/design/design-rules.test.ts::Freight (Typekit) and IBM Plex Mono are the whole typeface set (R146) |
| R147 | A value printed in a Foundation MDX page (hex, shadow offset, degree, px width) equals the token in `apps/web/src/app/globals.css`. | `apps/web/src/stories/foundation/Overview.mdx:14`, `apps/web/src/stories/foundation/Overview.mdx:29`, `apps/web/src/stories/foundation/Colors.mdx:34` | check: apps/web/test/design/design-rules.test.ts::a value printed in a Foundation MDX page equals the token in globals.css (R147) |
| R148 | The fixture pool matches its manifest: every .webp on disk is a manifest entry and the reverse; the only other image is `apps/web/test/fixtures/images/jeugdbestuur-group.jpg`. | `apps/web/test/fixtures/images/README.md:52`, `apps/web/test/fixtures/images/README.md:100` | check: apps/web/test/vr/story-source-rules.test.ts::the fixture pool equals its manifest, and holds one other image (R148) |
| R149 | In `.design-sync/config.json`, `tsconfig` and `cssEntry` are bare file names (resolved against `.design-sync`), never `.design-sync/...` paths. | `.design-sync/NOTES.md:45`, `.design-sync/NOTES.md:78` | check: scripts/check-repo-rules.test.mjs::R149 tsconfig and cssEntry in .design-sync/config.json are bare file names |
| R150 | A committed VR baseline is named `<story-id>--<viewport>.png`, viewport one of mobile/tablet/desktop, and nothing else lives in `__snapshots__/`. | `apps/web/test/vr/README.md:3` | check: apps/web/test/vr/story-source-rules.test.ts::every committed VR baseline is named story-id--viewport.png and nothing else lives there (R150) |
| R151 | A pull request that touches the fixture pool lists every chosen image (shape, slug, source `_id`) in its body. | `apps/web/test/fixtures/images/README.md:105` | ticket: #4009 |
| R152 | A route segment is lowercase `kebab-case`. | `docs/domain-reference.md:721` | check: apps/web/src/app/__tests__/route-rules.test.ts::every route segment is lowercase kebab-case (R152) |
| R153 | `app/[shortLink]` is the only top-level dynamic segment. | `docs/domain-reference.md:451` | check: apps/web/src/app/__tests__/route-rules.test.ts::app/[shortLink] is the only top-level dynamic segment (R153) |
| R154 | The membership draft never holds the Turnstile token or the honeypot. | `docs/domain-reference.md:495` | check: apps/web/test/design/membership-draft.test.ts::the draft type and its empty value hold neither the Turnstile token nor the honeypot (R154) |
| R155 | The PSD-to-Sanity sync writes PSD-owned fields only, never an editorial field. | `docs/domain-reference.md:665` | ticket: #4009 |
| R156 | At most 50 taxonomy params are registered GA4 dimensions (every entry without `registered: false` gets minted). | `docs/analytics-ga4-setup.md:121`, `docs/analytics-ga4-setup.md:150` | check: apps/web/test/scripts/analytics-taxonomy.test.ts::registered params plus server-sent dimensions stay within GA4's 50 dimension cap |
| R157 | Every parameter key a `trackEvent` call pushes is listed in taxonomy `params` (a key that is not listed is dropped by the GTM tag). | `docs/analytics-ga4-setup.md:121`, `docs/analytics-ga4-setup.md:436` | ticket: #4009 |
| R158 | Every event name and parameter the GA4 guide names exists in the code or the taxonomy, and its dimension label equals the taxonomy `displayName`. | `docs/analytics-ga4-setup.md:155`, `docs/analytics-ga4-setup.md:779` | ticket: #4009 |
| R159 | A `file.tsx:line` reference in a doc points at the line that holds what it names. | `docs/analytics-ga4-setup.md:422`, `docs/analytics-ga4-setup.md:425` | ticket: #4009 |
| R160 | A taxonomy `parameterName` is snake_case (`^[a-z][a-z0-9_]*$`). | `docs/analytics-ga4-setup.md:195` | check: apps/web/test/scripts/analytics-taxonomy.test.ts::every parameterName of the taxonomy is snake_case (R160) |
| R161 | Never bare `pnpm --filter <pkg> deploy`; always `run deploy`. | `apps/studio/README.md:24`, `apps/studio-staging/README.md:23`, `apps/api/README.md:30`, `README.md:153` | check: scripts/check-repo-rules.test.mjs::R161 never bare pnpm --filter deploy, always run deploy |
| R162 | Every `draftAwareClient` call has its reason in a comment next to it. | `scripts/sanity-ops/README.md:30` | check: scripts/sanity-ops/src/ops-rules.test.ts::every draftAwareClient call has its reason in a comment next to it (R162) |
| R163 | An ops script that writes to Sanity is a dry run unless `--execute`, defaults to dataset `staging`, and refuses `production` without its `CONFIRM_PRODUCTION_*=yes`. | `scripts/sanity-ops/README.md:14`, `scripts/sanity-ops/README.md:26` | check: scripts/sanity-ops/src/ops-rules.test.ts::every script that writes is a dry run unless --execute, defaults to staging and refuses production without CONFIRM_PRODUCTION_*=yes (R163) |
| R164 | A GROQ query never filters straight after a dereference (`[]->[…]`); it returns the whole array. | `apps/api/README.md:158` | check: scripts/check-code-rules.test.mjs::no GROQ string of the repo filters after a dereference |
| R165 | `docs/prd/` holds only its README and `archive/`: a new PRD is a GitHub issue. | `docs/prd/README.md:3` | check: scripts/check-repo-rules.test.mjs::R165 docs/prd holds only its README and archive |
| R166 | A research document marked frozen is not revised (the flake ledger is the one live file). | `docs/research/README.md:133`, `docs/research/README.md:142`, `docs/research/README.md:155` | check: scripts/check-pr-rules.test.mjs::R166 a pull request touches no frozen research document |
| R167 | A README or SECURITY file outside `docs/` names only paths and package scripts that exist. | `README.md:126`, `apps/api/README.md:26` | check: scripts/check-repo-rules.test.mjs::R167 a README or SECURITY file outside docs names only paths and package scripts that exist |
| R168 | The commit-scope list in the root README equals `scope-enum` in `commitlint.config.js`. | `README.md:220` | check: scripts/check-repo-rules.test.mjs::R168 the commit-scope list in the root README equals scope-enum in commitlint.config.js |
| R169 | The Node floor in the README equals `engines.node` and `.nvmrc`. | `README.md:30` | ticket: #4009 |
| R170 | While `dangerouslyAllowSVG` is on, `contentDispositionType` is `attachment`, and no `remotePatterns` host is a wildcard. | `SECURITY.md:9`, `SECURITY.md:16`, `SECURITY.md:113` | check: scripts/check-repo-rules.test.mjs::R170 while dangerouslyAllowSVG is on, contentDispositionType is attachment and no image host is a wildcard |
| R171 | The BFF secret env var is never `NEXT_PUBLIC_`. | `apps/api/CLAUDE.md:134` | check: scripts/check-repo-rules.test.mjs::R171 the BFF secret env var is never NEXT_PUBLIC_ |
| R172 | `sanity migration run` always gets `--dataset`. | `apps/studio/CLAUDE.md:61`, `apps/studio-staging/CLAUDE.md:49` | check: scripts/check-repo-rules.test.mjs::R172 sanity migration run always gets --dataset |
| R173 | The schema package has one file per document or object type. | `packages/sanity-schemas/CLAUDE.md:13` | ticket: #4000 |
| R174 | Every schema, validator and preview file is exported by name from the schema barrel, and every schema is in `schemaTypes`. | `packages/sanity-schemas/CLAUDE.md:129`, `packages/sanity-schemas/CLAUDE.md:57`, `packages/sanity-schemas/CLAUDE.md:136` | check: scripts/check-code-rules.test.mjs::every schema, validator and preview file of the package is in the barrel |
| R175 | A launcher card's `ui.description` is at most 100 characters and its `ui.icon` is a kebab-case name string. | `packages/sanity-studio/CLAUDE.md:59`, `packages/sanity-studio/CLAUDE.md:63` | check: packages/sanity-studio/src/prose-rules.test.ts::every launcher card has a description of at most 100 characters and a kebab-case icon (R175) |
| R176 | A structure fragment file exports a single named function. | `packages/sanity-studio/CLAUDE.md:85` | check: packages/sanity-studio/src/prose-rules.test.ts::every structure fragment file exports a single named function (R176) |
| R177 | Every HTTP error class has a runtime assertion of the status `HttpApi.reflect` resolves for it (`{ httpApiStatus }`, never a bare `{ status }`). | `packages/api-contract/CLAUDE.md:48` | check: packages/api-contract/src/schemas/http-errors.test.ts::HTTP error classes declare their status for HttpApi |
| R178 | A commit body line never starts with `#`. | `.claude/CLAUDE.md:32` | ticket: #4009 |
| R179 | An issue branch is `feat/issue-<N>` (the worktree script makes it). `research/<name>` and `prototype/<name>` are never merged. Bots use their own prefix. | parent `CLAUDE.md:13` | check: scripts/check-pr-rules.test.mjs::R179 an issue branch is feat/issue-N, and a bot uses its own prefix |
| R180 | Dropped by #3959: blockers are native GitHub dependencies; `docs/agents/issue-tracker.md` loses its two "fall back to a `Blocked by` line" clauses. | parent `CLAUDE.md:29` | dropped: #3959 R180 (blockers are native GitHub dependencies) |
| R181 | The gate is run as the four task names, never through a composite script (`check-all` stays deleted). | `.claude/CLAUDE.md:33` | check: scripts/check-repo-rules.test.mjs::R181 the gate is run as four task names, never through a composite script |
| R182 | A design-system story file has title `UI/<Name>`, the `autodocs` tag and one story per variant. A `Playground` is allowed, not required. | `apps/web/CLAUDE.md:28` | dropped: #3959 R182 (a `Playground` story is allowed, not required) |
| R183 | A design-system component has a `<Name>.test.tsx`. | `apps/web/CLAUDE.md:101` | ticket: #4007 |
| R184 | A subject read's `.pipe(Effect.orDie)` carries a one-line comment saying why: a comment of its own on the line above, or after it (the tool checks that the comment is there, review reads what it says). | `apps/web/CLAUDE.md:122` | check: kcvv/or-die-needs-reason |
| R185 | A segment that awaits `searchParams` exports no `revalidate`. | `apps/web/CLAUDE.md:129` | check: apps/web/src/app/__tests__/route-rules.test.ts::no page that awaits searchParams exports revalidate, nor its layout (R185) |
| R186 | `apps/web/vercel.json`'s `buildCommand` keeps `--force`. | `apps/web/CLAUDE.md:153` | check: scripts/check-repo-rules.test.mjs::R186 the buildCommand of apps/web/vercel.json keeps --force |
| R187 | Every `UI/*`, `Foundation/*`, `Layout/*` and `Features/*` story file carries `vr`, unless it is on the exception list with a written reason. `Pages/*` is free. | `docs/agents/testing-ops.md:637`, `docs/plans/2026-04-27-redesign-master-design.md:595` | ticket: #4007 |
| R188 | No `Pages/*` story carries the `vr` tag. | `apps/web/CLAUDE.md:208`, `docs/agents/testing-ops.md:979`, `docs/prd/archive/2026/visual-regression-testing.md:304` | check: apps/web/test/vr/story-source-rules.test.ts::no Pages/ story carries the vr tag (R188) |
| R189 | A story that uses `armColdLoadHash` carries `tags: ["!autodocs"]`. | `docs/agents/testing-ops.md:1019` | check: apps/web/test/vr/story-source-rules.test.ts::every story that uses armColdLoadHash carries "!autodocs" (R189) |
| R190 | `apps/web/docker-compose.vr.yml` keeps `platform: linux/amd64` and `NODE_OPTIONS=--max-old-space-size=4096`. | `docs/agents/testing-ops.md:335`, `docs/agents/testing-ops.md:961` | check: scripts/check-repo-rules.test.mjs::R190 docker-compose.vr.yml keeps platform linux/amd64 and a 4 GB Node heap |
| R191 | Docs never restate the Playwright version number. | `docs/agents/testing-ops.md:226` | check: scripts/check-repo-rules.test.mjs::R191 docs never restate the Playwright version number |
| R192 | `.github/workflows/e2e.yml` triggers on pull requests only and pins `NEXT_PUBLIC_SANITY_DATASET: staging`. | `docs/agents/testing-ops.md:229`, `docs/agents/testing-ops.md:111` | check: scripts/check-workflow-rules.test.mjs::R192 the E2E workflow triggers on pull requests only and pins the staging dataset |
| R193 | `.github/workflows/e2e.yml`'s path filter equals `.github/workflows/ci.yml`'s `web` filter (each workflow's own file aside). | `docs/agents/testing-ops.md:235` | check: scripts/check-workflow-rules.test.mjs::R193 the E2E path filter equals the web filter of ci.yml |
| R194 | The three required job names exist (`Quality Checks + Build`, `VR — Gate`, `E2E`) and the gate job `needs` `storybook-build`. | `docs/agents/branch-protection.md:5` | check: scripts/check-workflow-rules.test.mjs::R194 the three required job names exist and the VR gate needs storybook-build |
| R195 | VR triggering has no label gate. | `docs/agents/testing-ops.md:555`, `docs/agents/testing-ops.md:954` | check: scripts/check-workflow-rules.test.mjs::R195 VR triggering has no label gate |
| R196 | A VR scoping pattern never contains `\|`; several prefixes go as separate words. | `docs/agents/testing-ops.md:460` | ticket: #4009 |
| R197 | Never a blanket `git checkout -- test/vr/__snapshots__/`; discard by prefix. | `docs/agents/testing-ops.md:352` | ticket: #4009 |
| R198 | An entry has an `_Avoid_:` line only when a competing word exists. | `docs/agents/domain.md:31` | dropped: #3959 R198 (an `_Avoid_:` line only when a competing word exists) |
| R199 | Staging keeps `crons = []`: no scheduled job on the staging worker. | `docs/agents/api-ops.md:100`, `docs/agents/api-ops.md:110`, `apps/api/CLAUDE.md:189` | check: scripts/check-repo-rules.test.mjs::R199 staging keeps crons = [] so no scheduled job runs on the staging worker |
| R200 | `SYNC_MANUAL_RUN` is never set in `apps/api/wrangler.toml` (only through `wrangler dev --var` in `scripts/trigger-psd-sync.sh`). | `docs/agents/api-ops.md:68` | check: scripts/check-repo-rules.test.mjs::R200 SYNC_MANUAL_RUN is never set in wrangler.toml, only through wrangler dev --var |
| R201 | A page that renders on demand from a PSD id sits under a path the firewall rule matches (`^/(tegenstander\|wedstrijd)/`). | `docs/agents/vercel-firewall.md:3`, `docs/agents/vercel-firewall.md:15` | check: apps/web/src/app/__tests__/route-rules.test.ts::every page rendered from a PSD id sits under the firewall rule (R201) |
| R202 | `vr: { disable: true }` goes on one story export, never on a story file's meta. | `docs/agents/phase-history.md:221`, `docs/prd/archive/2026/visual-regression-testing.md:526` | check: apps/web/test/vr/story-source-rules.test.ts::vr disable is never on a story file's meta (R202) |
| R203 | `pnpm-lock.yaml` stays at `lockfileVersion: '9.0'` (Homebrew's pnpm 8 rewrites it to v6). | `docs/agents/ralph.md:45`, `docs/agents/ralph.md:37` | check: scripts/check-repo-rules.test.mjs::R203 pnpm-lock.yaml stays at lockfileVersion 9.0 |
| R204 | An agent never runs `pkill`, and never kills or reuses a server on port 3000. | `docs/agents/ralph.md:59`, `docs/agents/ralph.md:60` | ticket: #4009 |
| R205 | An agent never runs a content migration against a dataset; Kevin does. | `docs/agents/ralph.md:81`, `docs/agents/ralph.md:125` | ticket: #4009 |
| R206 | Never `prettier --write` on a wide glob over `docs/design/mockups/`; pass the files you added. | `docs/agents/ralph.md:47` | ticket: #4009 |
| R207 | Wrangler runs through `corepack pnpm`, never `npx`. | `.claude/skills/kcvv-stack/SKILL.md:80` | check: scripts/check-repo-rules.test.mjs::R207 wrangler runs through corepack pnpm, never npx |
| R208 | Every internal `<Link>` has `<LinkPendingDots />` as a child. | `apps/web/DESIGN.md:404` | ticket: #4006 |
| R209 | A stack whose children are prose uses no `gap-*`/`space-y-*`. | `apps/web/DESIGN.md:318` | cannot check: no tool knows which stack holds prose; a frozen list of prose components is the only cheap form. |
| R210 | No gradient as a surface fill. Two uses exist: the edge fade of `<ScrollHint>` and the photo overlay of `<IdentityBand>`. | `apps/web/DESIGN.md:614` | check: kcvv/no-gradient-fill |
| R211 | One owner per derived value: `deriveSeason` owns the season boundary, `PERMANENT_BFF_TAGS` the permanent-failure list; nothing re-derives or hand-types a second copy. | `docs/domain-reference.md:146`, `docs/domain-reference.md:676` | cannot check: a selector on the literal or on an array of the tag strings catches only the same spelling; a second copy can be spelled any way. |
| R212 | The Sanity hook for `/webhooks/darts-paid` has the documented trigger, filter, projection and secret. | `apps/api/CLAUDE.md:154` | cannot check: the hook lives in the Sanity project per dataset, the same reason as R80. |
| R213 | `SLACK_ALERT_WEBHOOK_URL` is never set on the staging worker. | `apps/api/CLAUDE.md:181`, `apps/api/CLAUDE.md:82` | cannot check: `wrangler secret list --env staging` needs a Cloudflare token in CI. |
| R214 | A `typeof` dispatch on a nullable value guards `null` first. | `apps/api/CLAUDE.md:276` | cannot check: needs nullability (types) plus flow; a frozen-count selector on `typeof x === "object"` is the only cheap form. |
| R215 | The Vercel "AI Bots" managed ruleset stays on Log. | `docs/agents/vercel-firewall.md:17` | cannot check: the setting lives in the Vercel dashboard only; reading it needs a Vercel token (same class as R81). |
| R216 | A spec or PRD issue never carries `ready-for-agent`; only its sliced tickets do. | `docs/agents/triage-labels.md:15`, `.claude/commands/spec.md:107` | cannot check: nothing marks an issue as a spec, and the labels live in GitHub; a check needs a mark first. |
| R217 | A link that opens a new tab carries `rel="noopener noreferrer"`. | `docs/design/mockups/phase-7-ultras/7u1-register-locked.md:45`, `docs/design/mockups/phase-4-homepage/sponsorsblock-locked.md:13` | check: kcvv/link-new-tab-rel |
| R218 | The stamnummer is `55`, never `55-24` or another suffixed form. | `docs/plans/2026-04-27-redesign-master-design.md:746`, `apps/web/PRODUCT.md:68` | check: kcvv/no-suffixed-stamnummer |
| R219 | The club motto is never "meer dan een club" or a variant of it. | `apps/web/PRODUCT.md:70`, `docs/plans/2026-04-27-redesign-master-design.md:779`, `docs/design/mockups/phase-6-team/enrolment-cta-locked.md:64` | check: kcvv/no-retired-motto |
| R220 | `✦` belongs to `<QASectionDivider>` and to the `✦ SLIM` postmark of the search answer card. | `docs/design/mockups/phase-3-a-tier-c-figures/qasectiondivider-locked.md:32` | check: kcvv/no-stray-sparkle |
| R221 | The `/jeugd` page carries no sponsor placement. | `docs/design/mockups/phase-7-jeugd/7j0-data-reality-locked.md:38` | check: kcvv/no-jeugd-sponsor-import |
| R222 | There is no player index page: players are reached through team pages. | `docs/research/decision-sheet.md:838` | check: apps/web/src/app/__tests__/route-rules.test.ts::there is no player index page (R222) |
| R223 | Merged into R187 (one rule, #3959). | `docs/prd/archive/2026/visual-regression-testing.md:290` | ticket: #4007 |
| R224 | The jersey torso path is drawn once: every jersey illustration imports it from the shared paths module. | `docs/design/mockups/phase-3-a-tier-c-figures/jerseyshirt-locked.md:48` | check: apps/web/test/design/design-rules.test.ts::the jersey torso path is drawn once and every jersey imports it (R224) |
| R225 | No 3-D: no `three` or `@react-three` dependency, and `d3-org-chart` stays retired. | `docs/design/mockups/phase-7-organigram/7o3-explorer-locked.md:22` | check: scripts/check-code-rules.test.mjs::no manifest, workspace file or import of the repo names them |
| R226 | Every method of an Effect service is `Effect.fn("<Class>.<method>")`; a private helper is `Effect.fnUntraced` or a plain function (#3943 rule 4). | `docs/agents/code-patterns.md:7`, `apps/api/CLAUDE.md:291` | cannot check: a selector cannot tell a method that returns an `Effect` from a plain member of the service (a constant, a synchronous helper) without type information, and #3941 ruled type-aware ESLint is not a check of its own. |
| R227 | A contract shape is `S.Struct` plus a type of the same name, never `S.Class`, `S.TaggedClass` or `S.ErrorClass` (#3943 rule 8). The rule sees a direct `S.`/`Schema.` call only, not an alias of the factory. | `packages/api-contract/CLAUDE.md:52` | check: kcvv/no-schema-class |
