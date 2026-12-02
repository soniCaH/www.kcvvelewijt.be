# Spike: Vitest 5, Storybook 11, `@effect/vitest` and Effect 4.2.0 on our stack

Resolves issue 3955, a child of the map 3936. Measured 2026-12-02 on the throwaway branch `prototype/issue-3942` (never merged), Apple M1 Pro, Node 24.22.3, pnpm 10.34.9. Every number is a measurement unless the line says "not verified".

## Answers

| Question                                                                                       | Answer                                                                                                     |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Effect 4.2.0 where 4.1.7 passed?                                                               | **Yes, identical.** No source change.                                                                      |
| Vitest 5 + `@effect/vitest` in `apps/web` and `packages/api-contract`, Vitest 4 in `apps/api`? | **Yes.** One pnpm workspace holds both majors.                                                             |
| Storybook 11?                                                                                  | **Builds, lints, play tests pass** after one alias fix. Storybook 10.6.8 does not work with Vitest 5 here. |
| Visual baselines that move on Storybook 11?                                                    | **2 of 3 282.**                                                                                            |
| The three `apps/api` test shapes on Vitest 4?                                                  | **Yes**, 3 of 3 on `node` and 3 of 3 on real workerd.                                                      |
| Stryker 10.1.1 on the Vitest 5 workspaces?                                                     | **Yes**, same scores.                                                                                      |

## 1. Effect 4.2.0

- `effect` 4.1.7 → 4.2.0 in the three workspaces. The spike already imported `effect/http` and `effect/http-api`, so no import moved.
- Type-check: the same 29 errors, all in three `apps/api` test files. Worker bundle (`wrangler deploy --dry-run`) and `next build` pass.
- Tests, before → after: `packages/api-contract` 218/218 → 218/218; `apps/api` 47 failed of 1 325 → the same 47; `apps/web` 33 failed of 8 271 → the same 33. The lists of failed tests are byte-equal.

## 2. Two Vitest majors in one workspace

- `apps/web` and `packages/api-contract`: `vitest`, `@vitest/browser`, `@vitest/browser-playwright`, `@vitest/coverage-v8`, `@vitest/ui` 5.1.2 and `@effect/vitest` 4.2.0. `apps/api` stays on `vitest` 4.1.12 with `@cloudflare/vitest-plugin`. `pnpm install` resolves both with no new peer warning.
- `it.effect` with `TestClock.adjust` passes in both Vitest 5 workspaces (`spike-3955.test.ts`).
- `apps/web` unit suite on Vitest 5: the same 33 failures, 98 s against 118 s on Vitest 4.
- `apps/api` on Vitest 4 beside it: the same 47 failures.
- **New break, types only:** 37 errors in `apps/web` type-check, all `toHaveTextContent(/regex/)`. `@vitest/browser` 5 ships its own matcher types (`@vitest/browser/jest-dom.d.ts`, `text?: string | number`), and they meet `@testing-library/jest-dom` in the one web `tsconfig.json`, which also covers `vitest.storybook.config.ts`. The tests pass at run time. Not fixed here.

## 3. Storybook

- Storybook 10.6.8 + Vitest 5 (`@storybook/addon-vitest` 10.6.8 allows it in its peer range): 32 of 220 story files fail to load, each with `SyntaxError: Unexpected token ']'`. On `main` (10.6.8 + Vitest 4) all 220 load.
- Storybook 11.0.0 (all `@storybook/*`, `storybook`, `eslint-plugin-storybook`; `@storybook/addon-mcp` 0.7.0 → 11.0.0): `storybook build` passes (12 s), `eslint` passes.
- Play tests on 11 fail at first: `react/compiler-runtime` resolves to `next/dist/compiled/react/index.js/compiler-runtime`. The framework's `react` alias now wins over the alias in `apps/web/vitest.storybook.config.ts`. A plugin with `enforce: "post"` that adds the same alias fixes it: 220 of 220 files, 1 264 tests pass.
- `@storybook/test-runner` 0.26.1 (the latest) does not name Storybook 11 in its peer range. It runs.
- Two peer warnings remain: that one, and `valibot@^1.5.0` against our 1.4.2 override.

## 4. Visual baselines on Storybook 11

Full suite in the amd64 runner image (a private tag, built from this lockfile), three shards, check mode: **3 280 of 3 282 snapshots match.** Each shard took 4 to 5 minutes.

The two that differ, both mobile, both the search input:

- `features-search-searchinterface--with-related--mobile`: 1 640 pixels. The baseline has the focus ring on the input; the new capture has none.
- `features-search-searchmasthead--with-hint--mobile`: 471 pixels. The hint line moves about one pixel.

One run each. Storybook 11 or a flake: not verified.

## 5. `apps/api` test shapes on Vitest 4

`apps/api/src/spike-3955.test.ts` and its `.workerd.test.ts` copy, plain `vitest`, no cast:

- Handler: `HttpApiTest.groups(PsdApi, ["ranking"])` gives a typed client over fake services; needs `HttpServer.layerServices` and a scope.
- Service: `HttpClient.make(...)` given as `Layer.succeed(HttpClient.HttpClient, fake)` answers `client.get`.
- Clock: `Effect.provide(TestClock.layer())` by hand; `TestClock.adjust("1 hour")` moves `Clock.currentTimeMillis` by 3 600 000.

## 6. Stryker on Vitest 5

`--ignoreStatic --concurrency 3`: `packages/api-contract` 83.12 % in 9 s; `apps/web/src/lib/utils` 85.43 % in 3 min 35 s. The same scores as on Vitest 4.

## Not done, not verified

- `effect` 4.2.0, `@effect/vitest` 4.2.0 and Storybook 11.0.0 are younger than the 3-day `minimumReleaseAge`. The branch lists nine exceptions in `pnpm-workspace.yaml`.
- Coverage runs (`--coverage`) on Vitest 5.
- `packages/sanity-studio` and `scripts/sanity-ops` stay on Vitest 4; not touched.
- E2E, CI, a deploy.
