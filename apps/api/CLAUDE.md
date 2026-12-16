# apps/api — KCVV BFF (Cloudflare Worker)

Effect 4 BFF that proxies ProSoccerData (PSD) API calls with Cloudflare KV caching,
implementing `PsdApi` from `@kcvv/api-contract`.

## Structure

```text
src/
├── index.ts                  ← Worker entry: exports only `export default makeWorker(productionEdges)` and `PsdGate` (Cloudflare reads every named export of the main module as an entrypoint)
├── worker.ts                 ← `makeWorker(edges)` (HttpRouter.toWebHandler over HttpApiBuilder.layer, and the five crons) over its two edges, the fetch client and the Sanity client (#3987); imports no Durable Object
├── env.ts                    ← WorkerEnv (the bindings only) + WorkerEnvService (the one value in context, meant for adapters: no handler group reads it; `layer(env)` is the bindings and the config provider, as one layer)
├── config.ts                 ← every string var and secret, decoded with Effect Config (`Config.NonEmptyString`, `Redacted` for secrets) + workerConfigProvider(env) + dieOnConfigError (#3880)
├── auth/
│   └── bff-key.ts            ← refuseUnlessBffKey — shared-secret front door (#3485)
├── parse-error-paths.ts      ← parseErrorPaths — a decode failure's paths without its values, for logs and error messages
├── reconciliation.ts         ← reconcileOrphans — shared orphan-reconciliation guard (#2854), used by sync/psd-sanity-sync.ts and search/sanity-index-sync.ts
├── cache/
│   ├── daily-ceiling.ts      ← utcDay, parseCount, oncePerDay — daily counters shared by kv-cache and search/ai-answer (#3468); the ceilings are read in `config.ts`
│   └── kv-cache.ts           ← KvCacheService (`layer`, `layerMemory`) + TypedKvCacheService (SWR read path, TTLs, drift alerting; a `getOrFetch` takes a fetch with requirement `never`, so a refresh that asks for a service by tag does not compile, #4011) + `durable` ops (TTL-less write, list, dataset scoping) for non-SWR callers (#2873)
├── psd/
│   ├── errors.ts             ← BffError discriminated union (typed API errors)
│   ├── schemas.ts            ← Raw PSD API schemas (internal only)
│   ├── schemas-player-team.ts ← PSD player/team/staff schemas (used by sync)
│   ├── http-client.ts        ← the one PSD client: credentials, gate token, one 8 s limit (#3980)
│   ├── service.ts            ← PsdService (PSD reads + transform + business logic) — the example service that calls the network (#3980); copy this one
│   ├── date-string.ts        ← readDateString, parseDateString, gameDateString, isValidDateString: the one reading of a PSD date; `PsdGame` and the match detail refuse an unreadable date at decode, so no transform throws inside a list loop (#4085)
│   ├── transforms.ts         ← Pure transform functions (PSD → domain types)
│   ├── gate.ts               ← PsdGateService (Effect facade over the gate)
│   ├── gate-do.ts            ← PsdGate Durable Object (global pacer + single-flight + daily call count)
│   ├── gate-logic.ts         ← GateLogic — call pacer + flight leases (DO-free, testable); every method that needs the time takes `now` (#3988)
│   ├── incident.ts           ← IncidentTracker (PSD outage open/close state); `report(ok, at)` takes the time (#3988)
│   ├── job-alert.ts          ← Scheduled-job failure signal (KV-debounced, independent of IncidentTracker)
│   ├── slack-alert.ts        ← Incident + drift + job-alert Slack payloads (framework-free) and `postSlack`, an Effect that requires `HttpClient` (not a service)
│   └── background.ts         ← BackgroundRunnerService: the detached SWR refresh port. `layer(env, ctx)` is the Worker's runner (`ctx.waitUntil` plus the env layer for config, no service stack of its own); `fork` takes an `Effect<void, unknown>` (#4011)
├── email/
│   └── resend.ts             ← EmailTransportService — Resend over `HttpClient`, 6 s to answer plus 2 s for an error body, request scoped to the dispatch, `Schema.TaggedError` EmailDeliveryError (#3985); `layerTest(dispatch)` is a fake that sends nothing
├── sanity/
│   ├── config.ts             ← Sanity client config (project ID, dataset, token)
│   ├── client.ts             ← SanityClientService — the one Sanity client of the Worker (#3986)
│   ├── mutation.ts           ← SanityMutationService — write ops (upsert, archive, image upload / unset); the portrait download and the asset upload go through `HttpClient`
│   └── projection.ts         ← SanityProjectionService — read ops (GROQ queries → typed results)
├── search/
│   ├── embedding.ts          ← EmbeddingService — Workers AI `bge-m3` vectors, checked for size and shape (#3984)
│   ├── vectorize.ts          ← VectorizeService — the `SEARCH_INDEX` binding; `upsert` records the manifest marker (#2855); `layerTest` is the fake (Vectorize has no local emulation)
│   ├── ai-answer.ts          ← AiAnswerService — the `/search` answer and the `/hulp` team guess, under the daily cap (#3468)
│   ├── rate-limiter.ts       ← SearchRateLimiterService — the two `[[ratelimits]]` bindings of `/search`, failing open
│   ├── search-handler.ts     ← `handleSearch(services, request)` — embed, query, filter, answer; takes the services the group read
│   ├── related-handler.ts    ← `handleRelated(vectorize, request)` and `NoRelatedItems`
│   └── …                     ← the nightly index sync: `sanity-index-sync.ts`, `index-manifest.ts`, `index-queries.ts`, `prune-outcome.ts`
├── forms/
│   ├── turnstile.ts          ← verifyTurnstile (fail closed, #3464): an Effect that requires `HttpClient`, not a service (#3985)
│   ├── membership-emails.ts  ← membership mail builders + the `esc` / `shell` HTML helpers darts reuses
│   └── darts-emails.ts       ← EK Darts mails 1–4 (#3812); reads `dartsFacts` of `@kcvv/api-contract` (`packages/api-contract/src/darts.json`); mail 2 links the format video at `DARTS_VIDEO_ANCHOR` and says the whole day is double out (#4167) (#4145)
├── webhooks/
│   ├── index-handler.ts      ← `POST /webhooks/index` — Sanity → Vectorize sync; an Effect that never fails, services from `index.ts`
│   └── darts-paid-handler.ts ← `POST /webhooks/darts-paid` — mail 2 when a darts signup's `Betaald` turns on, once (#3812); same shape
├── handlers/
│   ├── forms.ts              ← FormsHandlers — the forms group in the target shape (#3985): membership intake, and it hands the darts handlers the services it read at build
│   ├── darts.ts              ← `POST /forms/darts` + `GET /forms/darts/spots` (#3812): live count, spot or wachtlijst, persist, mail; the handlers of `FormsHandlers`
│   ├── matches.ts            ← MatchesHandlers — the matches group in the target shape (#3982), with the TTL ladders of the match caches (pure functions of `now`) and the serve-time filters
│   ├── ranking.ts            ← RankingHandlers — the example group in the target shape (#3979); copy this one
│   ├── opponent.ts           ← OpponentHandlers — a group in the target shape (#3983); `opponentHistoryTtl(history, now)` is the TTL ladder
│   ├── related.ts            ← RelatedHandlers — a group in the target shape (#3984); the cache is `TypedKvCacheService.typed(...)` with `psdBacked: false`
│   └── search.ts             ← SearchHandlers — a group in the target shape (#3984): rate limits, response cache (#3468); reads `SearchRateLimiterService`, never the bindings
└── sync/
    ├── psd-team-client.ts    ← PsdTeamClientService (raw teams/members/staff rows for the sync)
    ├── psd-sanity-sync.ts    ← PSD → Sanity player/team/staff sync
    ├── staff-gaps-check.ts   ← weekly Slack nudge for staff/coordinator gaps (#3561)
    └── birthday-post.ts      ← daily #general birthday post, plus the week's list on Mondays (#3570)
```

## A handler group: copy the ranking group (#3979)

`src/handlers/ranking.ts`, `src/handlers/matches.ts` (#3982), `src/handlers/opponent.ts` (#3983), `src/handlers/search.ts` and `src/handlers/related.ts` (#3984) and `src/handlers/forms.ts` (#3985) are the groups in the target shape. Copy the ranking group, not a group that still asks by tag (`matches.ts` adds TTL ladders and serve-time filters; `opponent.ts` a TTL ladder over the cached history):

- The `HttpApiBuilder.group` build function reads every service once; the handler and its helpers use those values (#3956). So a refresh handed to the background runner holds its services.
- The cache is `(yield* TypedKvCacheService).typed(schema)`. Its layer requires `BackgroundRunnerService` (and `HttpClient`, for its Slack pings; `TypedKvCacheService.layer` provides the fetch client), so in `worker.ts` it sits above the runner; a wrong order leaves a requirement open and does not compile (`src/handlers/tests/ranking.test.ts`).
- The background runner is thin (#3957, #4011): `BackgroundRunnerService.layer(env, ctx)` calls `ctx.waitUntil` and gives the refresh the env layer (config), and builds no service. `fork` takes an `Effect<void, unknown>` and `getOrFetch` a fetch with requirement `never`, so a refresh that asks for a service by tag does not compile (`src/psd/tests/background.test.ts`). The refresh runs after the request runtime is disposed: `src/psd/tests/background.scenario.ts` (Node and workerd) proves a successful one calls PSD, reads its config, takes a gate token and writes KV, and a failing one reports its outcome, writes the negative marker and sends the Slack alert. A test of the cache itself, which varies the layers around each call, reads them from context with `typedCacheFromContext` (`src/test-helpers/typed-cache.ts`).
- A ported group is given its services with `Layer.provide(services)` in `worker.ts`; the groups not yet ported keep `HttpRouter.provideRequest`. Both lines stay until the last group is ported.
- Time comes from `Clock`. A TTL that depends on the time is `(value, now) => ttl`: `getOrFetch` gives the `now` it read from the clock (`softTtl` and `refreshInline`), so a ladder is a pure function with a required `now` (`matchDetailTtl` in `src/handlers/matches.ts`). The test runs the group through `HttpApiTest` over fake services (`PsdGateService.layerMemory()`, `BackgroundRunnerService.layerTest`) with a `TestClock`, on Node and in workerd (`src/handlers/tests/ranking.scenario.ts`, `src/handlers/tests/matches.scenario.ts`, `src/handlers/tests/opponent.scenario.ts`, `src/handlers/tests/search.scenario.ts`, `src/handlers/tests/related.scenario.ts`). The KV is not a fake in workerd: each scenario function takes a `KvWorld` (`src/test-helpers/kv-world.ts`), an in-memory namespace on Node (`nodeWorld`) and the real `PSD_CACHE` binding in workerd (`workerdWorld`, `src/test-helpers/workerd-world.workerd.ts`, emptied before each run), and builds `KvCacheService.layer` over it with `makeTestEnvLayer({ PSD_CACHE })`. Only `*.workerd.test.ts` files import `workerdWorld` (it imports `cloudflare:test`). The real KV adds real put, get and list, not expiry: a `TestClock` jump does not expire a real entry, and the SWR logic reads its own `fetchedAt`. KV refuses an `expirationTtl` under 60 s, but `KvCacheService.set` swallows every failed put (`src/cache/kv-cache.ts`), so a test sees that only as a cache miss. A fake's call count is counted when its Effect runs, not when it is built: the group builds a fetch Effect on every read, a hit included.

## One Sanity client (#3986)

`sanity/client.ts` is the only place that calls `createClient`: `SanityClientService.client` is an Effect that builds the client on its first read (a missing `SANITY_PROJECT_ID` fails that read with the `ConfigError` that names the var, never the layer build, #3880) and shares it after that. `SanityProjectionService`, `SanityMutationService`, the search-index sweep and both webhooks read it from there. `worker.ts` provides `SanityClientService.layer` once, and a layer is shared by reference inside one build, so the services get one client (`sanity/tests/client.test.ts` counts the `createClient` calls). A test gives a fake with `SanityClientService.layerTest({ fetch, getDocument, … })`: the real service code runs over it, on Node and in workerd (`sanity/tests/*.scenario.ts`).

The two webhooks are Effects that never fail (every error is its response) and take no layer argument: `worker.ts` runs them with the app's services (`buildServices`), so layers are provided at the entry point only. A webhook test provides its own fakes the same way.

## The sync jobs and the entry points (#3987)

- **The jobs are Effects over their services, not services.** `runSync`, `runStaffGapsCheck` and `runBirthdayPost` yield `PsdTeamClientService`, `SanityMutationService`, `SanityProjectionService` and `KvCacheService`, and the Slack POST (`postSlack`) through `HttpClient`. Time is the `Clock` (the checkpoint debounce in `runSync`, the wall-clock log of `withWallClock` in `worker.ts`); the birthday post takes the cron's `scheduledTime` as its `now`. Their errors (`SyncIncompleteError`, `BirthdaySlackError`, `StaffGapsSlackError`) are `Schema.TaggedError`.
- **One stack for every entry point.** `worker.ts` builds `buildServices(env, ctx, edges)` once per call and every `scheduled` cron, both webhooks and the HTTP app run on it. `edges` is the two things the Worker talks through: `http` (the fetch client in production) and `sanityClient`. A service gets its network from the stack (`layerWithoutDependencies`), so a test of an entry point gives fakes and no test replaces the global `fetch`. `TypedKvCacheService.layerWithoutDependencies` requires `HttpClient` for its drift and budget pings; its `layer` provides the fetch client, for a test that gives no client. `PsdGateService.layer` and `KvCacheService.layer` stay below it.
- **`postSlack` keeps the webhook URL out of traces and logs.** The URL is the secret and sits in the path: the POST turns `HttpClient.TracerPropagationEnabled` off and the client span off (`TracerDisabledWhen`), and a failure logs the error's tag and its reason's tag, never `message` or `request`. `psd/tests/slack-post.scenario.ts` pins both.
- **Tests.** A job or `postSlack` has a scenario (`sync/tests/*.scenario.ts`, `psd/tests/slack-post.scenario.ts`, `psd/tests/job-alert.scenario.ts`) over `fakeSlack` (`src/test-helpers/fake-slack.ts`) or `fakeHttpClient`, run on Node and in workerd. An entry point has one test per path in workerd, the runtime it ships to: the front door's `timingSafeEqual` exists only there, and `worker.ts` is the module under test, not `index.ts`, whose `PsdGate` import needs `cloudflare:workers`. `tests/wrangler-crons.test.ts` (Node) holds that `wrangler.toml` carries the cron strings.

## Local development

```bash
cp apps/api/.dev.vars.example apps/api/.dev.vars  # fill in PSD secrets
pnpm --filter @kcvv/api dev                        # wrangler dev on :8787
```

`.dev.vars` is gitignored. Never commit secrets.

## Environment variables

| Variable                     | Where set                                     | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PSD_API_BASE_URL`           | `wrangler.toml [vars]`                        | Public, safe to commit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `PSD_LOGO_CDN_URL`           | `wrangler.toml [vars]`                        | Public, safe to commit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `PSD_API_KEY`                | `wrangler secret put` / CF dashboard          | Never in toml                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `BFF_SHARED_SECRET`          | `wrangler secret put` / CF dashboard          | Never in toml — required; see "Only the website may call the worker" below (#3485)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `PSD_API_AUTH`               | `wrangler secret put` / CF dashboard          | Never in toml                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `AI_ANSWER_DAILY_CAP`        | `wrangler.toml [vars]` / `[env.staging.vars]` | `"2000"` — AI answers per UTC day; see "Ceilings inside the worker" (#3468). Unset → no cap; `"0"` → no answers at all (kill switch)                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `PSD_ONDEMAND_DAILY_BUDGET`  | `wrangler.toml [vars]` / `[env.staging.vars]` | `"1400"` in `[vars]`, `"850"` in `[env.staging.vars]`: the PSD calls per UTC day after which a cold miss fails fast; ceiling 1 400, see "Ceilings inside the worker" (#3468, #3948). Unset → no budget; `"0"` → every cold miss refused (kill switch)                                                                                                                                                                                                                                                                                                                                          |
| `CACHE_LONG_TTL`             | `wrangler.toml [env.staging.vars]`            | Overrides hardTtl to 365d                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `PSD_API_CLUB`               | `wrangler secret put` / CF dashboard          | Never in toml                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `RESEND_API_KEY`             | `wrangler secret put` / CF dashboard          | Never in toml — see `docs/prd/archive/2026/email-delivery.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `SLACK_ALERT_WEBHOOK_URL`    | `wrangler secret put` / CF dashboard          | Never in toml — Slack incoming-webhook for PSD incident/drift alerts (#2329). **Production only** — deliberately unset on staging, where `CACHE_LONG_TTL` makes every key drift by design; absent → alerting no-ops                                                                                                                                                                                                                                                                                                                                                                            |
| `SEARCH_INDEX_NAME`          | `wrangler.toml [vars]` / `[env.staging.vars]` | Public, safe to commit — mirrors the `SEARCH_INDEX` binding's `[[vectorize]].index_name` for the same environment. Wrangler never exposes a binding's target index name to the worker at runtime, so this is the value the webhook's dataset/index guard (`webhooks/index-handler.ts`, #2833) reads instead. Keep it in sync with the `index_name` on the matching `[[vectorize]]` block by hand — nothing else enforces the pairing except the guard's own hardcoded `EXPECTED_INDEX_BY_DATASET` map                                                                                          |
| `SEARCH_INDEX_PRUNE_DRY_RUN` | `wrangler.toml [vars]` / `[env.staging.vars]` | Public, safe to commit — `"false"` since #2857, so the nightly sweep's prune step (`search/sanity-index-sync.ts`, #2831) calls `deleteByIds` for real. It shipped as `"true"`, which logs the ids it would delete instead; the release check on 2026-09-10 found the KV manifest, the live `kcvv-search` index and the current Sanity set all at the same 166 ids, so the delete set was empty and the flip carried no blast radius. Set it back to `"true"` to re-arm dry-run. Anything other than the literal string `"false"` is treated as dry-run — fails safe on a typo or an absent var |

## Runbooks (`docs/agents/api-ops.md`)

### Releasing a stuck prune safety cap

The nightly search-index sweep refuses to prune when its delete set is over the safety cap, and logs a WARN. Release lever (deleting the manifest key), refusal alerts and the webhook GROQ filter: `docs/agents/api-ops.md` → Releasing a stuck prune safety cap.

### The search-index manifest and the orphan-reconciliation guard (#2854, #2855)

`reconcileManifest` (`search/index-manifest.ts`) is the only writer of the manifest array, called once by the nightly sweep (`search/sanity-index-sync.ts`); `VectorizeService.upsert` records pending markers, and a delete never touches the manifest. `reconcileOrphans` (`src/reconciliation.ts`) is the one shared orphan guard behind both sync jobs, and its `releaseLeverHint` is required. Why, and the floor-less ratio latch: `docs/agents/api-ops.md` → The search-index manifest's ADD side and The shared orphan-reconciliation guard.

### PSD sync rotation, portraits and personal data (#3465, #3469)

The nightly sync rotates through PSD's teams sorted by numeric id, guards the cycle end, isolates each member, writes only on change and keeps portraits in step with PSD. Details, `SYNC_MANUAL_RUN` and the cleanup alerts: `docs/agents/api-ops.md` → PSD sync rotation, PSD portraits and personal data.

### Releasing a stuck PSD sync orphan-cap refusal

The release lever is the one-shot KV key `sync:orphan-cap-override` (`players`, `staff`, `teams` or `all`, one entity type per use). Set it only after confirming the refusal is a false positive. Commands and the reasoning: `docs/agents/api-ops.md` → Releasing a stuck PSD sync orphan-cap refusal.

### Weekly staff-gaps nudge (#3561) and daily birthday post (#3570)

Two production-only crons, each in its own `scheduled()` branch and each reporting through `reportScheduledJobOutcome` (`staff-gaps-check`, `birthday-post`): `0 6 * * MON` runs `sync/staff-gaps-check.ts`, `0 7 * * *` runs `sync/birthday-post.ts`. What each reads and posts: `docs/agents/api-ops.md` → Weekly staff-gaps nudge, Daily birthday post.

## Only the website may call the worker (#3485)

The worker is public on `workers.dev` with no zone or WAF in front of it, and
no browser ever calls it — every caller is Next.js server code. So `fetch()` in
`src/worker.ts` refuses every request that does not carry header
`x-kcvv-bff-key` (`BFF_KEY_HEADER`, exported by `@kcvv/api-contract`) equal to
the `BFF_SHARED_SECRET` wrangler secret, with `401 Unauthorized`, before any
KV, DO, PSD, Sanity or AI work. The comparison is constant-time
(`crypto.subtle.timingSafeEqual`, `src/auth/bff-key.ts`).

- **Fail closed.** Secret unset → every request gets `401` and an
  `[auth] BFF_SHARED_SECRET not set` error log. No dev bypass: local dev puts
  the same value in `apps/api/.dev.vars` and `apps/web/.env.local` (both
  `.example` files carry `local-dev-secret`).
- **Webhook exemption.** `POST /webhooks/index` and `POST /webhooks/darts-paid`
  are routed before the check and keep their own Sanity HMAC
  (`SANITY_WEBHOOK_SECRET`). The `scheduled()` crons are not requests and are
  unaffected.
- **Calendar redirect exemption.** `GET`/`HEAD /calendar` is also answered
  before the check, with a `308` to `https://www.kcvvelewijt.be/api/calendar.ics`
  (`teams` → `teamIds`, `side` kept, other params dropped), because old
  `footbalisto.be/calendar` subscribers' calendar apps hold no BFF key (#3578).
  No service is built for it.
- **No CORS.** `HttpMiddleware.cors()` is gone on purpose — do not add it back. Lint rule `kcvv/no-cors` (`eslint.config.mjs`, #3971) fails a `cors` member (also `["cors"]`), call or import and an `Access-Control-Allow-*` header literal or template in non-test source; it does not see a header built from a variable.
- **The web side.** `BffService` (every `HttpApiClient` request) and the
  `api/search` / `api/membership` / `api/darts` route handlers send the header from the
  server-only `BFF_SHARED_SECRET` env var — never `NEXT_PUBLIC_`, never in a
  `"use client"` file: `apps/web/src/lib/env/server.ts` imports `server-only`, so a client import fails
  `next build` (lint rule `kcvv/server-only-env` holds the line; `scripts/check-repo-rules.test.mjs` also fails any `NEXT_PUBLIC_` name that carries it, R171; Vitest and Storybook alias the package
  to `apps/web/tests/server-only-stub.ts`). CI passes `secrets.BFF_SHARED_SECRET` (GitHub
  environment secret in `Production` and `Preview`) to the Next build and E2E.
- **Rollout order.** Set the secret everywhere first — production and staging
  worker (`wrangler secret put BFF_SHARED_SECRET [--env staging]`), Vercel
  (Production + Preview) and the GitHub `Production`/`Preview` environments —
  then merge. Old code ignores the secret, so setting it early is harmless.
  Until the Vercel deploy finishes after a merge, cold cache misses get `401`
  for a few minutes; ISR pages serve their cached copy. A PR built from older
  code gets `401` from the staging worker until it is rebased. Rotating the
  secret follows the same order: worker and Vercel together, then redeploy.

## EK Darts signup (#3812)

`POST /forms/darts` saves a `dartsSignup` document and mails the captain plus the club; `GET /forms/darts/spots` answers the spots left. Both count **live from Sanity** (published `dartsSignup` documents, `waitlist != true`, 24 spots, `DARTS_TEAM_LIMIT`): the count is never stored and never cached. Deleting a document frees its spot; a freed spot does not move a wachtlijst team up (Kevin unticks `Wachtlijst` by hand). **Wachtlijst first (Kevin, 2026-11-20):** a spot is free only when fewer than 24 teams hold one **and** nobody is on the wachtlijst; while anyone is on it, every new signup also goes on the wachtlijst and `/forms/darts/spots` answers 0, so the page shows the "all spots taken" intro. The wachtlijst number is the count of wachtlijst documents plus one. The date, hours, price and account all come from `packages/api-contract/src/darts.json`, read through `dartsFacts` of `@kcvv/api-contract` and bundled into the worker (`handlers/darts.ts`, `forms/darts-emails.ts`): one file, no second copy, and no app imports another app (#3985). After the event day (`datum.iso`, Brussels calendar day, checked per request) the endpoint answers 400.

**Mail 2 (`Betaald` turns on)** comes from `POST /webhooks/darts-paid`. The Sanity hook only says a document changed; the handler reads it fresh and sends only when `paid == true`, `waitlist != true` and `paidMailSentAt` is empty. `paidMailSentAt` is written by that handler alone (named writer), after the mail went out, on the published document and on its draft when one exists (so publishing an older draft later cannot erase it). The mail carries an `Idempotency-Key` (`darts-paid-<_id>`, `EmailMessage.idempotencyKey` -> Resend header), so a retry of a delivery whose send succeeded but whose answer was lost does not mail twice. A failed send writes nothing and answers 500 so Sanity retries; a claim-first design would re-fire the hook on every clear and loop while Resend is down. A failed `paidMailSentAt` write also answers 500, so the retry repeats the send under the same key (Resend dedupes it for 24 hours) and then the write. Resend's `invalid_idempotent_request` 409 (same key, changed payload: an earlier send was accepted but its answer got lost) counts as already sent; only the record is then still owed (`EmailDeliveryError.resend` carries Resend's status and error name). A document that fails the decode (`captainEmail` not an address, a field of the wrong type) answers 200 `skipped_invalid_doc`: no mail is sent, and only the doc id and the failing paths are logged, never the values (a retry cannot fix a bad document).

A resubmit of a saved signup (same team name, case and whitespace insensitive, AND same captain e-mail) writes and mails nothing and answers with that signup's status, so a request the web proxy gave up on (10 s) cannot take a second place.

Hook settings (configured by hand in sanity.io, per dataset): URL `https://<worker>/webhooks/darts-paid`, trigger on create and update, dataset of that worker, filter `_type == "dartsSignup" && paid == true && !defined(paidMailSentAt) && !(_id in path("drafts.**"))`, projection `{_id, _type, _rev}`, secret = the worker's `SANITY_WEBHOOK_SECRET`, HTTP method POST.

## Ceilings inside the worker (#3468)

Every request reaches the worker through the website, so these ceilings bound what a script can spend: `/search` and `/search/team-guess` (IP and global rate limiters, a response cache, an AI daily cap `AI_ANSWER_DAILY_CAP`), PSD (a not-found cache, an on-demand daily budget `PSD_ONDEMAND_DAILY_BUDGET`) and `/related` (id validation). Order, keys, TTLs and how the budget was chosen: `docs/agents/api-ops.md` → Ceilings inside the worker. The budget rule is in § Rules.

## Deployment

- **Staging** (on pull requests from this repository): `wrangler deploy --env staging` → `kcvv-api-staging`
- **Production** (on merge to main): `wrangler deploy` → `kcvv-api`

What runs where, and why staging can lag main: `docs/agents/api-ops.md` → "What is actually deployed".

Staging secrets must be set separately:

```bash
wrangler secret put PSD_API_KEY --env staging
wrangler secret put PSD_API_AUTH --env staging
wrangler secret put PSD_API_CLUB --env staging
wrangler secret put RESEND_API_KEY --env staging
wrangler secret put BFF_SHARED_SECRET --env staging
```

`SLACK_ALERT_WEBHOOK_URL` is intentionally **not** in that list. Staging runs with
`CACHE_LONG_TTL="true"` (365d hard TTL), so serving months-old cache is its designed
behaviour — but the drift check reads it as "refreshes are not landing" and nudges once
per day per key, forever. With the secret absent, `postSlack` no-ops and staging stays
silent. Don't re-add it.

### Staging Vectorize index (#2833)

`env.staging.vectorize.index_name` in `wrangler.toml` points at `kcvv-search-staging`, a separate index from production's `kcvv-search`; it was created once, by hand. If it is ever recreated: 1024 dimensions, cosine (production's model, `@cf/baai/bge-m3`, `src/search/embedding.ts`), and create the `type` metadata index (`wrangler vectorize create-metadata-index kcvv-search-staging --property-name=type --type=string`) before any vector lands. `search-handler.ts` filters on `type`, and a metadata index created after vectors exist does not apply to them, so a filtered search silently returns zero rows.

**Nothing populates the new index automatically.** `env.staging.triggers.crons` is
`[]` by design (staging shares PSD's API quota with production), so
`runSanityIndexSync` — the only bulk writer, dispatched from the `30 2 * * *` cron in
`worker.ts` — never runs on staging. No Sanity webhook points at staging either
(#2846, closed into #2845), so nothing writes the staging index unless someone
runs the backfill below. Before this change, staging's `/search` and `/related` read production's
data through the shared index; after it, **staging search returns nothing until
someone runs the backfill below.** `docs/agents/testing-ops.md` and
`.github/workflows/e2e.yml` both point `KCVV_API_URL` at the staging worker, so this
is a real gap for anyone exercising search there, not a theoretical one.

**Staging search is pull-only, by choice (#2845): no cron, no webhook.** To fill or
refresh `kcvv-search-staging`, run one command from the repo root:

```bash
./scripts/backfill-staging-search.sh
```

It starts the staging worker with remote bindings, fires the `30 2 * * *` sweep once
(never the `0 2 * * *` PSD sync), waits for it to settle, stops the worker, and prints
the index's vector count. It exits non-zero on a failed sweep. Re-run it whenever
staging search should catch up with the staging dataset. Run it from a checkout that
has `apps/api/.dev.vars` — a fresh worktree has none, and the script refuses rather
than start a worker without a Sanity token.

It refuses to start unless `wrangler.toml` pairs staging with dataset `staging` and
index `kcvv-search-staging`. It also keeps `.dev.vars` from overriding that pair: a
`.dev.vars` that sets `SANITY_DATASET=production` would otherwise win over
`[env.staging.vars]`, and the dataset/index guard would refuse the sweep. The script
passes wrangler a copy of `.dev.vars` without those two keys (`--env-file`), so the
secrets still load.

## Cache

### `KvCacheService` owns KV, in full (#2873)

Every KV access in this worker goes through `KvCacheService`; no caller reaches `env.PSD_CACHE` directly. Its SWR read path (`get`/`set`/`delete`) swallows every KV failure to `null`/`undefined`, so a cache blip never breaks a read. Its `durable` half (`get`/`set`/`setForever`/`delete`/`list`/`forDataset`) surfaces a `KvError`: use it where "unreadable" must never read as "absent" (`sync/psd-sanity-sync.ts`, `search/index-manifest.ts`). The full contract: `docs/agents/api-ops.md` → `KvCacheService` owns KV, in full.

`TypedKvCache` uses a two-TTL pattern (stale-on-error):

- **softTtl** — freshness threshold. If cached data is younger than softTtl, return it immediately.
- **hardTtl** — KV storage TTL (default 7 days). If cached data is older than softTtl but younger than hardTtl, attempt refresh; on failure, serve stale data with a warning log.

Values are stored as `{ value, fetchedAt, partial? }` wrappers. On deploy, existing cache entries without the wrapper trigger a one-time cold start.

### Drift observability (#2335)

A killed background refresh runs none of its handlers, so a key can drift toward the 7-day hard-expiry cliff behind a clean `200`. `BG_REFRESH_TIMEOUT_MS` (12 s, pinned below `GateLogic.leaseMs`) and a read-path drift check on the `stale-since:{key}` marker close that gap; there is no blocking refresh. The guards, the partial-fan-out and inline-refresh rules, the drift definition and the KV TTL table: `docs/agents/api-ops.md` → Drift observability.

## Cache invalidation

Staging uses `CACHE_LONG_TTL = "true"` (set in `wrangler.toml` `[env.staging.vars]`) which overrides the KV hard TTL to 365 days. This means each endpoint cold-starts once, then serves from cache for up to a year — minimizing PSD API quota usage on staging.

To manually invalidate cached data on staging:

```bash
# Clear ALL cached keys on staging
pnpm --filter @kcvv/api cache:clear:staging

# Clear a single key on staging. Match keys carry a version suffix
# (CACHE_VERSION in src/handlers/matches.ts) — list them first:
pnpm --filter @kcvv/api exec wrangler kv key list --binding=PSD_CACHE --env staging --remote --prefix "matches:"
pnpm --filter @kcvv/api cache:clear:staging:key "matches:next:v2"
pnpm --filter @kcvv/api cache:clear:staging:key "ranking:team:23"
```

## Rules

- No `S.Unknown` in PSD schemas — only declare fields actively used in transforms. Exception: wrapper schemas for resilient per-item decoding (e.g., `PsdMatchListSchema`) use `S.Array(S.Unknown)` so items can be decoded individually via `Effect.partition`. Lint rule `kcvv/no-schema-unknown` (`src/psd/schemas.ts`, `src/psd/schemas-player-team.ts` and `src/psd/service.ts`, #3977), and `kcvv/schema-import-alias` holds the import as `import { Schema as S } from "effect"`
- **No `let`** — lint rule `kcvv/no-let` (`eslint.config.mjs`, #3717), tests included. A `let` + `try/catch` becomes a helper that returns (`Effect.try`); a counter becomes `reduce`/`map`; state shared across Effects is a `Ref`; in a test, a flag is a `vi.fn()` and shared state is a `const` holder object
- **No nested ternary** — lint rule `no-nested-ternary` (`eslint.config.mjs`, #3855), tests included. A multi-way choice becomes a small arrow helper whose `switch`/`if` chain returns, or a lookup object when every branch is a plain value; a single ternary inside a branch may stay.
- **Arrow functions only** — lint (`eslint.config.mjs`, #3866, rule #3865) fails every `function` declaration, tests included, `export default function` too (core `func-style: ["error", "expression"]` plus a `kcvv/no-default-function` selector). It does not check function expressions such as `const f = function () {}`. A helper is `const name = () => …` and goes above its first use at module load (a `const` has no hoisting; a break shows at runtime, not in type-check). A generator is `const name = function* () { … }`; `Effect.gen(function* () { … })` is an expression and passes. Class and object methods are not declarations.
- **No cast on parsed JSON** — lint rule `kcvv/no-json-cast` (`eslint.config.mjs`, #3877), tests included. `JSON.parse(x) as T`, `<T>JSON.parse(x)`, `(await r.json()) as T`, `r.json<T>()` and `… as unknown as T` fail; decode with `S.decodeUnknownOption(S.fromJsonString(schema))` (a KV read: `None` is a miss) or `S.decodeUnknown*(schema)` on the result of `.json()`. a bare `as unknown` passes. Rule tests: `src/lint/no-json-cast-rule.test.ts`.
- Secrets via `wrangler secret put`, never in `wrangler.toml` (`scripts/check-repo-rules.test.mjs` fails a `[vars]` entry whose name looks like a secret, or that the file's own `# NAME is a secret` comment calls one, R63; a secret with neither is not seen)
- **A string var or secret is read through `src/config.ts`, never off `env`** (#3880). `WorkerEnv` holds the bindings (KV, Ai, Vectorize, Durable Objects, rate limiters) and nothing else. A new var is a `Config.NonEmptyString` (a required one) or a default-carrying `Config` (an optional one) in `config.ts`, with its test in `config.test.ts`; a secret is `Redacted`. The entry points install the provider (`WorkerEnvService.layer(env)` in `env.ts`, or `Effect.provideService(ConfigProvider.ConfigProvider, workerConfigProvider(env))`), and a read that cannot be decoded dies with the `ConfigError` naming the var (`dieOnConfigError` logs it first). Read lazily, inside the effect that needs the value: a missing PSD credential then fails the request that calls PSD, not every request. A PSD credential that cannot be read is an `UpstreamUnavailable` (the cache serves stale), and the Sanity services build their client on first use (`SanityClientService` in `sanity/client.ts`), because every request builds every layer. A detached runner (`BackgroundRunnerService.layer` in `psd/background.ts`) and a Durable Object (`psd/gate-do.ts`) own their env, so they install their own provider.
- **No `Effect.orDie` in a handler** — a typed error keeps its declared status, a defect is a 500. Lint rule `kcvv/no-or-die-in-handler` (`src/handlers`, #3977); no old site is left (the last one went with #3978)
- After changing `@kcvv/api-contract`, run `pnpm turbo build --filter=@kcvv/api-contract` first
- **Lint rules of the PSD call paths (#3977).** `gate.reportOutcome` is called from `cache/kv-cache.ts` only (`kcvv/report-outcome-in-kv-cache-only`; `psd/gate.ts`, the service that forwards it to the Durable Object, is the one other file). `reportScheduledJobOutcome`, and `reportJobOutcome` of `worker.ts` that wraps it, is never called inside the sync's own `try` (`kcvv/no-job-outcome-in-sync-try`; a `try` whose only statement is the report is a boundary of its own and passes). No production caller overrides `backgroundTimeoutMs` or `fetchTimeoutMs` on `getOrFetch`: they are for tests (`kcvv/no-timeout-override-in-get-or-fetch`).
- **Every PSD call takes a gate token — the scheduled paths too, not just the request path.** Both PSD services (`psd/service.ts` for reads, `sync/psd-team-client.ts` for the nightly sync) call PSD through `makePsdHttpClient` (`psd/http-client.ts`), whose middleware takes the token before every request, and every layer that provides either one must also provide `PsdGateService.layer`. The sync shipped without it (#2867): its fan-out runs members+staff at concurrency 2 over pages at concurrency 3, so ~6 calls sat outside the ≤5/s worldwide budget. This is now enforced by the type system — dropping `PsdGateService.layer` from a layer that builds `PsdTeamClientService` fails `type-check` — so a new PSD service builds on `makePsdHttpClient` and inherits the guarantee. The type system guarantees a gate attempt, not a grant: the gate fails open, so when the Durable Object cannot be reached `acquireToken` lets the call through (`psd/gate.ts`), and the ≤5/s limit holds only while the gate is up. It reads every answer with `readPsdJson` (the shape of `HttpClientResponse.schemaBodyJson` in the Effect guide): the client reads the body inside its 8 s limit, and `readPsdJson` classifies the status and decodes it.
- **A gate token is pacing, not observability — PSD incident alerting still does not cover the scheduled paths, by design.** `gate.reportOutcome` (the call that opens/closes a PSD incident and fires the Slack ping from #2329) is invoked from the `TypedKvCache` refresh path in `cache/kv-cache.ts` and nowhere else. The nightly sync's PSD-fetch layer (`sync/psd-team-client.ts`) no longer touches `KvCacheService` at all (its token grant is what counts the call, #3490); `sync/psd-sanity-sync.ts`'s `runSync` itself goes through `KvCacheService.durable` for its cursor/checkpoint/accumulation state (#2873). Neither touchpoint ever calls `reportOutcome`, so the nightly sync never reaches one, and this is intentional: the read path reads `incidentOpen` back to escalate its serve-stale logs `WARN→ERROR`, so routing a scheduled-job failure through `reportOutcome` would make request-path logs shout — and fire a "PSD outage started" Slack ping — while the site serves visitors from cache perfectly fine. A sync failing at 02:00 is not the same event as PSD being down for visitors, and `IncidentTracker` must never model it. **Decided in #2870 (Option B over Option A):** Option A (routing scheduled-job failures through `reportOutcome`) was rejected for exactly that read-path blast radius, and it could not have covered the `30 2 * * *` search-index cron anyway — its failures are Workers AI / Vectorize / Sanity, not PSD, so there is no PSD incident for it to open. Instead, `psd/job-alert.ts` runs a second, parallel state machine — `reportScheduledJobOutcome` — that never imports `psd/incident.ts` or `psd/gate.ts`. It persists a per-job state in KV (`job-alert:{job}`, shaped like the drift nudge's `nudge:{key}` marker) and debounces the same way `IncidentTracker` does: alert on the first failure after healthy and keep retrying on every subsequent failure until Slack actually confirms delivery (`postSlack` now returns whether the POST landed, not just whether it was attempted — a dropped webhook POST used to debounce a whole outage into announcing it zero times, not once), then stay silent for the rest of that streak; alert once on the first recovery after ≥1 failures (best-effort — a dropped recovery POST still resets the streak, since losing one "recovered" ping is far less costly than losing the outage ping). `psd/slack-alert.ts` gained a third message builder, `buildJobAlertMessage` (alongside `buildIncidentMessage` and `buildDriftMessage`), reusing the same `postSlack`. Both `scheduled()` branches in `worker.ts` call `reportScheduledJobOutcome("psd-sanity-sync", …)` / `reportScheduledJobOutcome("sanity-index-sync", …)` strictly after their sync work settles (never inside its own `try`, so a reporting hiccup can't be mistaken for — or falsely alert — a sync failure, and never before the `0 2 * * *` branch's wall-clock log, so the report's own KV/Slack I/O doesn't inflate the number #2900 measures against the Cron Trigger ceiling) — additive to the existing `console.error`, not a replacement.
  - **`runSanityIndexSync` degrades every embedding/upsert failure internally** (`embedDoc`, `upsertBatched`, `deleteBatched` in `search/sanity-index-sync.ts` each `Effect.catch` and log-and-skip, so one bad document never aborts the sweep), which used to mean the whole function resolved successfully even when Workers AI or Vectorize rejected every single call — the job-alert signal would have called that run healthy. It now fails (and the job-alert signal sees it) only on the unambiguous bar: there was content to index and **none** of it landed across all four phases combined (responsibility paths + articles + pages + galleries). A partial failure — some documents land, others don't — still resolves successfully and stays a WARN/ERROR log, not a job failure; that's a deliberate, narrower bar than "any degradation", not an oversight.
  - **Known remaining gap, not built here:** if the `0 2 * * *` invocation is killed at the 15-minute Cron Trigger wall-clock ceiling (the #2900 failure mode this job is designed around), neither the `catch` nor the post-sync report ever runs — no alert fires, and a counter already at "failing" from an earlier night stays there silently forever. Catching that needs a heartbeat / dead-man's-switch (write "started" on entry, clear on success) — a different mechanism, out of scope for #2870.
- **The PSD on-demand daily budget (`PSD_ONDEMAND_DAILY_BUDGET`) never goes above 1 400 in production (850 in staging)** — PSD allows 2 000 calls per UTC day on the club's key, and background refreshes can run ~400 past the budget. It counts the nightly sync too. Reasoning: `docs/agents/api-ops.md` → Ceilings inside the worker.
- **Never stop accumulating a team on a zero roster.** PSD returning 0 players for a team Sanity lists players for must still accumulate the team and its existing player ids; skipping it turns player reconciliation off. Detail: `docs/agents/api-ops.md` → PSD sync rotation.
- **Every KV access goes through `KvCacheService`.** Never reach `env.PSD_CACHE` directly: lint rule `kcvv/no-raw-kv-access` (#3977) fails any `PSD_CACHE` member or destructured binding outside `src/cache/kv-cache.ts`.
- **Never rate-limit off `Date.now()` inside the `PsdGate` Durable Object.** A DO advances its clock only on I/O, so while every caller is sleeping inside the gate no time passes: a wall-clock token bucket accrues nothing and starves forever (this pinned every fan-out — `matches:window`, `match:detail:*` — at its Jul 30 snapshot until the 7-day hard TTL). Pace with relative sleeps only (`GateLogic.acquireToken`). The failure is silent: a cancelled `waitUntil` sets no negative marker and reports no outcome, so SWR just keeps serving stale. `GateLogic` takes `now` as an argument and uses it for the UTC day of the call count and the flight lease only, never to pace; `gate-do.ts` is the one file that reads `Date.now()`. `psd/tests/gate-logic.test.ts` ("keeps pacing when the clock never advances") holds it (R24, #3988).

## PSD Schema & Transform Rules

- **Audit existing schema declarations before writing a new field.** When adding a field that appears on multiple PSD endpoints, grep `schemas.ts` for the field name first. `competitionType` appears in both `PsdGameBaseFields` (seasons endpoint) and the match detail general schema (match detail endpoint) — they must stay in sync.
- **Null before typeof.** When dispatching on `typeof value` for a nullable union field, always guard `if (val == null)` first — `typeof null === "object"` silently routes null into the object branch (e.g. `null?.type ?? "UNKNOWN"` → literal `"UNKNOWN"`). Pattern: `if (ct == null) return undefined; if (typeof ct === "string") ...; return /* object path */`.
- **Best-effort enrichment fetches run after the mandatory empty/not-found guard.** Any fetch that only enriches the response (e.g. `/teams` for team labels) must be placed after the primary empty-check and wrapped in `Effect.catch(() => Effect.succeed(undefined))` — an enrichment failure must never abort the primary response.
- **Status guard before every W/D/L aggregation.** When computing win/draw/loss counts over a match list, explicitly guard `m.status === "finished"` before each increment — scheduled, postponed, and forfeited matches must not count.
- **Schema change + transform change = one commit.** Fixing a schema field (e.g. adding `S.Union(PsdCompetitionType, S.String)`) without simultaneously updating every transform that reads that field creates a broken intermediate state. Both changes belong in the same commit.
- **Club names get `normaliseClubName()` at the emission site, never at decode time** (#2336 — rationale in its JSDoc). Lint rule `kcvv/no-normalise-club-name-outside-transforms` (#3971) fails the name in any non-test file but `psd/transforms.ts`; it does not see a re-casing helper under another name, nor which call inside `transforms.ts` runs at decode time. Match-side names go through `toMatchTeam`, which normalises by construction; `team_name` on the ranking transform is the one hand-wired site. Consumers must not re-case — the web app owned two local copies and they drifted. `CLUB_ABBREVIATIONS` is a hand-maintained allowlist: add a token when a club is reported wrong, not a name→name exception map.

## Effect 4 (#3976)

The Worker runs on `effect` 4.x: one package, no `@effect/platform`. HTTP comes from `effect/http` (`HttpRouter`, `HttpServer`, `HttpServerRequest`, `FetchHttpClient`) and `effect/http-api` (`HttpApiBuilder`, `HttpApiGroup`); the rename table and the traps are in `.claude/skills/kcvv-stack/SKILL.md` → "Effect 4". What an agent needs here:

- **Every entry point merges the env layer with `Layer.provideMerge`.** A config provider reaches only what the layer it rides in outputs, and config is read per call inside services (above), so `Layer.provide(WorkerEnvService.layer(env))` would hand it to the layer build alone. The entry points are the `fetch` path (`buildAppLayer`, and the two webhooks through `buildServices`), the four crons and the job-alert report in `scheduled` (every cron runs on `buildServices` too), and the detached runner (`psd/background.ts`). Each has a test that reads a var off `env` from inside the job: `tests/worker.workerd.test.ts` (the `fetch` path), `tests/worker.scheduled.workerd.test.ts` (the cron paths), `psd/tests/background.scenario.ts` (the runner, on Node and in workerd). A new entry point gets one too. The entry-point tests run in real workerd, over `makeWorker({ http, sanityClient })`: a fake `HttpClient` (`fakeHttpClient`, `fakeSlack`) and `SanityClientService.layerTest`, so no test replaces the global `fetch` or mocks a module of ours (#3987).
- **The service layers go to the router with `HttpRouter.provideRequest`** (`buildAppLayer`), because a service a handler body yields is a per-request requirement in Effect 4. The forms group keeps reading services in its handler bodies today; that is the old shape, and every such read is on `eslint-suppressions.json`. The target (#3956): a group reads its services once, in the `HttpApiBuilder.group` build function, its handlers and helpers use those values, nothing below the group asks by tag, and the entry point uses a plain `Layer.provide`. Lint rule `kcvv/no-service-yield-outside-group` holds it in `src/handlers`.
- **The shape of a service, of an error, of time and of the network** (#3943, #3944, #3977): a service is a `Context.Service` class with static `layer` / `layerWithoutDependencies` / `layerTest` / `layerMemory`, id `@kcvv/api/<ClassName>`, and a class name that ends in `Service`; an error of our own is a `Schema.TaggedError`; Effect code reads `Clock.currentTimeMillis` (`Date.now()` and `new Date()` are banned except in `src/psd/gate-do.ts`, `kcvv/no-direct-time`) and a pure function or plain class takes `now` as a required argument, with no default (`utcDay`, `verifySanitySignature`, `GateLogic`, `IncidentTracker.report`; #3988), so no test in `apps/api` uses Vitest fake timers: a plain test passes a `now`, an Effect test provides a `TestClock` (`src/test-helpers/test-clock.ts` `clockAt`; the one exception is a test through the Worker entry, which reads the live clock and signs at `Date.now()`); `GateLogic.acquireToken` takes the clock itself, because the count is dated at the grant, not at the request; every outgoing call goes through `HttpClient`, with `FetchHttpClient.layer` in the service's `layer` (`kcvv/no-global-fetch`, an empty allow list). **The network example is `PsdService` (#3980); a call with no service around it is `postSlack` (#3987):** an Effect that requires `HttpClient`, best-effort and never failing (`psd/slack-alert.ts`; its callers, `psd/job-alert.ts`, the two jobs in `sync/` and `TypedKvCacheService`, pass the client on, and the `PsdGate` Durable Object runs it with `Effect.runPromise`). The `PsdService` shape: the shared client in `psd/http-client.ts` is `HttpClient` plus middleware (credentials read per call, gate token, `HttpClient.timeout`), the body read has its own limit, and its tests run the real service over `fakeHttpClient` (`src/test-helpers/fake-http-client.ts`) with a `TestClock`, on Node and in workerd (`psd/tests/*.scenario.ts`, the KV is in memory on Node and the real binding in workerd, `psd/tests/psd-service.harness.ts`; the `KvWorld` it takes is in `src/test-helpers/kv-world.ts`). The old files sit on `eslint-suppressions.json` and a slice removes its entries (`pnpm --filter @kcvv/api exec eslint . --prune-suppressions`); never add one. The full rule table: `.claude/skills/kcvv-stack/SKILL.md` → "The Effect Shape".
- **A handler answers with a plain object**: the contract is `S.Struct`, so no helper sits between a handler and the answer (why: `docs/adr/0001-the-api-contract-is-plain-structs.md`). `handlers/tests/cold-cache.test.ts` runs all 13 endpoints over an empty KV; a new endpoint is a new row there.
- **`HttpRouter.toWebHandler` gets `{ disableLogger: true }`.** Effect 4 logs every request ("Sent HTTP response") and the full decode error of a refused one unless told not to; the Worker has never logged either (`tests/worker.workerd.test.ts` pins it).
- **`Effect.partition` returns `[passes, fails]`**, in that order (Effect 3 returned `[fails, passes]`).
- **`ConfigProvider.fromUnknown` reads `""` as missing** unless `preserveEmptyStrings` is set; `workerConfigProvider` sets it, so `SEARCH_INDEX_NAME=""` still reads as `""`, as in Effect 3.
- **What a caller sees differs from Effect 3** (`handlers/tests/refused-requests.test.ts` pins each):
  - A request the contract refuses (a path id that is not a whole number, a query value out of range, a body that does not decode) gets an **empty 400**. Effect 3 sent a JSON body with the reasons (`issues`, `message`). The web reads no reason from it; a client that needs one logs the request, not the answer.
  - A POST whose `content-type` is not JSON gets a **415**. Effect 3 answered 400.
  - **`null` for an optional field reads as absent.** Effect 3 refused it with a 400.
  - A path id is **digits only** (`PathId` in `@kcvv/api-contract`): `/matches/%20`, `/matches/1e3` and `/ranking/-1` are refused. Effect 3 read the first two as `0` and `1000` and the last as `-1`.
  - The error classes still answer their own status (503, 502, 404, 429, 400); the web decodes them as before.
