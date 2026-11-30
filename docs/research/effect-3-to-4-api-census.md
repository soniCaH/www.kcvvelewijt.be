# Effect 3 to 4: every Effect API this repo uses, and what it becomes

> Research for [#3938](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3938), a ticket of the
> map [#3936](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3936). Written 2026-11-30.
> **Nothing in the code was changed.** Repo facts are read from `origin/main` at `d4e2babf1`
> (`effect` 3.22.5, `@effect/platform` 0.97.2). Effect 4 facts come from the official migration
> guide on `main` of `Effect-TS/effect`, and from the published `effect@4.1.7` source where the
> guide says nothing.

## Summary

- The repo uses **208 Effect APIs** in 231 files. **109 keep their name and their job**, **43 are a
  rename only**, **37 change shape** (the compiler stops you), **13 change behaviour** (the code can
  still compile and then act differently) and **6 are removed**.
- The largest mechanical jobs: `Context.Tag` → `Context.Service` (26 services), `Either` → `Result`
  (63 `Effect.either`, 43 `Either.isLeft`/`isRight`), `Effect.catchAll` → `Effect.catch` (40), and
  the HttpApi contract, where every fluent setter (`.setPath`, `.addSuccess`, `.addError`: 57 calls)
  becomes one options object.
- The three riskiest changes compile and then fail in production: the status annotation on the five
  HTTP error classes (a mechanical rename makes every declared error answer 500), `Schema.Date`
  (silently stops accepting a date string, and every match carries one), and the web's
  permanent-or-transient failure classifier (its three inputs all change: `ParseError`,
  `HttpApiDecodeError` and the `FiberFailure` unwrap).
- One hint in the map is wrong for this repo: the "typed `catch*` skips a cause that holds a defect"
  rule is **not new** for `catchAll`, `orElseSucceed`, `either`, `option` and `ignore`. The guide
  says v3 already did that. It is new only for `catchTag`, `catchTags` and `catchIf`: 11 production
  sites.
- No API we use is left without a route. Two need a redesign instead of a replacement: the
  `FiberFailure` unwrap and the fast-check property test.

## How this was counted

One command lists every tracked file that imports Effect; a Perl pass over those files counts each
`Namespace.member` and skips comment lines. `S.` and `Schema.` are counted together (73 files
import `Schema as S`).

```bash
git grep -lE "from ['\"](effect|@effect/)" -- '*.ts' '*.tsx' '*.mts'   # 231 files
# apps/api 96, apps/web 109, packages/api-contract 26
```

- **Uses (production)**: code lines that use the API, then how many of those sit outside tests
  (`*.test.*`, `__tests__`, `test-helpers`, `test-utils`, stories).
- The counts in the map were hints. Re-counted: `Effect.either` 63 (same), `S.Class` 45 (same),
  `S.TaggedError` 5 (same), `Effect.catchAll` 40 code uses (the map says 41: one is prose in a
  comment), `Either.` 48 (same), `Context.Tag` 26 (same).

### The change column

| Word          | Meaning                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------- |
| **unchanged** | Same name, same job. Only the import path may move.                                         |
| **rename**    | A new name or a new module. Same arguments, same result.                                    |
| **shape**     | The call or the type changes. The old code no longer compiles, so nothing slips through.    |
| **behaviour** | The old code can still compile, and then does something else. These are listed again below. |
| **removed**   | The guide names no replacement.                                                             |

### The source column

Every row cites the guide's own words. Line numbers are those of `main` on 2026-11-30 (the rename
map says it was generated at head `db1629c6`).

| Key                 | File                                                                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `map`               | <https://github.com/Effect-TS/effect/blob/main/migration/v3-to-v4.md>                                                          |
| `error-handling`    | <https://github.com/Effect-TS/effect/blob/main/migration/error-handling.md>                                                    |
| `services`          | <https://github.com/Effect-TS/effect/blob/main/migration/services.md>                                                          |
| `cause`             | <https://github.com/Effect-TS/effect/blob/main/migration/cause.md>                                                             |
| `runtime`           | <https://github.com/Effect-TS/effect/blob/main/migration/runtime.md>                                                           |
| `layer-memoization` | <https://github.com/Effect-TS/effect/blob/main/migration/layer-memoization.md>                                                 |
| `yieldable`         | <https://github.com/Effect-TS/effect/blob/main/migration/yieldable.md>                                                         |
| `generators`        | <https://github.com/Effect-TS/effect/blob/main/migration/generators.md>                                                        |
| `schema`            | <https://github.com/Effect-TS/effect/blob/main/migration/schema.md>                                                            |
| a file "in 4.1.7"   | `src/` of the npm package `effect@4.1.7`, the same tree as <https://github.com/Effect-TS/effect/tree/main/packages/effect/src> |

"No map entry" means the rename map does not list the API. The map is generated from the API diff,
so an API it does not list did not change its declaration; each of those rows was also checked
against the `effect@4.1.7` exports.

## The table

### Services and layers

| v3 API                    | v4 API                                 | Change    | Uses (production) | Example sites                                                                       | Source and its wording                                                                           |
| ------------------------- | -------------------------------------- | --------- | ----------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `Context.Tag`             | `Context.Service<Self, Shape>()(id)`   | shape     | 26 (26)           | `apps/api/src/cache/kv-cache.ts:262`<br>`apps/api/src/email/resend.ts:62`           | services:228 "`Context.Tag(id)<Self, Shape>()` → `Context.Service<Self, Shape>()(id)`"; map:9833 |
| `Layer.Layer`             | `Layer.Layer`                          | unchanged | 11 (3)            | `apps/api/src/psd/gate.ts:145`<br>`apps/api/src/webhooks/darts-paid-handler.ts:177` | map:11942 "The type remains with `Layer<ROut, E, RIn>` parameter order."                         |
| `Layer.effect`            | `Layer.effect`                         | unchanged | 13 (10)           | `apps/api/src/cache/kv-cache.ts:813`<br>`apps/api/src/psd/gate.ts:96`               | no map entry; `Layer.ts` in 4.1.7 exports it. map:12020 adds "`Layer.scoped` -> `Layer.effect`"  |
| `Layer.succeed`           | `Layer.succeed`                        | unchanged | 165 (17)          | `apps/api/src/email/resend.ts:67`<br>`apps/api/src/env.ts:26`                       | no map entry; exported by `Layer.ts` in 4.1.7                                                    |
| `Layer.empty`             | `Layer.empty`                          | unchanged | 1 (0)             | `apps/api/src/cache/kv-cache.test.ts:96`                                            | no map entry; exported by `Layer.ts` in 4.1.7                                                    |
| `Layer.merge`             | `Layer.merge`                          | unchanged | 4 (1)             | `apps/api/src/env.ts:25`<br>`apps/api/src/cache/kv-cache.test.ts:1317`              | no map entry; exported by `Layer.ts` in 4.1.7                                                    |
| `Layer.mergeAll`          | `Layer.mergeAll`                       | unchanged | 26 (9)            | `apps/api/src/index.ts:69`<br>`apps/api/src/index.ts:197`                           | no map entry; exported by `Layer.ts` in 4.1.7                                                    |
| `Layer.provide`           | `Layer.provide`                        | unchanged | 62 (29)           | `apps/api/src/index.ts:73`<br>`apps/api/src/index.ts:84`                            | no map entry; exported by `Layer.ts` in 4.1.7                                                    |
| `Layer.provideMerge`      | `Layer.provideMerge`                   | unchanged | 14 (3)            | `apps/api/src/index.ts:105`<br>`apps/api/src/psd/background-live.ts:24`             | no map entry; exported by `Layer.ts` in 4.1.7                                                    |
| `Layer.setConfigProvider` | `ConfigProvider.layer(configProvider)` | rename    | 1 (1)             | `apps/api/src/env.ts:27`                                                            | map:12030 "Use the dedicated ConfigProvider layer constructor."                                  |

### Effect

| v3 API                      | v4 API                                                           | Change    | Uses (production) | Example sites                                                                                                              | Source and its wording                                                                                                                                                                                                       |
| --------------------------- | ---------------------------------------------------------------- | --------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Effect.Effect`             | `Effect.Effect`                                                  | unchanged | 228 (177)         | `apps/api/src/auth/bff-key.ts:32`<br>`apps/api/src/cache/daily-ceiling.ts:26`                                              | map:10101 "Still exported in v4"                                                                                                                                                                                             |
| `Effect.gen`                | `Effect.gen`                                                     | unchanged | 410 (153)         | `apps/api/src/auth/bff-key.ts:33`<br>`apps/api/src/cache/daily-ceiling.ts:28`                                              | map:10303 "Still exported in v4"; generators:28 only `Effect.gen(this, …)` changes, and this repo has 0 of those                                                                                                             |
| `Effect.succeed`            | `Effect.succeed`                                                 | unchanged | 642 (37)          | `apps/api/src/cache/kv-cache.ts:424`<br>`apps/api/src/handlers/related.ts:49`                                              | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.fail`               | `Effect.fail`                                                    | unchanged | 136 (37)          | `apps/api/src/cache/kv-cache.ts:355`<br>`apps/api/src/cache/kv-cache.ts:610`                                               | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.die`                | `Effect.die`                                                     | unchanged | 93 (1)            | `apps/web/src/app/(main)/tegenstander/[clubId]/page.tsx:300`<br>`apps/api/src/handlers/matches.test.ts:71`                 | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.sync`               | `Effect.sync`                                                    | unchanged | 54 (10)           | `apps/api/src/psd/background-live.ts:47`<br>`apps/api/src/psd/gate.ts:148`                                                 | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.promise`            | `Effect.promise`                                                 | unchanged | 11 (10)           | `apps/api/src/cache/kv-cache.ts:454`<br>`apps/api/src/cache/kv-cache.ts:637`                                               | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.tryPromise`         | `Effect.tryPromise`                                              | unchanged | 72 (68)           | `apps/api/src/cache/kv-cache.ts:216`<br>`apps/api/src/cache/kv-cache.ts:222`                                               | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.try`                | `Effect.try`                                                     | unchanged | 9 (9)             | `apps/api/src/cache/kv-cache.ts:341`<br>`apps/api/src/psd/service.ts:280`                                                  | map:10477 "Use the callback overload for Cause.UnknownError, or the object overload with try and catch". All 9 production sites use the object overload                                                                      |
| `Effect.suspend`            | `Effect.suspend`                                                 | unchanged | 4 (2)             | `apps/api/src/psd/service.ts:964`<br>`apps/api/src/psd/service.ts:978`                                                     | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.void`               | `Effect.void`                                                    | unchanged | 14 (5)            | `apps/api/src/cache/kv-cache.ts:590`<br>`apps/api/src/cache/kv-cache.ts:615`                                               | no map entry; `Effect.ts` in 4.1.7 exports `void_ as void`                                                                                                                                                                   |
| `Effect.never`              | `Effect.never`                                                   | unchanged | 5 (0)             | `apps/api/src/cache/kv-cache.test.ts:1267`<br>`apps/api/src/cache/kv-cache.test.ts:1634`                                   | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.map`                | `Effect.map`                                                     | unchanged | 58 (55)           | `apps/api/src/cache/kv-cache.ts:349`<br>`apps/api/src/handlers/matches.ts:98`                                              | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.flatMap`            | `Effect.flatMap`                                                 | unchanged | 34 (24)           | `apps/api/src/cache/kv-cache.ts:345`<br>`apps/api/src/handlers/ranking.ts:77`                                              | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.tap`                | `Effect.tap`                                                     | unchanged | 3 (3)             | `apps/api/src/search/sanity-index-sync.ts:621`<br>`apps/api/src/search/sanity-index-sync.ts:686`                           | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.as`                 | `Effect.as`                                                      | unchanged | 22 (22)           | `apps/api/src/forms/turnstile.ts:65`<br>`apps/api/src/handlers/search.ts:69`                                               | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.asVoid`             | `Effect.asVoid`                                                  | unchanged | 5 (5)             | `apps/api/src/sanity/mutation.ts:278`<br>`apps/api/src/sanity/mutation.ts:600`                                             | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.zip`                | `Effect.zip`                                                     | unchanged | 1 (1)             | `apps/api/src/psd/service.ts:1022`                                                                                         | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.zipRight`           | `Effect.andThen`                                                 | rename    | 8 (8)             | `apps/api/src/cache/kv-cache.ts:351`<br>`apps/api/src/cache/kv-cache.ts:429`                                               | map:10561 "Sequence the Effects and retain the second result."                                                                                                                                                               |
| `Effect.flip`               | `Effect.flip`                                                    | unchanged | 10 (0)            | `apps/api/src/cache/kv-cache.test.ts:1883`<br>`apps/api/src/cache/kv-cache.test.ts:1918`                                   | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.all`                | `Effect.all`                                                     | unchanged | 22 (21)           | `apps/api/src/psd/service.ts:548`<br>`apps/api/src/psd/service.ts:680`                                                     | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.forEach`            | `Effect.forEach`                                                 | unchanged | 13 (13)           | `apps/api/src/handlers/darts.ts:136`<br>`apps/api/src/handlers/forms.ts:162`                                               | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.partition`          | `Effect.partition`, result tuple reversed                        | behaviour | 5 (5)             | `apps/api/src/psd/service.ts:556`<br>`apps/api/src/psd/service.ts:831`                                                     | map:10393 "The tuple is now [passes, fails], the reverse of v3 [failures, successes]."                                                                                                                                       |
| `Effect.filterOrFail`       | `Effect.filterOrFail`                                            | unchanged | 1 (1)             | `apps/api/src/handlers/related.ts:38`                                                                                      | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.catchAll`           | `Effect.catch`                                                   | rename    | 40 (37)           | `apps/api/src/cache/kv-cache.ts:347`<br>`apps/api/src/cache/kv-cache.ts:350`                                               | error-handling:11; map:10197 "Rename to Effect.catch." The defect rule is not new for this one: error-handling:105 "In v3 only some operators behaved this way (`catchAll`, …"                                               |
| `Effect.catchAllCause`      | `Effect.catchCause`                                              | rename    | 8 (8)             | `apps/api/src/psd/service.ts:764`<br>`apps/web/src/app/(main)/evenementen/[slug]/page.tsx:160`                             | error-handling:12; map:10199 "Use the shortened v4 cause-handler name."                                                                                                                                                      |
| `Effect.catchAllDefect`     | `Effect.catchDefect`                                             | rename    | 2 (2)             | `apps/api/src/webhooks/darts-paid-handler.ts:202`<br>`apps/api/src/webhooks/index-handler.ts:441`                          | error-handling:13; map:10201                                                                                                                                                                                                 |
| `Effect.catchTag`           | `Effect.catchTag`                                                | behaviour | 11 (6)            | `apps/api/src/handlers/related.ts:49`<br>`apps/api/src/psd/service.ts:818`                                                 | map:10211 "Causes containing defects skip typed recovery and convert typed errors to defects"; error-handling:107 says v3 `catchTag` "ran the handler and dropped the defect"                                                |
| `Effect.catchTags`          | `Effect.catchTags`                                               | behaviour | 3 (3)             | `apps/web/src/app/(main)/tegenstander/[clubId]/page.tsx:275`<br>`apps/web/src/app/(main)/wedstrijd/[matchId]/page.tsx:313` | map:10213, same wording; error-handling:107                                                                                                                                                                                  |
| `Effect.catchIf`            | `Effect.catchIf`                                                 | behaviour | 1 (1)             | `apps/api/src/handlers/ranking.ts:84`                                                                                      | map:10203, same wording; error-handling:107                                                                                                                                                                                  |
| `Effect.tapError`           | `Effect.tapError`                                                | unchanged | 17 (17)           | `apps/api/src/config.ts:176`<br>`apps/api/src/handlers/forms.ts:44`                                                        | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.tapErrorTag`        | `Effect.tapErrorTag`                                             | unchanged | 1 (1)             | `apps/api/src/handlers/ranking.ts:76`                                                                                      | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.mapError`           | `Effect.mapError`                                                | behaviour | 33 (33)           | `apps/api/src/handlers/darts.ts:42`<br>`apps/api/src/handlers/darts.ts:97`                                                 | map:10353 "Maps every typed error in the cause, preserving defects, interruptions and reason order."; error-handling:159 "Previously these operators mapped only the first typed error and discarded the remaining reasons." |
| `Effect.orDie`              | `Effect.orDie`                                                   | unchanged | 42 (36)           | `apps/api/src/cache/kv-cache.ts:533`<br>`apps/api/src/config.ts:176`                                                       | map:10379 "Converts typed errors to defects. If a defect is already present, every typed error is converted to a defect"                                                                                                     |
| `Effect.orElseSucceed`      | `Effect.orElseSucceed`                                           | unchanged | 13 (13)           | `apps/api/src/cache/kv-cache.ts:822`<br>`apps/api/src/cache/kv-cache.ts:827`                                               | map:10387; error-handling:105 lists it among the v3 operators that already skipped a cause holding a defect                                                                                                                  |
| `Effect.either`             | `Effect.result` (returns `Result`)                               | shape     | 63 (8)            | `apps/api/src/cache/kv-cache.ts:554`<br>`apps/api/src/cache/kv-cache.ts:763`                                               | map:10251 "V4 represents typed success/failure as `Result` instead of `Either`."; error-handling:105 lists `either` as already skipping a defect cause in v3                                                                 |
| `Effect.option`             | `Effect.option`                                                  | unchanged | 3 (3)             | `apps/api/src/cache/kv-cache.ts:362`<br>`apps/api/src/psd/service.ts:489`                                                  | map:10375; error-handling:105 lists `option` as already skipping a defect cause in v3                                                                                                                                        |
| `Effect.ignore`             | `Effect.ignore`                                                  | unchanged | 1 (1)             | `apps/api/src/sanity/mutation.ts:446`                                                                                      | map:10311 "Ignores recoverable typed errors only."; error-handling:105 (already so in v3)                                                                                                                                    |
| `Effect.exit`               | `Effect.exit`                                                    | unchanged | 1 (0)             | `apps/api/src/handlers/related.test.ts:292`                                                                                | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.retry`              | `Effect.retry`                                                   | behaviour | 3 (3)             | `apps/api/src/search/index-manifest.ts:164`<br>`apps/api/src/search/sanity-index-sync.ts:364`                              | map:10417 "Retries typed source errors, including those alongside interruptions."; error-handling:140 "`Fail(e) + Interrupt` now enters the typed error path instead of propagating unchanged."                              |
| `Effect.timeout`            | `Effect.timeout`, fails with `Cause.TimeoutError`                | shape     | 11 (11)           | `apps/api/src/psd/service.ts:1027`<br>`apps/api/src/search/ai-answer.ts:121`                                               | cause:132 "`Cause.TimeoutException` → `Cause.TimeoutError`"; `Effect.ts:9271` in 4.1.7 shows `error._tag // => "TimeoutError"`                                                                                               |
| `Effect.timeoutOption`      | `Effect.timeoutOption`                                           | unchanged | 2 (2)             | `apps/api/src/cache/kv-cache.ts:555`<br>`apps/api/src/cache/kv-cache.ts:764`                                               | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.sleep`              | `Effect.sleep`                                                   | unchanged | 5 (0)             | `apps/api/src/cache/kv-cache.test.ts:804`<br>`apps/api/src/cache/kv-cache.test.ts:839`                                     | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.ensuring`           | `Effect.ensuring`                                                | unchanged | 2 (2)             | `apps/api/src/cache/kv-cache.ts:600`<br>`apps/api/src/psd/gate.ts:69`                                                      | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.acquireUseRelease`  | `Effect.acquireUseRelease`                                       | unchanged | 1 (1)             | `apps/api/src/sanity/mutation.ts:418`                                                                                      | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.scoped`             | `Effect.scoped`                                                  | unchanged | 1 (1)             | `apps/api/src/psd/background-live.ts:49`                                                                                   | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.makeSemaphore`      | `Semaphore.make`                                                 | rename    | 1 (1)             | `apps/api/src/sync/psd-sanity-sync.ts:624`                                                                                 | map:10347 "Semaphore constructors moved to `effect/Semaphore`."                                                                                                                                                              |
| `Effect.serviceOption`      | `Effect.serviceOption`                                           | unchanged | 1 (1)             | `apps/api/src/cache/kv-cache.ts:403`                                                                                       | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.provide`            | `Effect.provide`                                                 | behaviour | 493 (13)          | `apps/api/src/index.ts:239`<br>`apps/api/src/index.ts:266`                                                                 | layer-memoization:8 "a layer already built by an enclosing `Effect.provide` or runtime is reused by nested `Effect.provide` calls"                                                                                           |
| `Effect.withConfigProvider` | `Effect.provideService(ConfigProvider.ConfigProvider, provider)` | shape     | 8 (2)             | `apps/api/src/index.ts:169`<br>`apps/api/src/psd/gate-do.ts:55`                                                            | map:10517 "Provide `ConfigProvider.ConfigProvider` for the target Effect."                                                                                                                                                   |
| `Effect.runPromise`         | `Effect.runPromise`, rejects with the squashed cause             | behaviour | 395 (11)          | `apps/api/src/index.ts:167`<br>`apps/api/src/index.ts:237`                                                                 | map:13910 "`Runtime.FiberFailure` -> `none`: The runner error wrapper was removed"; `internal/effect.ts:5852-5857` in 4.1.7: `throw causeSquash(exit.cause)`                                                                 |
| `Effect.runPromiseExit`     | `Effect.runPromiseExit`                                          | unchanged | 13 (0)            | `apps/api/src/cache/kv-cache.test.ts:568`<br>`apps/api/src/cache/kv-cache.test.ts:879`                                     | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.log`                | `Effect.log`                                                     | unchanged | 73 (73)           | `apps/api/src/psd/service.ts:428`<br>`apps/api/src/psd/service.ts:504`                                                     | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.logInfo`            | `Effect.logInfo`                                                 | unchanged | 3 (3)             | `apps/api/src/handlers/darts.ts:66`<br>`apps/api/src/handlers/darts.ts:99`                                                 | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.logWarning`         | `Effect.logWarning`                                              | unchanged | 15 (15)           | `apps/api/src/cache/kv-cache.ts:352`<br>`apps/api/src/cache/kv-cache.ts:487`                                               | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.logError`           | `Effect.logError`                                                | unchanged | 21 (21)           | `apps/api/src/auth/bff-key.ts:36`<br>`apps/api/src/cache/kv-cache.ts:487`                                                  | no map entry; exported by `Effect.ts` in 4.1.7                                                                                                                                                                               |
| `Effect.annotateLogs`       | `Effect.annotateLogs`                                            | unchanged | 1 (1)             | `apps/api/src/sync/psd-sanity-sync.ts:1201`                                                                                | map:10177 "Still exported in v4"                                                                                                                                                                                             |

### Either, Option, Exit, Cause, Data

| v3 API                   | v4 API                                                | Change    | Uses (production) | Example sites                                                                                          | Source and its wording                                                                                              |
| ------------------------ | ----------------------------------------------------- | --------- | ----------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `Either.Either`          | `Result.Result`                                       | rename    | 1 (1)             | `apps/web/src/lib/env/server.ts:86`                                                                    | map:10589 "`Either<A, E>` became `Result<A, E>`; Right and Left became Success and Failure."                        |
| `Either.isLeft`          | `Result.isFailure`                                    | rename    | 27 (13)           | `apps/api/src/cache/kv-cache.ts:569`<br>`apps/api/src/sanity/config.ts:47`                             | map:10639 "Left is now the Failure variant."                                                                        |
| `Either.isRight`         | `Result.isSuccess`                                    | rename    | 16 (3)            | `apps/api/src/cache/kv-cache.ts:774`<br>`apps/api/src/sync/psd-sanity-sync.ts:682`                     | map:10641 "Right is now the Success variant."                                                                       |
| `Either.getOrElse`       | `Result.getOrElse`                                    | rename    | 1 (1)             | `apps/api/src/search/sanity-index-sync.ts:585`                                                         | map:10627 "Moved unchanged to Result."                                                                              |
| `Either.getOrUndefined`  | `Result.getOrUndefined`                               | rename    | 2 (2)             | `apps/web/src/lib/forms/decode-form-body.ts:29`<br>`apps/web/src/lib/forms/decode-form-body.ts:30`     | map:10633 "Moved unchanged to Result."                                                                              |
| `Either.getOrThrowWith`  | `Result.getOrThrowWith`                               | rename    | 1 (1)             | `apps/web/src/lib/env/server.ts:87`                                                                    | map:10631 "Moved to Result; the callback receives the Failure value."                                               |
| `Option.Option`          | `Option.Option`, no longer an Effect                  | shape     | 6 (5)             | `apps/api/src/cache/kv-cache.ts:339`<br>`apps/api/src/cache/kv-cache.ts:543`                           | map:13182 "The union type remains, but Option is no longer an Effect or STM subtype."; yieldable:18                 |
| `Option.some`            | `Option.some`                                         | unchanged | 6 (2)             | `apps/api/src/cache/kv-cache.ts:589`<br>`apps/api/src/psd/service.ts:749`                              | no map entry; exported by `Option.ts` in 4.1.7                                                                      |
| `Option.none`            | `Option.none`                                         | unchanged | 9 (7)             | `apps/api/src/cache/kv-cache.ts:608`<br>`apps/api/src/cache/kv-cache.ts:733`                           | no map entry; exported by `Option.ts` in 4.1.7                                                                      |
| `Option.isSome`          | `Option.isSome`                                       | unchanged | 20 (17)           | `apps/api/src/cache/kv-cache.ts:290`<br>`apps/api/src/cache/kv-cache.ts:585`                           | no map entry; exported by `Option.ts` in 4.1.7                                                                      |
| `Option.isNone`          | `Option.isNone`                                       | unchanged | 4 (4)             | `apps/api/src/cache/kv-cache.ts:557`<br>`apps/api/src/cache/kv-cache.ts:766`                           | no map entry; exported by `Option.ts` in 4.1.7                                                                      |
| `Option.map`             | `Option.map`                                          | unchanged | 2 (2)             | `apps/api/src/cache/kv-cache.ts:806`<br>`apps/api/src/email/resend.ts:40`                              | no map entry; exported by `Option.ts` in 4.1.7                                                                      |
| `Option.flatMap`         | `Option.flatMap`                                      | unchanged | 1 (0)             | `packages/api-contract/src/wire.test.ts:109`                                                           | no map entry; exported by `Option.ts` in 4.1.7                                                                      |
| `Option.getOrElse`       | `Option.getOrElse`                                    | unchanged | 2 (2)             | `apps/api/src/cache/kv-cache.ts:735`<br>`apps/api/src/psd/service.ts:1033`                             | no map entry; exported by `Option.ts` in 4.1.7                                                                      |
| `Option.getOrNull`       | `Option.getOrNull`                                    | unchanged | 5 (5)             | `apps/api/src/handlers/forms.ts:37`<br>`apps/web/src/components/darts/DartsSignup/DartsSignup.tsx:133` | no map entry; exported by `Option.ts` in 4.1.7                                                                      |
| `Option.getOrUndefined`  | `Option.getOrUndefined`                               | unchanged | 2 (2)             | `apps/api/src/config.ts:119`<br>`apps/api/src/email/resend.ts:39`                                      | no map entry; exported by `Option.ts` in 4.1.7                                                                      |
| `Option.getOrThrow`      | `Option.getOrThrow`                                   | unchanged | 2 (0)             | `apps/api/src/email/resend.test.ts:127`<br>`apps/api/src/handlers/forms.test.ts:243`                   | no map entry; exported by `Option.ts` in 4.1.7                                                                      |
| `Exit.Failure`           | `Exit.Failure`                                        | unchanged | 1 (0)             | `apps/api/src/email/resend.test.ts:125`                                                                | map:10769 "Still exported with _tag Failure and cause"                                                              |
| `Exit.isFailure`         | `Exit.isFailure`                                      | unchanged | 14 (0)            | `apps/api/src/handlers/darts.test.ts:178`<br>`apps/api/src/handlers/darts.test.ts:188`                 | no map entry; exported by `Exit.ts` in 4.1.7                                                                        |
| `Exit.isSuccess`         | `Exit.isSuccess`                                      | unchanged | 13 (0)            | `apps/api/src/handlers/darts.test.ts:170`<br>`apps/api/src/handlers/darts.test.ts:240`                 | no map entry; exported by `Exit.ts` in 4.1.7                                                                        |
| `Exit.succeed`           | `Exit.succeed`                                        | unchanged | 5 (0)             | `apps/api/src/handlers/darts.test.ts:91`<br>`apps/api/src/handlers/darts.test.ts:116`                  | no map entry; exported by `Exit.ts` in 4.1.7                                                                        |
| `Cause.squash`           | `Cause.squash`                                        | unchanged | 4 (1)             | `apps/web/src/lib/effect/classify-bff-failure.ts:68`<br>`apps/api/src/email/resend.test.ts:41`         | no map entry; exported by `Cause.ts` in 4.1.7                                                                       |
| `Cause.failureOption`    | `Cause.findErrorOption`                               | rename    | 4 (0)             | `apps/api/src/email/resend.test.ts:124`<br>`apps/api/src/handlers/darts.test.ts:178`                   | cause:114; map:9331 "Direct Option-based replacement for extracting the first typed Fail error value."              |
| `Cause.isFailType`       | `Cause.isFailReason`, on one entry of `cause.reasons` | shape     | 2 (0)             | `apps/web/src/lib/sanity/fetch-groq.test.ts:82`<br>`apps/web/src/lib/sanity/fetch-groq.test.ts:122`    | cause:80; map:9359 "Apply this guard to an entry of cause.reasons; Cause itself is no longer a Fail union variant." |
| `Cause.isDieType`        | `Cause.isDieReason`, on one entry of `cause.reasons`  | shape     | 2 (0)             | `apps/web/src/lib/sanity/fetch-groq.test.ts:83`<br>`apps/web/src/lib/sanity/fetch-groq.test.ts:123`    | cause:81; map:9351 "Apply this guard to an entry of cause.reasons"                                                  |
| `Cause.TimeoutException` | `Cause.TimeoutError`                                  | rename    | 1 (1)             | `apps/web/src/lib/effect/services/BffService.ts:30`                                                    | cause:132; map:9311 "Rename the class/type and update the discriminant from TimeoutException to TimeoutError."      |
| `Data.TaggedError`       | `Data.TaggedError`                                    | unchanged | 7 (5)             | `apps/api/src/psd/errors.ts:3`<br>`apps/api/src/psd/errors.ts:11`                                      | no map entry; exported by `Data.ts` in 4.1.7                                                                        |

### Runtime

| v3 API                        | v4 API                | Change    | Uses (production) | Example sites                                                                                                                  | Source and its wording                                                                                         |
| ----------------------------- | --------------------- | --------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `Runtime.isFiberFailure`      | none                  | removed   | 15 (1)            | `apps/web/src/lib/effect/classify-bff-failure.ts:67`<br>`apps/web/src/app/(main)/ploegen/[slug]/wedstrijden/page.test.tsx:149` | map:13936 "FiberFailure no longer exists; use an Exit-returning runner and inspect Exit or Cause."             |
| `Runtime.FiberFailureCauseId` | none                  | removed   | 3 (1)             | `apps/web/src/lib/effect/classify-bff-failure.ts:68`<br>`apps/web/src/app/__tests__/failed-read-boundaries.test.ts:159`        | map:13912 "The FiberFailure wrapper and its cause marker were removed; inspect Cause through Exit instead."    |
| `ManagedRuntime.make`         | `ManagedRuntime.make` | unchanged | 1 (1)             | `apps/web/src/lib/effect/runtime.ts:68`                                                                                        | no map entry for `make`; map:12308 "The handle remains but is no longer an Effect … make accepts { memoMap }." |

### Config

| v3 API                    | v4 API                       | Change    | Uses (production) | Example sites                                                           | Source and its wording                                                                                                                   |
| ------------------------- | ---------------------------- | --------- | ----------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `Config.Config`           | `Config.Config`              | unchanged | 2 (0)             | `apps/api/src/config.test.ts:29`<br>`apps/api/src/config.test.ts:34`    | map:9605 "The model remains a yieldable Effect"                                                                                          |
| `Config.string`           | `Config.String`              | rename    | 8 (5)             | `apps/api/src/config.ts:46`<br>`apps/api/src/config.ts:53`              | map:9667 "Direct constructor rename."                                                                                                    |
| `Config.redacted`         | `Config.Redacted`            | rename    | 1 (0)             | `apps/api/src/config.workerd.test.ts:24`                                | map:9661 "The string/path overload remains"                                                                                              |
| `Config.all`              | `Config.all`                 | unchanged | 2 (2)             | `apps/api/src/config.ts:73`<br>`apps/api/src/sanity/config.ts:21`       | map:9617 "If any child is absent and none fail, Config.withDefault replaces the whole group". No site here puts `withDefault` on a group |
| `Config.map`              | `Config.map`                 | unchanged | 8 (8)             | `apps/api/src/config.ts:42`<br>`apps/api/src/config.ts:48`              | no map entry; exported by `Config.ts` in 4.1.7                                                                                           |
| `Config.option`           | `Config.option`              | unchanged | 1 (1)             | `apps/api/src/config.ts:118`                                            | map:9651 "Returns None for an absent config"                                                                                             |
| `Config.withDefault`      | `Config.withDefault`         | unchanged | 4 (4)             | `apps/api/src/config.ts:47`<br>`apps/api/src/config.ts:54`              | map:9679 "Defaults absent configs … Validation and source errors still propagate."                                                       |
| `ConfigError.ConfigError` | `Config.ConfigError`         | shape     | 4 (4)             | `apps/api/src/config.ts:167`<br>`apps/api/src/config.ts:174`            | map:9691 "Config errors are now a class in effect/Config wrapping either ConfigProvider.SourceError or Schema.SchemaError."              |
| `ConfigProvider.fromJson` | `ConfigProvider.fromUnknown` | rename    | 3 (1)             | `apps/api/src/config.ts:31`<br>`apps/api/src/config.workerd.test.ts:22` | map:9759 "Renamed to reflect support for any in-memory JavaScript value."                                                                |

### Schedule, Redacted, Ref, Logger, Array

| v3 API                   | v4 API                                             | Change    | Uses (production) | Example sites                                                                                    | Source and its wording                                                                                                                               |
| ------------------------ | -------------------------------------------------- | --------- | ----------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Schedule.exponential`   | `Schedule.exponential`                             | unchanged | 2 (2)             | `apps/api/src/search/index-manifest.ts:13`<br>`apps/api/src/search/sanity-index-sync.ts:126`     | no map entry; exported by `Schedule.ts` in 4.1.7                                                                                                     |
| `Schedule.jittered`      | `Schedule.jittered`                                | unchanged | 2 (2)             | `apps/api/src/search/index-manifest.ts:14`<br>`apps/api/src/search/sanity-index-sync.ts:127`     | no map entry; exported by `Schedule.ts` in 4.1.7                                                                                                     |
| `Schedule.recurs`        | `Schedule.recurs`                                  | unchanged | 2 (2)             | `apps/api/src/search/index-manifest.ts:15`<br>`apps/api/src/search/sanity-index-sync.ts:128`     | no map entry; exported by `Schedule.ts` in 4.1.7                                                                                                     |
| `Schedule.intersect`     | `Schedule.max`                                     | rename    | 2 (2)             | `apps/api/src/search/index-manifest.ts:15`<br>`apps/api/src/search/sanity-index-sync.ts:128`     | map:14366 "Use Schedule.max for slowest-delay composition. It outputs the selected Duration rather than a tuple of both outputs."                    |
| `Redacted.Redacted`      | `Redacted.Redacted`                                | unchanged | 1 (1)             | `apps/api/src/psd/slack-alert.ts:203`                                                            | map:13756 "The sensitive-value wrapper remains and now optionally carries a label."                                                                  |
| `Redacted.make`          | `Redacted.make`                                    | unchanged | 6 (2)             | `apps/api/src/config.ts:42`<br>`apps/api/src/config.ts:48`                                       | no map entry; exported by `Redacted.ts` in 4.1.7                                                                                                     |
| `Redacted.value`         | `Redacted.value`                                   | unchanged | 14 (10)           | `apps/api/src/auth/bff-key.ts:40`<br>`apps/api/src/config.ts:85`                                 | no map entry; exported by `Redacted.ts` in 4.1.7                                                                                                     |
| `Redacted.isRedacted`    | `Redacted.isRedacted`                              | unchanged | 1 (0)             | `apps/api/src/sanity/config.test.ts:22`                                                          | no map entry; exported by `Redacted.ts` in 4.1.7                                                                                                     |
| `Ref.Ref`                | `Ref.Ref`, no longer an Effect                     | unchanged | 1 (1)             | `apps/api/src/cache/kv-cache.ts:543`                                                             | map:13768 "now Pipeable rather than an Effect or Readable subtype; read it explicitly with Ref.get". Every read here already goes through `Ref.get`  |
| `Ref.make`               | `Ref.make`                                         | unchanged | 5 (5)             | `apps/api/src/cache/kv-cache.ts:733`<br>`apps/api/src/search/sanity-index-sync.ts:296`           | no map entry; exported by `Ref.ts` in 4.1.7                                                                                                          |
| `Ref.get`                | `Ref.get`                                          | unchanged | 5 (5)             | `apps/api/src/cache/kv-cache.ts:735`<br>`apps/api/src/search/sanity-index-sync.ts:549`           | no map entry; exported by `Ref.ts` in 4.1.7                                                                                                          |
| `Ref.set`                | `Ref.set`                                          | unchanged | 7 (7)             | `apps/api/src/cache/kv-cache.ts:589`<br>`apps/api/src/search/sanity-index-sync.ts:322`           | map:13786 "The operation remains with data-first and data-last forms."                                                                               |
| `Logger.make`            | `Logger.make`, options changed                     | shape     | 12 (0)            | `apps/api/src/cache/kv-cache.test.ts:153`<br>`apps/api/src/email/resend.test.ts:23`              | map:12212 (`Logger.Logger`) "Logger.Options now has fiber instead of fiberId"; map:12168 log levels are string literals, so `logLevel.label` is gone |
| `Logger.defaultLogger`   | `Logger.defaultLogger`                             | unchanged | 12 (0)            | `apps/api/src/cache/kv-cache.test.ts:152`<br>`apps/api/src/email/resend.test.ts:22`              | no map entry; `Logger.ts:596` in 4.1.7                                                                                                               |
| `Logger.replace`         | `Logger.layer([...loggers])`                       | behaviour | 12 (0)            | `apps/api/src/cache/kv-cache.test.ts:151`<br>`apps/api/src/email/resend.test.ts:21`              | map:12254 "V4 replaces the whole active set. When replacing the old default logger, include Logger.tracerLogger explicitly if it must survive."      |
| `Logger.minimumLogLevel` | `Layer.succeed(References.MinimumLogLevel, level)` | shape     | 7 (0)             | `apps/api/src/cache/kv-cache.test.ts:1001`<br>`apps/api/src/cache/kv-cache.test.ts:1033`         | map:12242 "Minimum log level is now a context reference."                                                                                            |
| `LogLevel.All`           | `"All"`                                            | shape     | 7 (0)             | `apps/api/src/cache/kv-cache.test.ts:1001`<br>`apps/api/src/cache/kv-cache.test.ts:1033`         | map:12168 "V4 levels are string literals rather than branded objects"                                                                                |
| `Array.chunksOf`         | `Array.chunksOf`                                   | unchanged | 2 (2)             | `apps/api/src/search/sanity-index-sync.ts:361`<br>`apps/api/src/search/sanity-index-sync.ts:386` | no map entry; exported by `Array.ts` in 4.1.7                                                                                                        |

### Schema

| v3 API                        | v4 API                                                    | Change    | Uses (production) | Example sites                                                                                                 | Source and its wording                                                                                                                                                    |
| ----------------------------- | --------------------------------------------------------- | --------- | ----------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Schema.Schema`               | `Schema.Schema`                                           | unchanged | 21 (19)           | `apps/api/src/cache/kv-cache.ts:301`<br>`apps/api/src/psd/service.ts:193`                                     | map:14920 "The API remains public in v4, but its type/value declaration was consolidated"                                                                                 |
| `Schema.Struct`               | `Schema.Struct`                                           | unchanged | 61 (42)           | `apps/api/src/cache/kv-cache.ts:278`<br>`apps/api/src/cache/kv-cache.ts:279`                                  | map:14976, same wording                                                                                                                                                   |
| `Schema.Class`                | `Schema.Class`                                            | unchanged | 45 (45)           | `apps/api/src/psd/schemas-player-team.ts:67`<br>`apps/api/src/psd/schemas-player-team.ts:80`                  | map:14590, same wording; `Schema.ts:17577` in 4.1.7 documents the same `Schema.Class<Self>("Id")({ … })` call                                                             |
| `Schema.TaggedError`          | `Schema.TaggedError`                                      | unchanged | 5 (5)             | `packages/api-contract/src/schemas/http-errors.ts:4`<br>`packages/api-contract/src/schemas/http-errors.ts:10` | no map entry; `Schema.ts:17891` in 4.1.7 keeps `Schema.TaggedError<Self>()("Tag", fields, annotations?)`. The third argument is the trap: see `HttpApiSchema.annotations` |
| `Schema.String`               | `Schema.String`                                           | unchanged | 181 (162)         | `apps/api/src/cache/kv-cache.ts:280`<br>`apps/api/src/cache/kv-cache.ts:281`                                  | map:14974 "remains public in v4"                                                                                                                                          |
| `Schema.Number`               | `Schema.Number`                                           | unchanged | 72 (66)           | `apps/api/src/cache/kv-cache.ts:282`<br>`apps/api/src/psd/schemas-player-team.ts:68`                          | map:14840 "remains public in v4"                                                                                                                                          |
| `Schema.Boolean`              | `Schema.Boolean`                                          | unchanged | 30 (27)           | `apps/api/src/cache/kv-cache.ts:330`<br>`apps/api/src/forms/turnstile.ts:12`                                  | map:14562 "remains public in v4"                                                                                                                                          |
| `Schema.Finite`               | `Schema.Finite`                                           | unchanged | 42 (41)           | `apps/api/src/cache/kv-cache.ts:327`<br>`packages/api-contract/src/schemas/darts.ts:43`                       | map:14666 "remains public in v4"                                                                                                                                          |
| `Schema.Int`                  | `Schema.Int`                                              | unchanged | 2 (2)             | `apps/web/src/types/search.ts:29`<br>`packages/api-contract/src/schemas/search.ts:12`                         | map:14716 "remains public in v4"                                                                                                                                          |
| `Schema.Unknown`              | `Schema.Unknown`                                          | unchanged | 6 (5)             | `apps/api/src/psd/schemas.ts:54`<br>`apps/api/src/psd/schemas.ts:96`                                          | map:15092 "remains public in v4"                                                                                                                                          |
| `Schema.Never`                | `Schema.Never`                                            | unchanged | 1 (1)             | `apps/web/src/components/darts/DartsSignup/DartsSignup.tsx:44`                                                | map:14792 "remains public in v4"                                                                                                                                          |
| `Schema.NonEmptyString`       | `Schema.NonEmptyString`                                   | unchanged | 5 (5)             | `apps/api/src/config.ts:39`<br>`apps/api/src/sanity/mutation.ts:62`                                           | map:14802 "remains public in v4"                                                                                                                                          |
| `Schema.Trim`                 | `Schema.Trim`                                             | unchanged | 13 (13)           | `apps/web/src/lib/env/server.ts:14`<br>`packages/api-contract/src/schemas/darts.ts:15`                        | map:15032 "remains public in v4"                                                                                                                                          |
| `Schema.Array`                | `Schema.Array`                                            | unchanged | 45 (32)           | `apps/api/src/handlers/related.ts:20`<br>`apps/api/src/psd/schemas-player-team.ts:76`                         | no map entry; `Schema.ts:4729` in 4.1.7 exports `ArraySchema as Array`                                                                                                    |
| `Schema.NullOr`               | `Schema.NullOr`                                           | unchanged | 75 (74)           | `apps/api/src/psd/schemas-player-team.ts:72`<br>`apps/api/src/psd/schemas-player-team.ts:84`                  | map:14836 "remains public in v4"                                                                                                                                          |
| `Schema.optional`             | `Schema.optional`                                         | unchanged | 120 (113)         | `apps/api/src/cache/kv-cache.ts:330`<br>`apps/api/src/psd/schemas.ts:12`                                      | map:15320 "remains public in v4"                                                                                                                                          |
| `Schema.mutable`              | `Schema.mutable`                                          | unchanged | 4 (4)             | `apps/api/src/psd/service.ts:103`<br>`apps/api/src/psd/transforms.ts:53`                                      | map:15294 "remains public in v4"                                                                                                                                          |
| `Schema.make`                 | `Schema.make`                                             | unchanged | 4 (1)             | `apps/web/src/lib/effect/guard-declared-error-body.ts:60`<br>`packages/api-contract/src/wire.test.ts:66`      | map:15280 "remains public in v4, but its type/value declaration was consolidated". Unconfirmed that `S.make<unknown, unknown>(ast)` still type-checks                     |
| `Schema.is`                   | `Schema.is`                                               | unchanged | 2 (1)             | `apps/api/src/search/related-handler.ts:69`<br>`packages/api-contract/src/wire.test.ts:66`                    | no map entry; exported by `Schema.ts` in 4.1.7                                                                                                                            |
| `Schema.isSchema`             | `Schema.isSchema`                                         | unchanged | 1 (0)             | `packages/api-contract/src/wire.test.ts:132`                                                                  | map:15250 "remains public in v4"                                                                                                                                          |
| `Schema.encodeSync`           | `Schema.encodeSync`                                       | unchanged | 7 (1)             | `apps/web/src/app/api/search/route.ts:22`<br>`apps/api/src/handlers/matches-stampede.workerd.test.ts:40`      | no map entry; exported by `Schema.ts` in 4.1.7                                                                                                                            |
| `Schema.decodeUnknownSync`    | `Schema.decodeUnknownSync`                                | unchanged | 83 (9)            | `apps/api/src/psd/transforms.ts:754`<br>`apps/api/src/webhooks/index-handler.ts:132`                          | no map entry; exported by `Schema.ts` in 4.1.7. What it throws changes type with `ParseResult.ParseError`                                                                 |
| `Schema.decodeUnknownOption`  | `Schema.decodeUnknownOption`                              | unchanged | 17 (17)           | `apps/api/src/cache/kv-cache.ts:286`<br>`apps/api/src/cache/kv-cache.ts:584`                                  | no map entry; exported by `Schema.ts` in 4.1.7                                                                                                                            |
| `Schema.decodeUnknown`        | `Schema.decodeUnknownEffect`                              | rename    | 24 (13)           | `apps/api/src/cache/kv-cache.ts:346`<br>`apps/api/src/cache/kv-cache.ts:348`                                  | schema:36; map:15162 "Rename the effectful unknown-input decoder."                                                                                                        |
| `Schema.decodeUnknownEither`  | `Schema.decodeUnknownExit` (returns `Exit`)               | shape     | 11 (8)            | `apps/api/src/sanity/mutation.ts:544`<br>`apps/api/src/webhooks/darts-paid-handler.ts:113`                    | schema:38; map:15164 "Rename the unknown-input decoder returning an `Exit`."                                                                                              |
| `Schema.parseJson`            | `Schema.fromJsonString(schema)`                           | rename    | 24 (12)           | `apps/api/src/cache/kv-cache.ts:277`<br>`apps/api/src/email/resend.ts:34`                                     | schema:25; map:15330                                                                                                                                                      |
| `Schema.Literal`              | `Schema.Literal(one)` or `Schema.Literals([...])`         | shape     | 16 (16)           | `apps/web/src/components/darts/DartsSignup/DartsSignup.tsx:43`<br>`apps/web/src/types/search.ts:12`           | schema:46 "`Literal("a", "b")` → `Literals(["a", "b"])`"; map:14754                                                                                                       |
| `Schema.Union`                | `Schema.Union([A, B])`                                    | shape     | 8 (8)             | `apps/api/src/cache/kv-cache.ts:282`<br>`apps/api/src/psd/schemas-player-team.ts:89`                          | schema:48; map:15088 "Pass union members as one array."                                                                                                                   |
| `Schema.Record`               | `Schema.Record(key, value)`                               | shape     | 8 (5)             | `apps/api/src/psd/service.ts:70`<br>`apps/api/src/psd/service.ts:104`                                         | schema:52; map:14908 "Pass key and value as separate arguments."                                                                                                          |
| `Schema.NumberFromString`     | `Schema.NumberFromString`, looser parse                   | behaviour | 7 (7)             | `packages/api-contract/src/api/matches.ts:14`<br>`packages/api-contract/src/api/matches.ts:49`                | map:14842 "unlike v3, `"abc"` decodes to `NaN`, while `""` and whitespace-only strings decode to `0`."                                                                    |
| `Schema.Date`                 | `Schema.DateFromString`                                   | behaviour | 1 (1)             | `packages/api-contract/src/schemas/common.ts:9`                                                               | schema:100 "In v4, `Schema.Date` is the renamed `Schema.DateFromSelf` … Existing code can still type-check after upgrading while no longer accepting the same input."     |
| `Schema.DateFromSelf`         | `Schema.Date`                                             | rename    | 1 (0)             | `packages/api-contract/src/wire.test.ts:193`                                                                  | schema:94; map:14602 "The self schema dropped the `FromSelf` suffix."                                                                                                     |
| `Schema.ValidDateFromSelf`    | `Schema.Date`                                             | rename    | 1 (1)             | `packages/api-contract/src/schemas/common.ts:9`                                                               | map:15100 "Use the v4 Date self schema, which rejects invalid Date values."                                                                                               |
| `Schema.NonNegative`          | `Schema.Number.check(Schema.isGreaterThanOrEqualTo(0))`   | shape     | 1 (0)             | `packages/api-contract/src/wire.test.ts:208`                                                                  | map:14810 "Rebuild the removed convenience schema"; schema:126                                                                                                            |
| `Schema.int`                  | `Schema.isInt` inside `.check(…)`                         | rename    | 8 (8)             | `packages/api-contract/src/api/matches.ts:14`<br>`packages/api-contract/src/api/matches.ts:49`                | schema:124; map:15246                                                                                                                                                     |
| `Schema.between`              | `Schema.isBetween` inside `.check(…)`                     | rename    | 3 (3)             | `apps/api/src/handlers/related.ts:16`<br>`packages/api-contract/src/api/related.ts:13`                        | schema:124; map:15134                                                                                                                                                     |
| `Schema.greaterThanOrEqualTo` | `Schema.isGreaterThanOrEqualTo` inside `.check(…)`        | rename    | 1 (1)             | `packages/api-contract/src/schemas/darts.ts:43`                                                               | schema:124; map:15226                                                                                                                                                     |
| `Schema.minLength`            | `Schema.isMinLength` inside `.check(…)`                   | rename    | 9 (9)             | `packages/api-contract/src/schemas/darts.ts:15`<br>`packages/api-contract/src/schemas/darts.ts:16`            | schema:124; map:15290                                                                                                                                                     |
| `Schema.maxLength`            | `Schema.isMaxLength` inside `.check(…)`                   | rename    | 12 (12)           | `apps/web/src/app/(landing)/nieuws/actions.ts:19`<br>`packages/api-contract/src/schemas/darts.ts:15`          | schema:124; map:15286                                                                                                                                                     |
| `Schema.minItems`             | `Schema.isMinLength` inside `.check(…)`                   | rename    | 1 (1)             | `packages/api-contract/src/schemas/search.ts:56`                                                              | map:15288 "Use the v4 collection-size check"                                                                                                                              |
| `Schema.maxItems`             | `Schema.isMaxLength` inside `.check(…)`                   | rename    | 1 (1)             | `packages/api-contract/src/schemas/search.ts:56`                                                              | map:15284 "Use the v4 collection-size check"                                                                                                                              |
| `Schema.pattern`              | `Schema.isPattern` inside `.check(…)`                     | rename    | 5 (5)             | `packages/api-contract/src/api/related.ts:12`<br>`packages/api-contract/src/schemas/forms.ts:75`              | schema:26; map:15338                                                                                                                                                      |
| `Schema.nonEmptyString`       | `Schema.isNonEmpty` inside `.check(…)`                    | rename    | 1 (1)             | `apps/web/src/lib/env/server.ts:14`                                                                           | schema:27; map:15302                                                                                                                                                      |
| `Schema.omit`                 | `schema.mapFields(Struct.omit([keys]))`                   | shape     | 1 (1)             | `apps/web/src/lib/forms/decode-form-body.ts:16`                                                               | schema:58; map:15318                                                                                                                                                      |
| `Schema.partial`              | `schema.mapFields(Struct.map(Schema.optional))`           | shape     | 1 (1)             | `apps/api/src/sanity/projection.ts:50`                                                                        | schema:59; map:15334                                                                                                                                                      |
| `Schema.optionalWith`         | `Schema.withDecodingDefaultType` and friends, per option  | shape     | 1 (1)             | `packages/api-contract/src/schemas/related.ts:17`                                                             | schema:499 decision tree; map:15328                                                                                                                                       |
| `Schema.withDefaults`         | none                                                      | removed   | 1 (1)             | `packages/api-contract/src/schemas/search.ts:13`                                                              | schema:71; map:15414 "Removed; choose `withConstructorDefault` and decoding-default helpers explicitly for each side."                                                    |
| `Schema.Config`               | none in the guide; `Config.schema(codec, path)` in source | removed   | 1 (1)             | `apps/api/src/config.ts:39`                                                                                   | map:14592 "no direct public replacement remains"; `Config.ts:1274` in 4.1.7 exports `schema(codec, path?)`                                                                |

### ParseResult, SchemaAST, Arbitrary, FastCheck

| v3 API                       | v4 API                                                              | Change    | Uses (production) | Example sites                                                                                                          | Source and its wording                                                                                                                                                                                          |
| ---------------------------- | ------------------------------------------------------------------- | --------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ParseResult.ParseError`     | `Schema.SchemaError`                                                | shape     | 3 (3)             | `apps/api/src/parse-error-paths.ts:7`<br>`apps/web/src/app/api/revalidate/route.ts:171`                                | map:13288 "TODO: needs guidance"; schema:268 "schema parsing fails with `Schema.SchemaError`, which contains a nested `SchemaIssue` in its `issue` field"; `Schema.ts:1220` in 4.1.7: `_tag` is `"SchemaError"` |
| `ParseResult.ArrayFormatter` | `SchemaIssue.makeFormatterStandardSchemaV1()`                       | shape     | 3 (3)             | `apps/api/src/parse-error-paths.ts:8`<br>`apps/web/src/app/api/revalidate/route.ts:172`                                | schema:270; map:13264 "Format error.issue with the Standard Schema formatter."                                                                                                                                  |
| `SchemaAST.AST`              | `SchemaAST.AST`                                                     | shape     | 8 (2)             | `apps/web/src/lib/effect/guard-declared-error-body.ts:34`<br>`apps/web/src/lib/effect/guard-declared-error-body.ts:40` | map:15418 "The name remains, but its constructor and fields changed in the v4 Base/check/context/encoding model."                                                                                               |
| `SchemaAST.Union`            | `SchemaAST.Union`                                                   | shape     | 1 (0)             | `packages/api-contract/src/wire.test.ts:98`                                                                            | map:15572 "Read options?.mode ?? 'anyOf' instead of a direct mode field."                                                                                                                                       |
| `SchemaAST.isUnion`          | `SchemaAST.isUnion`                                                 | unchanged | 1 (0)             | `packages/api-contract/src/wire.test.ts:96`                                                                            | no map entry; exported by `SchemaAST.ts` in 4.1.7                                                                                                                                                               |
| `SchemaAST.isRefinement`     | `SchemaAST.Check` on `Base.checks`                                  | shape     | 1 (0)             | `packages/api-contract/src/wire.test.ts:51`                                                                            | map:15664 "Refinement AST nodes became checks attached to Base.checks."                                                                                                                                         |
| `SchemaAST.isNumberKeyword`  | `SchemaAST.isNumber`                                                | rename    | 1 (0)             | `packages/api-contract/src/wire.test.ts:64`                                                                            | map:15660                                                                                                                                                                                                       |
| `Arbitrary.make`             | `Arbitrary.schema` (native, not fast-check)                         | shape     | 1 (0)             | `packages/api-contract/src/wire.test.ts:40`                                                                            | map:9089 "Derive a native Arbitrary from a Schema. Effect no longer bridges to fast-check."                                                                                                                     |
| `FastCheck.assert`           | `fast-check` as a direct dev dependency, or `Arbitrary.checkEffect` | removed   | 1 (0)             | `packages/api-contract/src/wire.test.ts:39`                                                                            | map:34 "effect/FastCheck -> fast-check"; map:11051 "TODO: needs guidance"; schema:1249                                                                                                                          |
| `FastCheck.property`         | `fast-check` as a direct dev dependency, or `Arbitrary.checkEffect` | removed   | 1 (0)             | `packages/api-contract/src/wire.test.ts:40`                                                                            | map:34; map:11273 "TODO: needs guidance"; schema:1555                                                                                                                                                           |

### HttpApi, HttpClient and the rest of `@effect/platform`

`@effect/platform` is gone as a package for these modules: they are now `effect/http-api/*`,
`effect/http/*`, `effect/Path` and `effect/FileSystem` (map:18-148). The guide marks them
`@stability unstable`: "may receive new features in patch releases and breaking changes in minor
releases" (<https://github.com/Effect-TS/effect/blob/main/MIGRATION.md>, "Unstable Module System").

| v3 API                                | v4 API                                                                      | Change    | Uses (production) | Example sites                                                                                                                 | Source and its wording                                                                                                       |
| ------------------------------------- | --------------------------------------------------------------------------- | --------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `HttpApi.make`                        | `HttpApi.make` from `effect/http-api`                                       | shape     | 1 (1)             | `packages/api-contract/src/api/index.ts:26`                                                                                   | map:6905 "API-wide error and service parameters were removed; declare errors on endpoints and attach middleware."            |
| `HttpApi.reflect`                     | `HttpApi.reflect` from `effect/http-api`                                    | unchanged | 2 (1)             | `apps/web/src/lib/effect/guard-declared-error-body.ts:35`<br>`packages/api-contract/src/wire.test.ts:105`                     | no map entry; `http-api/HttpApi.ts:257` in 4.1.7. Callback argument shapes unconfirmed                                       |
| `HttpApiGroup.make`                   | `HttpApiGroup.make` from `effect/http-api`                                  | shape     | 6 (6)             | `packages/api-contract/src/api/forms.ts:10`<br>`packages/api-contract/src/api/matches.ts:11`                                  | map:7073 "group error and context generics are gone and add is variadic."                                                    |
| `HttpApiEndpoint.get`                 | `HttpApiEndpoint.get(id, path, { params, query, payload, success, error })` | shape     | 10 (10)           | `packages/api-contract/src/api/forms.ts:26`<br>`packages/api-contract/src/api/matches.ts:13`                                  | map:7011 "tagged templates and fluent schema setters were removed."                                                          |
| `HttpApiEndpoint.post`                | `HttpApiEndpoint.post(id, path, options)`                                   | shape     | 4 (4)             | `packages/api-contract/src/api/forms.ts:12`<br>`packages/api-contract/src/api/forms.ts:19`                                    | map:7021 "Same HTTP method constructor with the new identifier, path, and options signature."                                |
| `HttpApiBuilder.api`                  | `HttpApiBuilder.layer(api)`                                                 | shape     | 1 (1)             | `apps/api/src/index.ts:83`                                                                                                    | map:6925 "Use layer(api) and provide the group layers; it registers the completed API with HttpRouter."                      |
| `HttpApiBuilder.group`                | `HttpApiBuilder.group` from `effect/http-api`                               | shape     | 6 (6)             | `apps/api/src/handlers/forms.ts:180`<br>`apps/api/src/handlers/matches.ts:439`                                                | map:6929 "names are now identifiers and API/group global error channels are gone."                                           |
| `HttpApiBuilder.toWebHandler`         | `HttpRouter.toWebHandler`                                                   | shape     | 1 (1)             | `apps/api/src/index.ts:174`                                                                                                   | map:6941 "Pass the assembled API route layer to HttpRouter.toWebHandler; the handler and dispose lifecycle is retained."     |
| `HttpApiClient.make`                  | `HttpApiClient.make` from `effect/http-api`                                 | shape     | 1 (1)             | `apps/web/src/lib/effect/services/BffService.ts:96`                                                                           | map:6949; map:6945 "Requests use params/query and responseMode instead of path/urlParams and withResponse."                  |
| `HttpApiSchema.annotations`           | `HttpApiSchema.status(code)` or `.annotate({ httpApiStatus })`              | behaviour | 5 (5)             | `packages/api-contract/src/schemas/http-errors.ts:7`<br>`packages/api-contract/src/schemas/http-errors.ts:13`                 | map:7165 "set httpApiStatus directly or prefer HttpApiSchema.status for status only."; schema:88                             |
| `HttpApiSchema.getStatusError`        | `HttpApiSchema.getStatusError(ast)`                                         | shape     | 5 (0)             | `packages/api-contract/src/schemas/http-errors.test.ts:19`<br>`packages/api-contract/src/schemas/http-errors.test.ts:23`      | map:7185 "The helper remains but accepts an AST and defaults to 500."                                                        |
| `HttpApiSchema.getEncoding`           | `HttpApiSchema.getPayloadEncoding` / `getResponseEncoding`                  | shape     | 1 (1)             | `apps/web/src/lib/effect/guard-declared-error-body.ts:54`                                                                     | map:7175 "Encoding lookup split by direction"                                                                                |
| `HttpApiError.HttpApiDecodeError`     | `HttpApiError.HttpApiSchemaError`                                           | behaviour | 3 (1)             | `apps/web/src/lib/effect/services/BffService.ts:29`<br>`apps/web/src/app/(main)/ploegen/[slug]/wedstrijden/page.test.tsx:165` | map:7029 "Validation now stores kind and a SchemaError cause and is a defect unless transformed by schema-error middleware." |
| `HttpClient.HttpClient`               | `HttpClient.HttpClient` from `effect/http`                                  | rename    | 2 (2)             | `apps/web/src/lib/effect/guard-declared-error-body.ts:132`<br>`apps/web/src/lib/effect/guard-declared-error-body.ts:133`      | map:120 "@effect/platform/HttpClient -> effect/http/HttpClient"                                                              |
| `HttpClient.mapRequest`               | `HttpClient.mapRequest` from `effect/http`                                  | rename    | 1 (1)             | `apps/web/src/lib/effect/services/BffService.ts:104`                                                                          | map:7279 "TODO: needs guidance"; `http/HttpClient.ts:953` in 4.1.7 still exports it                                          |
| `HttpClient.transformResponse`        | `HttpClient.transformResponse` from `effect/http`                           | rename    | 1 (1)             | `apps/web/src/lib/effect/guard-declared-error-body.ts:135`                                                                    | no map entry; exported by `http/HttpClient.ts` in 4.1.7                                                                      |
| `HttpClientRequest.setHeaders`        | `HttpClientRequest.setHeaders` from `effect/http`                           | rename    | 1 (1)             | `apps/web/src/lib/effect/services/BffService.ts:104`                                                                          | no map entry; exported by `http/HttpClientRequest.ts` in 4.1.7                                                               |
| `HttpClientResponse.fromWeb`          | `HttpClientResponse.fromWeb` from `effect/http`                             | rename    | 1 (1)             | `apps/web/src/lib/effect/guard-declared-error-body.ts:147`                                                                    | no map entry; `http/HttpClientResponse.ts:115` in 4.1.7                                                                      |
| `HttpClientError.HttpClientError`     | `HttpClientError.HttpClientError`, one class with `reason`                  | shape     | 1 (1)             | `apps/web/src/lib/effect/services/BffService.ts:27`                                                                           | map:7297 "Changed from a union to a tagged wrapper class containing a concrete failure in reason."                           |
| `HttpClientError.ResponseError`       | type only: `StatusCodeError \| DecodeError \| EmptyBodyError`               | shape     | 1 (1)             | `apps/web/src/lib/effect/guard-declared-error-body.ts:154`                                                                    | no map entry; `http/HttpClientError.ts:444` in 4.1.7 is `export type ResponseError = …`                                      |
| `FetchHttpClient.layer`               | `FetchHttpClient.layer` from `effect/http`                                  | rename    | 1 (1)             | `apps/web/src/lib/effect/services/BffService.ts:144`                                                                          | map:6817 "Retained as the HttpClient layer backed by the configured Fetch reference."                                        |
| `HttpServerRequest.HttpServerRequest` | `HttpServerRequest.HttpServerRequest` from `effect/http`                    | rename    | 2 (2)             | `apps/api/src/handlers/search.ts:151`<br>`apps/api/src/handlers/search.ts:156`                                                | map:7553 "method is now typed as string"                                                                                     |
| `HttpPlatform.layer`                  | `HttpPlatform.layer` from `effect/http`                                     | rename    | 1 (1)             | `apps/api/src/index.ts:73`                                                                                                    | map:7443 "Retained as the default file-response layer."                                                                      |
| `Etag.layer`                          | `Etag.layer` from `effect/http`                                             | rename    | 1 (1)             | `apps/api/src/index.ts:71`                                                                                                    | map:6811 "Retained"                                                                                                          |
| `Path.layer`                          | `Path.layer` from `effect`                                                  | rename    | 1 (1)             | `apps/api/src/index.ts:72`                                                                                                    | map:20 "@effect/platform/Path -> effect/Path"                                                                                |
| `FileSystem.layerNoop`                | `FileSystem.layerNoop` from `effect`                                        | rename    | 2 (2)             | `apps/api/src/index.ts:70`<br>`apps/api/src/index.ts:73`                                                                      | map:6875 "The helper remains after moving the module to effect/FileSystem."                                                  |

### Uses that are not a `Namespace.member` call

The count above cannot see these. Each was counted with its own `git grep -nP`.

| v3 use                                                  | v4 form                                                        | Change    | Uses (production)   | Example sites                                                                                                      | Source and its wording                                                                                                                                                                  |
| ------------------------------------------------------- | -------------------------------------------------------------- | --------- | ------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.setPath(…)` on an endpoint                            | `params` in the endpoint options                               | shape     | 5 (5)               | `packages/api-contract/src/api/matches.ts:14`<br>`packages/api-contract/src/api/matches.ts:49`                     | map:7011 "tagged templates and fluent schema setters were removed."; `http-api/HttpApiEndpoint.ts:1211-1216` in 4.1.7 lists `params`, `query`, `headers`, `payload`, `success`, `error` |
| `.setUrlParams(…)`                                      | `query` in the endpoint options                                | shape     | 1 (1)               | `packages/api-contract/src/api/related.ts:8`                                                                       | map:6995 "urlParams became query"                                                                                                                                                       |
| `.setPayload(…)`                                        | `payload` in the endpoint options                              | shape     | 4 (4)               | `packages/api-contract/src/api/forms.ts:13`<br>`packages/api-contract/src/api/forms.ts:20`                         | map:7011                                                                                                                                                                                |
| `.addSuccess(…)`                                        | `success` in the endpoint options                              | shape     | 14 (14)             | `packages/api-contract/src/api/forms.ts:14`<br>`packages/api-contract/src/api/matches.ts:15`                       | map:7011                                                                                                                                                                                |
| `.addError(…)`                                          | `error` in the endpoint options                                | shape     | 33 (33)             | `packages/api-contract/src/api/matches.ts:16`<br>`packages/api-contract/src/api/forms.ts:15`                       | map:6959 "Declare error schemas in the endpoint constructor options; the type helper and fluent addError method were removed."                                                          |
| `({ path })` / `({ urlParams })` in a handler           | `({ params })` / `({ query })`                                 | shape     | 6 (6)               | `apps/api/src/handlers/matches.ts:444`<br>`apps/api/src/handlers/related.ts:67`                                    | map:6979 "raw request fields are now params and query."                                                                                                                                 |
| `client.x.y({ path })` / `({ urlParams })`              | `({ params })` / `({ query })`                                 | shape     | 6 (6)               | `apps/web/src/lib/effect/services/BffService.ts:110`<br>`apps/web/src/lib/effect/services/BffService.ts:132`       | map:6945 "Requests use params/query and responseMode instead of path/urlParams and withResponse."                                                                                       |
| `either.left` / `either.right`                          | `result.failure` / `result.success`                            | shape     | 36 production lines | `apps/api/src/cache/kv-cache.ts:570`<br>`apps/api/src/sanity/config.ts:47`                                         | `Result.ts:102` and `Result.ts:166` in 4.1.7                                                                                                                                            |
| `yield* SomeService` (a tag)                            | the same                                                       | unchanged | 319 (125)           | `apps/api/src/cache/kv-cache.ts:401`                                                                               | yieldable:68 "`Config` and `Context.Service` remain Effect subtypes."                                                                                                                   |
| `yield*` of an `Option` or an `Either`                  | `Effect.fromOption(…)` / `Effect.fromResult(…)`                | shape     | 0 found             | none                                                                                                               | yieldable:18 "plain values, not Effects". See "Could not verify"                                                                                                                        |
| `runtime.runPromise(…)` (the `ManagedRuntime` instance) | the same, rejects with the squashed cause                      | behaviour | 1 (1)               | `apps/web/src/lib/effect/runtime.ts:162`                                                                           | `ManagedRuntime.ts:193` in 4.1.7; see behaviour change 2                                                                                                                                |
| The tag string `"ParseError"`                           | `"SchemaError"`                                                | shape     | 6 (3)               | `apps/web/src/lib/effect/classify-bff-failure.ts:39`<br>`apps/web/src/app/(main)/wedstrijd/[matchId]/page.tsx:315` | `Schema.ts:1220` in 4.1.7: `class SchemaError extends Data.TaggedError("SchemaError")`                                                                                                  |
| The tag string `"HttpApiDecodeError"`                   | `"HttpApiSchemaError"`, and no longer a typed error            | behaviour | 7 (3)               | `apps/web/src/lib/effect/classify-bff-failure.ts:40`<br>`apps/web/src/app/(main)/wedstrijd/[matchId]/page.tsx:317` | map:7029; see behaviour change 3                                                                                                                                                        |
| The tag strings `"RequestError"`, `"ResponseError"`     | one tag `"HttpClientError"`, the old kind is in `.reason._tag` | shape     | 11 (0)              | `apps/web/src/lib/effect/services/BffService.test.ts:287`                                                          | map:7297; `http/HttpClientError.ts:40` in 4.1.7                                                                                                                                         |
| The tag string `"TimeoutException"`                     | `"TimeoutError"`                                               | shape     | 2 (0)               | `apps/web/src/lib/effect/classify-bff-failure.test.ts:51`                                                          | cause:132                                                                                                                                                                               |

## Behaviour changes

Each one names every production site it can reach. Test sites are named only when they are the
only sites.

### 1. The status annotation on the HTTP error classes

`HttpApiSchema.annotations({ status })` → `HttpApiSchema.status(code)`.

- **Guide:** map:7165 "Schema annotations became annotate; set httpApiStatus directly or prefer
  HttpApiSchema.status for status only." schema:88: `annotate` "still type-checks when the object
  contains v3 annotations that v4 removed … v4 keeps those keys as metadata but never reads them."
  map:7185: `getStatusError` "defaults to 500".
- **Sites:** `packages/api-contract/src/schemas/http-errors.ts:7`, `:13`, `:19`, `:25`, `:35`: the
  third argument of the five `S.TaggedError` classes (503, 502, 404, 429, 400).
- **Why it bites:** the v4 key is `httpApiStatus`, not `status`
  (`http-api/HttpApiSchema.ts:33` in 4.1.7). A mechanical rename to `.annotate({ status: 503 })`
  compiles, the key is ignored, and all five errors answer 500. The web then reads a 404 as a
  server fault. `packages/api-contract/src/schemas/http-errors.test.ts` pins the statuses, so the
  test goes red; keep it.
- **This is the only `annotations` use in the repo.** No schema calls the `.annotations(…)` method
  and none uses the dropped keys `concurrency`, `batching` or `parseOptions`.

### 2. A rejected `runPromise` no longer carries a `FiberFailure`

`Runtime.isFiberFailure` and `Runtime.FiberFailureCauseId` are removed; `Effect.runPromise` and the
`ManagedRuntime` method reject with the squashed cause itself.

- **Guide:** map:13936 "FiberFailure no longer exists; use an Exit-returning runner and inspect Exit
  or Cause." **Source:** `internal/effect.ts:5852-5857` in 4.1.7: on a failed exit,
  `throw causeSquash(exit.cause)`, and `causeSquash` (`internal/effect.ts:306-315`) returns the first
  typed error, else the first defect.
- **Sites:** `apps/web/src/lib/effect/classify-bff-failure.ts:66-70` (`squashFiberFailure`, the one
  place that unwraps), and its two callers: `apps/web/src/lib/effect/runtime.ts:163` and
  `isPermanentBffFailure` at `apps/web/src/lib/effect/classify-bff-failure.ts:84`. Tests that build
  or check a `FiberFailure`: `apps/web/src/lib/effect/runtime.test.ts` (7),
  `apps/web/src/app/(main)/ploegen/[slug]/wedstrijden/page.test.tsx` (4),
  `apps/web/src/app/__tests__/failed-read-boundaries.test.ts` (3),
  `apps/web/src/lib/effect/services/BffService.test.ts` (2).
- **Why it matters:** the removed names are a compile error, so this cannot ship unseen. The risk
  is the fix: `squashFiberFailure` returns `undefined` for "not a FiberFailure", and in v4 nothing
  is one. A stub that keeps returning `undefined` makes `isPermanentBffFailure` always false, so a
  permanent BFF failure throws instead of degrading. The comment in `runtime.ts` (lines 79-97)
  describes a problem v4 removes: the rejection is now the very value `notFound()` threw, with its
  `digest`. The `unstable_rethrow` step and the build-phase `SanityReadError` branch then read the
  rejection directly.
- **The 11 other production `Effect.runPromise` calls** (for example `apps/api/src/index.ts:167`,
  `apps/api/src/psd/background-live.ts:49`) only `await` or `.catch` and log, so they see a
  different error object in the log and nothing else.

### 3. A request that fails to decode is no longer a typed error

`HttpApiError.HttpApiDecodeError` → `HttpApiError.HttpApiSchemaError`.

- **Guide:** map:7029 "Validation now stores kind and a SchemaError cause and is a defect unless
  transformed by schema-error middleware." **Source:** `http-api/HttpApiError.ts:720-733` in 4.1.7:
  "Request decoding failures respond with an empty `400 Bad Request`". In v3 the worker answered
  400 with a JSON body (`issues`, `message`) that the client decoded back into the typed
  `HttpApiDecodeError`.
- **Sites:** `apps/web/src/lib/effect/services/BffService.ts:29` (member of `BffError`),
  `apps/web/src/lib/effect/classify-bff-failure.ts:40` (a permanent tag),
  `apps/web/src/app/(main)/wedstrijd/[matchId]/page.tsx:316` and `:353` (its own `catchTags`
  branch), `apps/web/src/lib/effect/degrade-if-permanent.ts:57` (catches the permanent tags).
- **Why it matters:** the web sorts a failed BFF read into permanent (degrade the section) or
  transient (throw, keep the cached page). Two of its three permanent tags change: `"ParseError"`
  becomes `"SchemaError"` (the client's own decode failure, still typed:
  `http-api/HttpApiClient.ts:815` in 4.1.7), and `"HttpApiDecodeError"` no longer arrives as a
  typed error at all. `PERMANENT_BFF_TAGS` is typed against `BffError["_tag"]`, so the stale names
  fail to compile. What the client makes of the worker's empty 400 is **unconfirmed** (see "Could
  not verify").
- **Also on the server:** `apps/api/src/index.ts:174` builds the handler; a bad path parameter such
  as `/matches/abc` answers an empty 400 where it answered a JSON 400.

### 4. `Schema.Date` silently becomes "already a Date"

`Schema.Date` → `Schema.DateFromString`.

- **Guide:** schema:100 "In v4, `Schema.Date` is the renamed `Schema.DateFromSelf`, so it expects a
  valid `Date` as its encoded value. Existing code can still type-check after upgrading while no
  longer accepting the same input."
- **Site:** `packages/api-contract/src/schemas/common.ts:9`:
  `S.Union(S.Date, S.ValidDateFromSelf)`, used by `packages/api-contract/src/schemas/match.ts:68`
  (the `date` of every match).
- **Why it bites:** both union members would mean "a `Date` object". A match sent over HTTP carries
  a string, so every match read from the BFF fails to decode, and the web degrades it as a
  permanent failure. `packages/api-contract/src/schemas/common.test.ts` covers this schema.

### 5. `Effect.partition` returns its two lists the other way round

- **Guide:** map:10393 "The tuple is now [passes, fails], the reverse of v3 [failures, successes]."
  **Source:** `Effect.ts:561` in 4.1.7.
- **Sites:** `apps/api/src/psd/service.ts:556`, `:831`, `:881`, `:1152`, `:1206`. Each reads
  `const [errors, games] = yield* Effect.partition(…)`.
- **Why it matters:** the two lists have different types here (error records and decoded games),
  so the compiler should flag each site. It stays on this list because a site that only reads
  `.length` or logs the list would compile.

### 6. `catchTag`, `catchTags` and `catchIf` now skip a cause that also holds a defect

- **Guide:** error-handling:99-109: "A failure cause can hold a typed error and a defect at the
  same time, for example when a finalizer dies after the effect has already failed. In v4, every
  operator that recovers from typed errors skips such causes. The handler does not run, and the
  failure is propagated with each typed error converted to a defect." And: "In v3 only some
  operators behaved this way (`catchAll`, `matchEffect`, `match`, `orElse`, `orElseSucceed`,
  `ignore`, `either`, `option` and `Effect.retry`). `catchTag`, `catchTags`, `catchIf`,
  `catchSome` … ran the handler and dropped the defect."
- **Sites that change (11):**
  - `apps/api/src/handlers/ranking.ts:84` (`catchIf`)
  - `apps/api/src/handlers/related.ts:49` (`catchTag("NoRelatedItems")`)
  - `apps/api/src/psd/service.ts:818` (`catchTag("ResourceNotFound")`)
  - `apps/web/src/app/(main)/ploegen/[slug]/(detail)/page.tsx:284`
  - `apps/web/src/app/(main)/share/page.tsx:199`
  - `apps/web/src/app/(main)/tegenstander/[clubId]/page.tsx:269` and `:275` (`catchTags`)
  - `apps/web/src/app/(main)/wedstrijd/[matchId]/page.tsx:222` (`HttpNotFound` → `notFound()`) and
    `:313` (`catchTags`)
  - `apps/web/src/app/sitemap.ts:185`
  - `apps/web/src/lib/effect/degrade-if-permanent.ts:57` (`catchTags`)
- **Sites that do not change:** the 37 production `Effect.catchAll` calls (including the five
  `Effect.catchAll(() => Effect.succeed(…))` fallbacks at
  `apps/web/src/app/(main)/galerij/[slug]/page.tsx:205`,
  `apps/web/src/app/(main)/kalender/page.tsx:122`,
  `apps/web/src/app/(main)/nieuws/[slug]/page.tsx:375` and `:391`,
  `apps/web/src/app/(main)/scheurkalender/page.tsx:102`), the 13 `Effect.orElseSucceed`, the 8
  `Effect.either`, the 3 `Effect.option` and the 1 `Effect.ignore`. They already skip such a cause
  in 3.22.5, by the guide's own words. Only their name changes.
- **When a cause can hold both here:** a finalizer that dies after a failure. The repo has three
  finalizers: `apps/api/src/cache/kv-cache.ts:600` and `apps/api/src/psd/gate.ts:69`
  (`Effect.ensuring(gate.endFlight(…))`), and `apps/api/src/sanity/mutation.ts:418`
  (`Effect.acquireUseRelease`). `apps/api/src/psd/service.ts:818` wraps `getCurrentSeason()`. If that read passes one of these
  finalizers, "the read failed with `ResourceNotFound` and the finalizer died" turns from a handled
  not-found into a defect; the call path was not traced. For the web sites the BFF client has no
  finalizer of ours, so the case needs a defect inside `@effect/platform` itself.

### 7. `Effect.mapError` keeps the whole cause

- **Guide:** map:10353 "Maps every typed error in the cause, preserving defects, interruptions and
  reason order." error-handling:159: "Previously these operators mapped only the first typed error
  and discarded the remaining reasons."
- **Sites (33 production):** `apps/api/src/psd/service.ts` (7),
  `apps/api/src/webhooks/index-handler.ts` (7), `apps/api/src/handlers/darts.ts` (4),
  `apps/api/src/search/index-manifest.ts` (4), `apps/api/src/search/sanity-index-sync.ts` (2),
  `apps/api/src/sync/psd-team-client.ts` (2), `apps/api/src/webhooks/darts-paid-handler.ts` (2),
  and one each in `apps/api/src/handlers/error-mapping.ts`, `apps/api/src/handlers/forms.ts`,
  `apps/api/src/handlers/related.ts`, `apps/api/src/handlers/search.ts`,
  `apps/api/src/sanity/projection.ts`. None in `apps/web`.
- **Why it is small:** nothing changes for a cause with one typed error. A cause with a typed error
  **and** a defect now keeps the defect, where v3 dropped it. That is the safer result.

### 8. `Effect.retry` now retries an error that came with an interrupt

- **Guide:** error-handling:140 "`Fail(e) + Interrupt` now enters the typed error path instead of
  propagating unchanged. `retry` retries it".
- **Sites:** `apps/api/src/search/index-manifest.ts:164`,
  `apps/api/src/search/sanity-index-sync.ts:364` and `:389`. All three retry a KV or Vectorize
  write up to 3 times. An interrupted write may now be tried again; the writes are upserts.
- **Same sites, a rename:** `Schedule.intersect(Schedule.recurs(3))` at
  `apps/api/src/search/index-manifest.ts:15` and `apps/api/src/search/sanity-index-sync.ts:128`
  becomes `Schedule.max` (map:14366), whose output is "the selected Duration rather than a tuple".
  Neither site reads the schedule's output.

### 9. Layers are shared across nested `Effect.provide` calls

- **Guide:** layer-memoization:3-13: in v3 "two `Effect.provide` calls with overlapping layers
  would silently build those layers twice"; in v4 "a layer already built by an enclosing
  `Effect.provide` or runtime is reused by nested `Effect.provide` calls … Sibling
  `Effect.provide` calls therefore build their own copies, just as in v3."
- **The per-request build in `apps/api/src/index.ts` is not affected.** `buildAppLayer(env, ctx)`
  (lines 82-106) composes one layer with `Layer.provide`, and `HttpApiBuilder.toWebHandler` builds
  it once per request (line 174). One build was already one memo scope in v3. The scheduled jobs
  (lines 239, 266, 326, 356, 367) each provide one composed layer to one `Effect.runPromise`.
- **`apps/api/src/psd/background-live.ts:49` is not affected either:** it starts a new
  `Effect.runPromise`, a new root with no enclosing provide, so its stack is built again, as today.
  This follows from the guide's wording and from `Layer.ts:826` in 4.1.7 (the memo map is read from
  the running fiber's context); it was not run.
- **Sites where the number of builds changes (nested provides that share a layer):**
  - `apps/api/src/webhooks/darts-paid-handler.ts:190-191`: `envLayer` is inside `serviceLayer`
    (line 186) and is provided again one line lower. v3 builds it twice, v4 once.
  - `apps/api/src/webhooks/index-handler.ts:426-432`: three nested provides (`serviceLayer`,
    `KvCacheLive`, `envLayer`). No layer object appears in two of them, so nothing changes.
  - The shared layer in the first is `WorkerEnvLive(env)` (`apps/api/src/env.ts:25-27`): a
    `Layer.succeed` plus a config provider, with no state and no side effect. Nothing to see.
- **Where it could show:** a test that provides the same stateful layer object twice in a nested
  chain and expects two instances. 480 of the 493 `Effect.provide` calls are in tests; they were
  not read one by one (see "Could not verify"). `Effect.provide(layer, { local: true })` restores
  the old behaviour for one call (layer-memoization:94).

### 10. `Logger.replace` replaces every logger

- **Guide:** map:12254 "`Logger.replace` -> `Logger.layer([...desiredLoggers])`: V4 replaces the
  whole active set. When replacing the old default logger, include Logger.tracerLogger explicitly
  if it must survive."
- **Sites (tests only, 12 calls):** the log-capture helper in `apps/api/src/cache/kv-cache.test.ts:151`,
  `apps/api/src/email/resend.test.ts:21` and seven more test files under `apps/api/src` (9 files). They also
  use `Logger.make(({ logLevel, message }) => …)` with `logLevel.label`, and
  `Logger.minimumLogLevel(LogLevel.All)`: in v4 a level is the string `"All"` (map:12168) and the
  minimum level is `Layer.succeed(References.MinimumLogLevel, "All")` (map:12242).
- **Why it is small:** production code never touches `Logger`. The helper should become one shared
  test helper during the move.

### 11. `Schema.NumberFromString` accepts more

- **Guide:** map:14842 "unlike v3, `"abc"` decodes to `NaN`, while `""` and whitespace-only strings
  decode to `0`."
- **Sites (7):** the path parameters `teamId`, `matchId`, `memberId`, `clubId` in
  `packages/api-contract/src/api/matches.ts:14`, `:49`, `:57`,
  `packages/api-contract/src/api/opponent.ts:17-18`, `packages/api-contract/src/api/ranking.ts:13`,
  and the `limit` query in `packages/api-contract/src/api/related.ts:13`.
- **Why it is small:** every site pipes into `S.int()`, which rejects `NaN`. What gets through is a
  blank value read as `0`: `?limit=` is then refused by `S.between(1, 5)`, and a blank path segment
  does not match the route. A whitespace id (`/matches/%20`) would reach the handler as team `0`.

### 12. `Option`, `Ref` and `ManagedRuntime` are no longer Effects

- **Guide:** yieldable:12-21 "`Option` and `Result` … are plain values, not Effects … cannot be
  yielded directly in `Effect.gen`." map:13768 for `Ref`, map:12308 for `ManagedRuntime`.
- **Sites:** none found. The four `yield* Option.isSome(…) ? a : b` lines in
  `apps/api/src/cache/kv-cache.ts` (585, 695, 710, 738) yield the chosen Effect, not the Option.
  Every `Ref` read uses `Ref.get` (5). `Config` values and service tags stay yieldable
  (yieldable:68), so the `yield* someConfig.pipe(dieOnConfigError)` reads and the 319
  `yield* SomeService` lines stand.

## APIs with no v4 equivalent found

The guide names no replacement for six APIs we use. None of them blocks the move.

| v3 API                                   | Uses (production)                                          | What the guide says                                                                                         | What the source offers                                                                                                                                                                                        |
| ---------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Runtime.isFiberFailure`                 | 15 (1)                                                     | map:13936 "none … use an Exit-returning runner and inspect Exit or Cause."                                  | Nothing to replace: the rejection is the squashed cause (behaviour change 2).                                                                                                                                 |
| `Runtime.FiberFailureCauseId`            | 3 (1)                                                      | map:13912 "none"                                                                                            | The same.                                                                                                                                                                                                     |
| `Schema.Config`                          | 1 (1), `apps/api/src/config.ts:39`                         | map:14592 "no direct public replacement remains."                                                           | `Config.schema(codec, path?)`, `Config.ts:1274` in 4.1.7. The map does not link the two, so treat as **unconfirmed** until tried.                                                                             |
| `Schema.withDefaults`                    | 1 (1), `packages/api-contract/src/schemas/search.ts:13`    | map:15414 "Removed; choose `withConstructorDefault` and decoding-default helpers explicitly for each side." | Two helpers in place of one.                                                                                                                                                                                  |
| `FastCheck.assert`, `FastCheck.property` | 1 each (0), `packages/api-contract/src/wire.test.ts:39-40` | map:11051 and map:11273 "TODO: needs guidance"; map:34 "effect/FastCheck -> fast-check"                     | Add `fast-check` as a dev dependency, or move the one property test to `Arbitrary.schema` + `Arbitrary.checkEffect` (schema:1553-1556). `Arbitrary.make` no longer returns a fast-check arbitrary (map:9089). |

Three more rows say "TODO: needs guidance" in the map but exist unchanged in the 4.1.7 source:
`HttpClient.mapRequest` (`http/HttpClient.ts:953`), `ParseResult.ParseError` (now
`Schema.SchemaError`, schema:268) and the `FastCheck` pair above.

## Found on the way

- `Schema.decodeUnknownEither` → the guide says `decodeUnknownExit` (schema:38). The 4.1.7 source
  also has **`Schema.decodeUnknownResult`** (`Schema.ts:1737`), which keeps the two-sided value our
  8 production sites read with `.left` / `.right`. It is the smaller change. Sites:
  `apps/api/src/sanity/mutation.ts:544`, `apps/api/src/webhooks/darts-paid-handler.ts:113`,
  `apps/web/src/app/api/revalidate/route.ts:177`,
  `apps/web/src/lib/effect/guard-declared-error-body.ts:86`, `apps/web/src/lib/env/server.ts:37`
  and `:72`, `apps/web/src/lib/forms/decode-form-body.ts:18` and `:27`.
- `ParseResult.ArrayFormatter.formatErrorSync(error)` (`apps/api/src/parse-error-paths.ts:8`,
  `apps/web/src/app/api/revalidate/route.ts:172`, `apps/web/src/lib/env/server.ts:88`) becomes
  `SchemaIssue.makeFormatterStandardSchemaV1()(error.issue).issues`. Each issue keeps `path` and
  `message` and loses `_tag` (schema:289-320). `parseErrorPaths` reads only `path`.
- `apps/web/src/lib/effect/guard-declared-error-body.ts` is the file with the most shape changes
  in one place: `HttpApi.reflect`, `HttpApiSchema.getStatusError` (now takes an AST),
  `HttpApiSchema.getEncoding` (split in two), `S.make(ast)`, five `SchemaAST` reads, and
  `new HttpClientError.ResponseError(…)` at line 154, which is a type and no longer a class in v4.
- `apps/web/src/app/__tests__/cross-page-consistency.test.ts:1261` matches the text
  `extends Context.Tag(` in every repository file. It must change in the same step as the
  13 repositories.
- The guide's naming note (services:196): "v4 adopts the convention of naming layers with `layer`
  … instead of v3's `Default` or `Live`." All 26 layers here are `*Live`. That is a convention, not
  a break.

## Could not verify

- **Nothing was compiled or run against Effect 4.** Every "shape" row rests on the guide and on
  reading `effect@4.1.7`. A spike branch with v4 installed and one `tsgo` run would confirm the
  counts and find any `Option` or `Either` passed where an Effect is expected, which `git grep`
  cannot see.
- **What the v4 client makes of the worker's empty 400** (behaviour change 3): a typed error, an
  `HttpClientError`, or a defect. This decides whether a bad request reads as permanent or
  transient on the web.
- **`Schema.Config` → `Config.schema`**: found in source, not named by the guide.
- **`HttpApi.reflect`** callback arguments and **`S.make<unknown, unknown>(ast)`**: both names
  exist in 4.1.7; their signatures were not compared.
- **`Schema.Class` and `Schema.TaggedError`**: the guide says only "its type/value declaration was
  consolidated". The documented call is the same as ours; the 45 + 5 classes were not compiled.
- **`ConfigProvider.fromUnknown`**: a rename by the guide. Whether it reads our flat
  `{ PSD_API_KEY: "…" }` object the same way as `fromJson` (`apps/api/src/config.ts:31`) was not
  checked.
- **The 480 `Effect.provide` calls in tests** were counted, not read, for a nested provide of one
  stateful layer (behaviour change 9).
- **Stability:** the whole HttpApi and HttpClient stack is `@stability unstable` in v4, so a
  minor release may break it again. That is a fact about the target, not something to verify here.
