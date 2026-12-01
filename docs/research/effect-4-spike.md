# Spike: the repo on Effect 4

1. **It works.** `packages/api-contract`, all of `apps/api` source and all of `apps/web` source compile on `effect` 4.1.7. Lint passes in all three. The Worker bundles. `next build` generates its 34 static pages.
2. **The spike went wider than one slice, because a slice cannot compile alone.** The three workspaces share types through the contract, so the bump is all-or-nothing. A text rename pass removed about 80 % of the type errors, which made the whole source cheap to finish.
3. **The compiler is not the gate. The tests are.** Four changes compiled and then failed at run time. One of them answers HTTP 500 on every cold-cache read in production.
4. **What is left is tests that read Effect internals:** 47 failing tests in 13 `apps/api` files, 33 in 11 `apps/web` files. The work there is rewriting, not renaming.

Ticket: [#3942](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3942), map: [#3936](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3936). Run on 2026-12-01 on branch `prototype/issue-3942`, from `origin/main` at `69d8bc16c`. This branch is never merged.

## What the move cost

| Workspace               | Type errors after the bump | After the rename pass    | Source now | Tests now                                            |
| ----------------------- | -------------------------- | ------------------------ | ---------- | ---------------------------------------------------- |
| `packages/api-contract` | 151                        | 0 in source, 53 in tests | 0          | 218 of 218 pass                                      |
| `apps/api`              | 1 583 in 80 of 137 files   | 435, 190 in source       | 0          | 1 266 of 1 313 pass; 29 type errors in tests         |
| `apps/web`              | 844 in 70 files            | 180, 100 in source       | 0          | 8 238 of 8 271 pass; 54 type errors in 11 test files |

| Gate task  | `api-contract` | `apps/api`                       | `apps/web`                                                                                              |
| ---------- | -------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------- |
| lint       | pass           | pass                             | pass (1 warning, not new)                                                                               |
| type-check | pass           | source pass, tests 29 errors     | source pass, tests 54 errors                                                                            |
| test       | pass           | 47 fail                          | 33 fail                                                                                                 |
| build      | pass           | `wrangler deploy --dry-run` pass | pass, with the 11 unported test files excluded in `apps/web/tsconfig.json` (Next type-checks tests too) |

- Diff: 146 files, +1 554 −1 687. Most of it is the rename pass and Prettier reflow.
- Worker bundle: 926.50 KiB, gzip 301.81 KiB. On Effect 3 it was 929.61 KiB, gzip 291.33 KiB. No change that matters.
- The slice test (`apps/api/src/spike-effect4.test.ts`) passes on Node and in real workerd (`apps/api/src/spike-effect4.workerd.test.ts`): contract → real ranking handler → real web handler → the typed client the web uses. 9 of 9.

## Four changes that compile and then fail

Found by running tests, not by the compiler. Each needs a test in the real migration.

1. **A plain object is refused where the contract names a class. This is a production 500.** The v4 HttpApi server encodes the answer with the contract schema. An `S.Class` schema now wants a real instance. `apps/api/src/psd/transforms.ts` builds plain objects typed as `Match` or `RankingTable`. On a warm cache the value comes out of a decode, so it is an instance and it works. On a cold cache it is a plain object: `HttpApiSchemaError: Body — Expected RankingTable`, status 500. No existing test saw it; the slice test did. The spike fixes one handler by decoding before it returns (`apps/api/src/handlers/ranking.ts`). The real choice is open: make the contract `S.Struct`, or construct instances in the transforms.
2. **A config provider given with `Layer.provide` no longer reaches a read inside a service method.** In v4 the provider is a context reference. `Layer.provide` feeds only the layer build. `apps/api/src/config.ts` reads vars per call, by design. Result: `ConfigError: Expected string at ["PSD_IMAGE_BASE_URL"]` with the var set. 28 tests failed this way. The spike uses `Layer.provideMerge` for the env layer. `apps/api/src/index.ts` has five `scheduled` paths with this shape. An alternative is to read config when the layer is built.
3. **A blank path id reads as 0.** `S.NumberFromString` decodes `""` and `" "` to `0`, and `"1e3"` to `1000`. `/ranking/%20` would ask PSD for team 0. The spike adds `PathId` (`packages/api-contract/src/schemas/common.ts`): digits only, then a number. The wire test caught a first version that did not round-trip.
4. **`Effect.partition` flips its result.** v4 returns `[passes, fails]`. Here the compiler did catch all five sites in `apps/api/src/psd/service.ts`, because the two halves have different types. It would be silent where both halves have the same type.

Also changed, and smaller:

- `Config.option` reads `""` as not set. One test names the old behaviour (`SEARCH_INDEX_NAME`, `apps/api/src/config.test.ts`).
- The error status moves from `HttpApiSchema.annotations({ status })` to a third argument `{ httpApiStatus }`. Done in `packages/api-contract/src/schemas/http-errors.ts`. `HttpApiSchema.getStatusError` is gone, so the test now reads the status off `HttpApi.reflect`. All five classes answer their own status.
- `Schema.Date` now means "already a Date". `DateFromStringOrDate` is `S.Union([S.DateFromString, S.Date])` and the round-trip test passes for every endpoint.
- The HTTP client has one error tag, `HttpClientError`, with a `reason`. In v3 the tags were `RequestError` and `ResponseError`. The web's transient-or-permanent logic names tags.
- `HttpApiDecodeError` and `ParseError` are gone from the web's error union. `SchemaError` is what is left. `PERMANENT_BFF_TAGS` shrinks from three tags to two.
- `FiberFailure` is gone. `squashFiberFailure` in `apps/web/src/lib/effect/classify-bff-failure.ts` becomes the identity function. Its tests fail because they build a `FiberFailure` by hand.
- Log level labels changed (`"Warn"`, not `"WARN"` or `"Warning"`). `Logger.replace` is `Logger.layer([...])`. `Logger.minimumLogLevel` is a context reference. These are 80 of the first 258 test failures.
- The platform's own 400 is no longer in an endpoint's error list.

## The rename pass

`spike/effect4-rename.pl` is the pass, in four batches, each with a note on where it came from. It is a text pass. It handles: `Context.Tag` → `Context.Service`, `catchAll` → `catch`, `Either` → `Result` and its field reads, the Schema filter names, `Literal`/`Union`/`Record` argument shapes, `Schema<A, I>` → `Codec<A, I>`, the config names, `Logger.replace`, `ParseResult` formatters.

What it does not do, and a person or an agent must:

- The 57 endpoint setter calls. A one-off script in the spike turned them into options objects; it is not in the file.
- `.left` / `.right` reads in `apps/web`. The pass guards on "the file uses `Result`". That was safe in `apps/api`. It is a guess in a file with layout code.
- The Worker entry point (`apps/api/src/index.ts`), the web client (`apps/web/src/lib/effect/services/BffService.ts`), the error-body guard (`apps/web/src/lib/effect/guard-declared-error-body.ts`).
- A file that uses `Effect` without importing from `"effect"` (for example `apps/web/src/app/sitemap.ts`) is missed by an import filter. Select files by use, not by import.

## How the code reads on Effect 4

An endpoint. Before: five chained calls. After: one object.

```typescript
HttpApiEndpoint.get("getRanking", "/ranking/:teamId", {
  params: { teamId: PathId },
  success: RankingTableArray,
  error: [HttpServiceUnavailable, HttpBadGateway, HttpNotFound],
});
```

A service tag. The class line changes; the layers and the 22 handler yields do not.

```typescript
export class PsdService extends Context.Service<
  PsdService,
  PsdServiceInterface
>()("PsdService") {}
```

The Worker entry point. The four hand-built platform layers become `HttpServer.layerServices`. Services go to the router per request (way 1 of the three in the stack-fit research), so no handler body changed.

```typescript
return HttpApiBuilder.layer(PsdApi).pipe(
  Layer.provide([
    MatchesApiLive,
    OpponentApiLive,
    RankingApiLive,
    RelatedApiLive,
    SearchApiLive,
    FormsApiLive,
  ]),
  HttpRouter.provideRequest(services),
  Layer.provide(HttpServer.layerServices),
);
```

Not tried: `Effect.fn`, static `layer` on the service class, `Clock` and `HttpClient` seams. The spike kept the v3 shape and changed names only. The target shape is the next ticket.

## Not done, not verified

- 47 `apps/api` tests and 33 `apps/web` tests still fail. Read: all are test-side (log capture, `Left`/`Right` in matchers, hand-built `FiberFailure`, `vi.mock("@effect/platform")`, `S.encodeSync` of plain objects), except the items listed above. Not proven one by one.
- `packages/api-contract/src/wire.test.ts`: the round trip is ported. The "no number JSON cannot carry" AST walk is not; the v4 AST is a different model.
- `apps/web/src/app/__tests__/cross-page-consistency.test.ts` rule 10 still looks for `Context.Tag`.
- The other five handlers got no decode fix for finding 1. They would answer 500 on a cold cache.
- `test/hooks/pre-commit.test.ts` and `test/scripts/vr-docker.test.ts` in `apps/web` fail too. Not checked against `main`; they may fail in any fresh worktree.
- No deploy. No Vercel build. No `startup_time_ms`. The build ran with no BFF on `localhost:8787`, so every BFF read took its degrade path.
- A v4 web client against the live v3 Worker. This decides whether the two apps can deploy apart.

## Run it again

```bash
git worktree add ../kcvv-prototype-3942 prototype/issue-3942
cd ../kcvv-prototype-3942 && corepack pnpm install
corepack pnpm --filter @kcvv/api-contract test
corepack pnpm --filter @kcvv/api exec vitest run src/spike-effect4.test.ts src/spike-effect4.workerd.test.ts
```
