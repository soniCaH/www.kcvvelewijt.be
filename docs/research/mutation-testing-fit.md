# Mutation testing: does it run here, and what does one run cost?

Resolves [#3947](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3947), a child of the map [#3936](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3936).

Measured 2026-12-01 on `origin/main` at `d4e2babf13d8c7d29329b5e6e8e028269d4ef39d`, on the throwaway branch `research/mutation-testing`. That branch is never merged. Every number below is a measurement unless the line says "estimate" or "not verified".

History: mutation testing was dropped in September 2026 ([#3100](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3100), [#3152](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3152): "not installed, no live problem"). [#3941](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3941) left it a slot in the REPORT lane "if cheap": monthly, opens an issue, never a gate, never a target score.

## Answers, up front

| #   | Question                                            | Answer                                                                                                                                                                                                      |
| --- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Does Stryker run with this repo's Vitest?           | **Yes.** `@stryker-mutator/core` + `@stryker-mutator/vitest-runner` 10.1.1 with `vitest` 4.1.12, Node 24.22.3.                                                                                              |
| 2a  | On the `apps/api` `node` project?                   | **Yes**, by pointing `vitest.configFile` at `apps/api/vitest.node.config.ts`.                                                                                                                               |
| 2b  | On the `apps/api` `workers` project (real workerd)? | **Yes, it ran**, against expectation. Slow, and one gap: code that only runs inside the Durable Object is not reached (§2).                                                                                 |
| 3   | Time of one run on pure-logic code?                 | Full mutant set: 17 min 06 s for 3 253 mutants, on 7 workers. With static mutants skipped and 3 workers: **8 min 33 s** (§3).                                                                               |
| 4   | Mutation score today?                               | `apps/api` psd helpers 74 %, sync helpers 85 %, `packages/api-contract` 45 % (83 % without static mutants), `apps/web` utils 85 % (§4). Six surviving mutants that point at a test which does not bite: §5. |

Monthly CI cost: 0 billed minutes (public repository), about 10 to 15 runner minutes per month. The 8 min 33 s part is measured on a laptop limited to 3 workers; the rest is an estimate (§6).

## Method

- Machine: Apple M1 Pro, 8 cores, 32 GB, macOS 26.7.3. Node 24.22.3, pnpm 10.34.9. Other apps were open; no other test run was going.
- Stryker was added as a dev dependency to the three workspaces measured. One config per workspace: `apps/api/stryker.config.json`, `packages/api-contract/stryker.config.json`, `apps/web/stryker.config.json`, plus `apps/api/stryker.workers.config.json` for the workerd probe.
- Each run was timed with the shell's `time`, one run at a time. Stryker's default concurrency on this machine is 7 test-runner processes.
- No TypeScript checker plugin was used, so a mutant that would not compile still counts as a normal mutant.
- A "static mutant" is one in code that runs at module load (a constant, a schema declaration). Stryker cannot tie it to one test, so it reruns every related test for it. `--ignoreStatic` skips them.

## 1. Stryker and this repo's Vitest

- The repo pins `vitest` 4.1.12 in every workspace that has tests (`apps/api/package.json`, `apps/web/package.json`, `packages/api-contract/package.json`, `packages/sanity-studio/package.json`, `scripts/sanity-ops/package.json`).
- The latest Stryker on npm on 2026-12-01 is 10.1.1 (published 2026-10-23). Its runner declares `peerDependencies: { "vitest": ">=2.0.0" }` and `engines.node >= 22` (read with `npm view`).
- The runner's changelog ([`packages/vitest-runner/CHANGELOG.md` at v10.1.1](https://github.com/stryker-mutator/stryker-js/blob/v10.1.1/packages/vitest-runner/CHANGELOG.md)): Vitest 4 support landed in 9.4.0 (2025-11-23), a fix for Vitest 4.1 coverage in 9.6.1 (2026-04-10), Vitest 5 support in 10.1.0 (2026-10-23). So the later move to Vitest 5 that `@effect/vitest` 4 asks for does not block Stryker.
- The runner's docs ([`docs/vitest-runner.md` at v10.1.1](https://github.com/stryker-mutator/stryker-js/blob/v10.1.1/docs/vitest-runner.md)) list the limits: no Browser Mode, coverage analysis is always per test, Stryker forces one Vitest worker per runner process and sets `bail`.
- Measured: every run below started with "Initial test run succeeded".

## 2. The two `apps/api` Vitest projects

**`node` project: yes.** The runner has no option to pick one project out of a multi-project config (open request [stryker-js#6215](https://github.com/stryker-mutator/stryker-js/issues/6215)). This repo already has one config file per project, so `"vitest": { "configFile": "vitest.node.config.ts" }` is all it takes.

**`workers` project: it ran.** No Stryker or Cloudflare page says "supported" or "not supported"; the docs only name the pools `threads`, `forks`, `vmThreads` and `vmForks`. So this was tried, with `apps/api/stryker.workers.config.json` pointing at `apps/api/vitest.workers.config.ts` (`@cloudflare/vitest-plugin` 1.8.5):

| Mutated file                   | Tests run | Mutants | Killed          | Survived | No coverage | Time                            |
| ------------------------------ | --------- | ------- | --------------- | -------- | ----------- | ------------------------------- |
| `apps/api/src/auth/bff-key.ts` | 5         | 22      | 9               | 2        | 11          | 31 s                            |
| `apps/api/src/psd/gate.ts`     | 17        | 45      | 19 (+1 timeout) | 17       | 8           | 1 min 55 s                      |
| `apps/api/src/psd/gate-do.ts`  | 0         | -       | -               | -        | -           | fails: "No tests were executed" |

Why this counts as real workerd and not a silent fall-back to Node:

- `apps/api/src/auth/bff-key.ts` calls `crypto.subtle.timingSafeEqual`. Node 24.22.3 has no such function (`typeof crypto.subtle.timingSafeEqual` is `undefined`), and the 5 tests passed in the initial run.
- The 17 tests for `apps/api/src/psd/gate.ts` import `cloudflare:test` and use the real KV and Durable Object bindings.

Two limits:

- **Cost.** About 2.5 s per mutant on 7 workers, against 0.2 to 0.8 s on the `node` project. workerd boots for every mutant.
- **The Durable Object file is not reached.** `apps/api/src/psd/gate-do.ts` is loaded by workerd as the worker entry, no test imports it, and the runner's `related` filter finds no test for it. Whether a mutant in code that only runs inside the Durable Object isolate would be switched on at all is **not verified**.

## 3. Time of one run

Full mutant set, default concurrency (7 workers):

| Scope                                                                                                         | Files | Mutants | Tests in the initial run | Wall-clock                                    |
| ------------------------------------------------------------------------------------------------------------- | ----- | ------- | ------------------------ | --------------------------------------------- |
| `apps/api/src/psd`: `transforms.ts`, `venue.ts`, `incident.ts`, `wall-clock.ts`, `gate-logic.ts`, `errors.ts` | 6     | 932     | 948                      | 12 min 09 s                                   |
| `apps/api/src/sync`: `birthday-post.ts`, `cleanup-outcome.ts`, `image-upload-utils.ts`, `staff-gaps-check.ts` | 4     | 226     | 155                      | 46 s                                          |
| `packages/api-contract/src` (all non-test files)                                                              | 21    | 267     | 272                      | 1 min 16 s                                    |
| `apps/web/src/lib/utils` (all non-test files)                                                                 | 36    | 1 828   | 525                      | 2 min 55 s                                    |
| **Total**                                                                                                     | 67    | 3 253   |                          | **17 min 06 s** (four separate runs added up) |

Static mutants are where the time goes. Stryker's own warning per scope: psd 27 % of the mutants take 97 % of the time, sync 16 % take 88 %, api-contract 71 % take 100 %, web utils 5 % take 58 %.

Same scopes with `--ignoreStatic`:

| Scope                            | Concurrency | Mutants tested | Wall-clock     |
| -------------------------------- | ----------- | -------------- | -------------- |
| `apps/api/src/psd` (6 files)     | 7           | 867 of 932     | 2 min 39 s     |
| `apps/api` psd + sync (10 files) | 3           | 1 057 of 1 158 | 4 min 17 s     |
| `packages/api-contract/src`      | 3           | 77 of 267      | 13 s           |
| `apps/web/src/lib/utils`         | 3           | 1 737 of 1 828 | 4 min 03 s     |
| **Total at 3 workers**           | 3           | 2 871 of 3 253 | **8 min 33 s** |

Two things found on the way:

- **`apps/web` needs the test set narrowed.** The first web run failed: the initial test run hit Stryker's 5-minute limit, because Vitest's `related` filter pulled in every test that imports a util through a component. Setting `"vitest": { "dir": "src/lib/utils" }` runs only the tests in that folder: 525 tests in 11 s. The price: a util tested only from outside that folder shows as "no coverage" (`match-time.ts`, `serialize-title.ts` and `assert-never.ts` score 0 % for this reason, not because nothing tests them; that reason is **not verified** per file).
- **Timeouts inflate the full-run score a little.** In the full psd run 55 mutants ended as "timeout", which Stryker counts as caught. With static mutants skipped only 4 did. A timeout under 7 busy workers is not proof that a test bites.

## 4. Mutation score today

Score = (killed + timeout) / (killed + timeout + survived + no coverage).

| Scope                         | Score, all mutants | Score, static skipped | Killed | Timeout | Survived | No coverage |
| ----------------------------- | ------------------ | --------------------- | ------ | ------- | -------- | ----------- |
| `apps/api/src/psd` (6 files)  | 74.4 %             | 72.4 %                | 627    | 55      | 167      | 68          |
| `apps/api/src/sync` (4 files) | 84.6 %             | not run alone         | 187    | 0       | 34       | 0           |
| `apps/api` psd + sync         | not run together   | 75.8 %                | 797    | 3       | 188      | 68          |
| `packages/api-contract/src`   | 45.5 %             | 83.1 %                | 120    | 0       | 144      | 0           |
| `apps/web/src/lib/utils`      | 84.8 %             | 85.4 %                | 1 550  | 0       | 189      | 88          |

The counts in the last four columns belong to the "all mutants" run, except the psd + sync row.

Per file, the weak spots: `apps/api/src/psd/transforms.ts` 71.7 % (150 survived, 68 not covered), `apps/api/src/sync/birthday-post.ts` 78.7 %, `apps/web/src/lib/utils/reading-time.ts` 67.9 %, `apps/web/src/lib/utils/event-ics.ts` 75.3 %.

**The 45 % for `packages/api-contract` is mostly noise.** 190 of its 267 mutants are static: a string or object literal inside a schema or endpoint declaration (an identifier, a path, an annotation). `packages/api-contract/src/wire.test.ts` round-trips values and does not care what a schema is called. Skipping static mutants leaves 77 mutants and 83 %.

## 5. Surviving mutants that show a test which does not bite

Each one was read in the source and in the test, not only taken from the report.

| #   | Where                                           | The mutation that survives                                                                                           | Why no test catches it                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `apps/api/src/psd/transforms.ts:904`            | `if (m.status !== "finished") return acc;` becomes `if (false) …`                                                    | The only fixture with a match that is not finished (`apps/api/src/psd/opponent.test.ts:190`, "returns only scheduled (0 goals) matches without counting them in W/D/L") has no scores, so the null-score guard three lines lower hides the missing status guard. A postponed or forfeited match that carries a score would be counted. This is the "status guard before every W/D/L aggregation" rule in `apps/api/CLAUDE.md`, and no test holds it. |
| 2   | `apps/api/src/psd/transforms.ts:914` to `:916`  | `kcvvGoals > opponentGoals` becomes `>=`, `<` becomes `<=`, and the draws line becomes `acc.draws - …` or never adds | No fixture in `apps/api/src/psd/opponent.test.ts` contains a draw (the summary test at line 135 has one win and one loss). A draw could be counted as a win and a loss at once and every test stays green.                                                                                                                                                                                                                                           |
| 3   | `apps/api/src/psd/transforms.ts:877`            | `goal_difference: entry.goalsScored - entry.goalsConceded` becomes `+`                                               | Six tests run this line (`apps/api/src/psd/service.test.ts:1404` "returns every OFFICIAL table in feed order…" and five more). None asserts `goal_difference`: the word does not appear in any test under `apps/api/src/psd`.                                                                                                                                                                                                                        |
| 4   | `apps/api/src/psd/incident.ts:72`               | `durationMs: at - this.startedAt` becomes `at + this.startedAt`                                                      | `apps/api/src/psd/incident.test.ts:38` starts the outage at `t = 0`, so minus and plus give the same number. The Slack "PSD was down for …" duration is untested for any real clock value.                                                                                                                                                                                                                                                           |
| 5   | `packages/api-contract/src/schemas/forms.ts:32` | `monthDiff === 0 && on.getUTCDate() < day` becomes `true && on.getUTCDate() < day`                                   | The three `ageOn` tests (`packages/api-contract/src/schemas/forms.test.ts:68`) use a birthday in the same month or a later month. Missing: a birthday in an earlier month on a later day of the month (born 25 March, form sent 21 June). The mutant makes that person one year younger; `ageOn` decides minor or adult on the membership form.                                                                                                      |
| 6   | `apps/web/src/lib/utils/reading-time.ts:96`     | `words < MIN_WORDS_TO_ESTIMATE` becomes `<=`                                                                         | The test named "returns 1 min for content at the lower estimation bound" (`apps/web/src/lib/utils/reading-time.test.ts:76`) uses 50 words; the bound is 20. No test sits at 19, 20 or 21 words.                                                                                                                                                                                                                                                      |

And one survivor that is honest noise, to show what a report also contains: `apps/api/src/sync/birthday-post.ts:71`, the leap-year rule. Dropping the century check (`y % 100 !== 0`) survives because the tests use 2027 and 2028. It cannot matter before the year 2100.

Rough reading of the 167 psd survivors by mutator: 47 conditions, 35 string literals, 18 regexes, 18 logical operators, 9 comparisons, 3 arithmetic. The string-literal and regex ones are mostly log text and messages; the conditions and comparisons are where the six above came from.

## 6. A monthly CI run: cost and smallest config

**Cost.**

- Billed minutes: 0. The repository is public (`gh repo view` says `PUBLIC`), and GitHub does not bill standard hosted runners on public repositories. That rule and the size of `ubuntu-latest` there (4 vCPU) come from memory of GitHub's docs: **not verified** in this session.
- Runner minutes: the mutation part measured 8 min 33 s on this laptop limited to 3 workers with static mutants skipped. That stands in for a 4-vCPU runner; it was **not measured on a GitHub runner**. Add checkout and `pnpm install` (estimate: 1 to 3 minutes). Estimate: 10 to 15 runner minutes per month for the scope measured here.
- With static mutants included the same scope is 17 minutes on 7 laptop workers; on 3 workers it was not measured and would be well over 30.
- Adding the workerd project would cost about 2.5 s per mutant on 7 workers. Not sized beyond the two probes in §2.

**Smallest config.** What is on the branch, per workspace:

```json
{
  "testRunner": "vitest",
  "plugins": ["@stryker-mutator/vitest-runner"],
  "vitest": { "configFile": "vitest.node.config.ts" },
  "mutate": [
    "src/psd/{transforms,venue,incident,wall-clock,gate-logic,errors}.ts",
    "src/sync/{birthday-post,cleanup-outcome,image-upload-utils,staff-gaps-check}.ts"
  ],
  "reporters": ["json", "clear-text"]
}
```

- `apps/api`: as above. `packages/api-contract`: no `vitest` block, `mutate` is every non-test file under `src`. `apps/web`: `"vitest": { "dir": "src/lib/utils" }` and `mutate` on that folder.
- Two dev dependencies in each of the three workspaces: `@stryker-mutator/core` and `@stryker-mutator/vitest-runner`, both 10.1.1.
- Two lines in the root `.gitignore`: Stryker's sandbox folder and its report folder.
- `ignoreStatic: true` belongs in the config for a timed run; here it was passed on the command line to measure both ways.
- On the command line `--mutate` splits on commas, so a brace pattern only works inside the config file.

A scheduled workflow was not written or run. A sketch of what it would be (**not tested**):

```yaml
on:
  schedule:
    - cron: "0 4 1 * *"
jobs:
  mutation:
    runs-on: ubuntu-latest
    steps:
      # checkout, pnpm and Node set up as in ci.yml, then:
      - run: pnpm install --frozen-lockfile
      - run: pnpm --filter @kcvv/api exec stryker run --ignoreStatic
      - run: pnpm --filter @kcvv/api-contract exec stryker run --ignoreStatic
      - run: pnpm --filter @kcvv/web exec stryker run --ignoreStatic
      # then: open or update one issue from the three JSON reports
```

The step that turns the JSON reports into one issue does not exist. It is the only part that needs code.

## What the numbers suggest (the decision is Kevin's, in the build-order ticket)

- It runs, on every project asked about, with no patch and no second Vitest config.
- It is cheap in the shape the REPORT lane asks for: under 10 minutes of mutation work a month for 67 files, free on a public repository.
- The raw score is a poor signal: `packages/api-contract` reads 45 % or 83 % depending on one flag, and timeouts count as caught. That fits the standing rule "never a target score".
- The survivor list is the useful output. Six real gaps were found in about half an hour of reading, three of them in code that decides a result a visitor sees (W/D/L summary, goal difference, minor or adult).
- A report holds a few hundred survivors per scope and most are string literals. Someone or something has to pick the ones that matter; an issue that lists all of them will not be read.

## Not verified

- No run on a GitHub-hosted runner. The CI minutes are a laptop measurement at 3 workers plus an estimate for setup.
- GitHub's "free on public repositories" rule and the runner's core count were not read from GitHub's docs in this session.
- The scheduled workflow and the report-to-issue step were not built.
- Whether mutants inside the Durable Object isolate are switched on (`apps/api/src/psd/gate-do.ts`).
- Why three `apps/web` utils show no coverage: assumed to be tests that live outside `src/lib/utils`.
- Only one run per scope and setting. No repeat runs, so no spread on the times.
- The rest of the repo: `apps/api` handlers, cache and search, `apps/web` outside `src/lib/utils`, `packages/sanity-studio`, `scripts/sanity-ops`.
- Stryker's incremental mode, which reuses the previous report, was not tried.
