---
name: kcvv-stack
description: KCVV site stack reference — Sanity reads, Effect in pages, api-contract rules, the BFF on Wrangler, the PSD API. Use when working with Sanity, the BFF, Effect patterns or the api-contract.
---

# KCVV Stack — Reference

Consult this when working with Sanity, the BFF, Effect patterns, or the api-contract.

## Stack Quick Reference

| Concern            | Location                                        | Pattern                                                                  |
| ------------------ | ----------------------------------------------- | ------------------------------------------------------------------------ |
| Sanity reads       | `apps/web/src/lib/repositories/*.repository.ts` | `defineQuery` + query functions that require `SanityService` (ADR 0002)  |
| Effect schemas     | `packages/api-contract/src/schemas/`            | `Schema as S` from `effect`, never `S.Unknown`                           |
| API definition     | `packages/api-contract/src/api/`                | `effect/http-api` `HttpApiGroup` / `HttpApiEndpoint`, merged `PsdApi`    |
| BFF handlers       | `apps/api/src/handlers/`                        | `HttpApiBuilder` group; copy `ranking.ts` (`TypedKvCacheService`, #3979) |
| Web BFF client     | `apps/web/src/lib/effect/bff-service.ts`        | `HttpApiClient.make(PsdApi)`                                             |
| Web Effect runtime | `apps/web/src/lib/effect/runtime.ts`            | `runPromise` — error channel must be `never`                             |
| Studio schemas     | `packages/sanity-schemas/src/`                  | Sanity schema definitions (shared by both studios)                       |

## Effect 4

The whole repo is on `effect` 4.x (`apps/api`, `apps/web`, `packages/api-contract`; the pin is in each `package.json`). `@effect/platform` is gone: HTTP comes from `effect/http` (`HttpClient`, `HttpRouter`, `HttpServer`, `FetchHttpClient`, `HttpServerRequest`) and `effect/http-api` (`HttpApi`, `HttpApiGroup`, `HttpApiEndpoint`, `HttpApiBuilder`, `HttpApiClient`, `HttpApiSchema`). Read the upstream migration guide (`MIGRATION.md` and `migration/*.md` in `Effect-TS/effect`) before you guess a name. The renames this repo met:

| Effect 3                                                     | Effect 4                                                                               |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `Context.Tag("X")<X, I>()`                                   | `Context.Service<X, I>()("@kcvv/<workspace>/X")` in a class with static layers (below) |
| `Effect.catchAll`, `catchAllCause`                           | `Effect.catch`, `catchCause`                                                           |
| `Effect.either`, `Either.isLeft` / `.left`                   | `Effect.result`, `Result.isFailure` / `.failure` (`.success` for `.right`)             |
| `S.parseJson(s)`, `S.decodeUnknown(s)`                       | `S.fromJsonString(s)`, `S.decodeUnknownEffect(s)`                                      |
| `S.Literal("a", "b")`, `S.Union(a, b)`                       | `S.Literals(["a", "b"])`, `S.Union([a, b])`                                            |
| `S.minLength(1)`, `S.int()`                                  | `S.check(S.isMinLength(1))`, `S.check(S.isInt())`                                      |
| `S.Record({ key, value })`, `S.mutable(r)`                   | `S.Record(key, value)`, `S.mutableKey(value)`                                          |
| `ParseResult.ParseError`                                     | `S.SchemaError`                                                                        |
| `Layer.setConfigProvider(p)`, `Effect.withConfigProvider(p)` | `ConfigProvider.layer(p)`, `Effect.provideService(ConfigProvider.ConfigProvider, p)`   |
| `HttpApiEndpoint.get(...).setPath(...).addSuccess(...)`      | one options object: `{ params, query, payload, success, error }`                       |
| `({ path, urlParams })` in a handler or client call          | `({ params, query })`                                                                  |
| `HttpApiSchema.annotations({ status })`                      | `{ httpApiStatus }` on the class (a bare `{ status }` is inert)                        |

What compiles and then bites (each has a test):

- **A handler answers with a plain object, so the contract is `S.Struct`, never `S.Class`** (lint rule `kcvv/no-schema-class`): a class schema refuses a plain answer with an HTTP 500 on a cold cache. Why: `docs/adr/0001-the-api-contract-is-plain-structs.md`; `handlers/tests/cold-cache.test.ts` runs all 13 endpoints on an empty KV.
- **A config provider reaches only what its layer outputs.** Config is read per call inside services, so every Worker entry point merges the env layer with `Layer.provideMerge(WorkerEnvService.layer(env))`; `Layer.provide` would hand it to the layer build only. A new entry point needs its own test (`tests/worker.workerd.test.ts`, `tests/worker.scheduled.workerd.test.ts`, `psd/tests/background.scenario.ts`).
- **Handlers' services are per-request requirements.** `apps/api/src/worker.ts` gives the service layers to the router with `HttpRouter.provideRequest`.
- **A path id is `PathId`** (`schemas/common.ts`): `S.NumberFromString` reads `""` and `" "` as `0` and `"1e3"` as 1000.
- **`S.Date` is "already a `Date`"**; the string form is `S.DateFromString`.
- **`Effect.partition` returns `[passes, fails]`**, the reverse of Effect 3.
- **`ConfigProvider.fromUnknown` reads `""` as missing** unless `preserveEmptyStrings` is set (`workerConfigProvider` sets it).
- **A rejected `runPromise` carries the failure itself**, not a `FiberFailure`: read its `_tag` directly (`isPermanentBffFailure`).
- **A refused request gets an empty 400**, a POST that is not JSON a 415, and `null` for an optional field reads as absent (`apps/api/CLAUDE.md`). The web reads the empty 400 as a permanent `BffError` (`toBffFailure` in `bff-service.ts`), as it read the old JSON 400.
- **`HttpRouter.toWebHandler` logs every request unless `{ disableLogger: true }`** (`apps/api/src/worker.ts`).

## The Effect Shape (#3977)

One shape for every Effect module, so an agent that copies a neighbour copies the right one. Decided in #3943 (the service), #3944 (time, network, tests) and #3956 (handlers); held by lint since #3977. The shared rules are `scripts/effect-rules.mjs`; each workspace's `eslint.config.mjs` says which files each covers.

```typescript
// apps/api/src/email/resend.ts
export class EmailTransportService extends Context.Service<
  EmailTransportService,
  {
    readonly dispatchEmail: (
      msg: EmailMessage,
    ) => Effect.Effect<void, EmailDeliveryError>;
  }
>()("@kcvv/api/EmailTransportService") {
  // only when the service uses another service: a test gives its own
  static readonly layerWithoutDependencies = Layer.effect(
    EmailTransportService,
    Effect.gen(function* () {
      const http = yield* HttpClient.HttpClient;
      const dispatchEmail = Effect.fn("EmailTransportService.dispatchEmail")(
        function* (msg: EmailMessage) {
          const apiKey = yield* resendApiKey; // config is read here, per call
          // ...
        },
      );
      return EmailTransportService.of({ dispatchEmail });
    }),
  );
  static readonly layer = this.layerWithoutDependencies.pipe(
    Layer.provide(FetchHttpClient.layer),
  );
}

export class EmailDeliveryError extends Schema.TaggedError<EmailDeliveryError>()(
  "EmailDeliveryError",
  {
    message: Schema.String,
    cause: Schema.optional(Schema.Defect()),
  },
) {}
```

| Rule (lint id, `kcvv/…`)                                     | What it bans                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `effect-service-shape`                                       | A service that is not a `Context.Service` class (`Context.Tag`, `Context.GenericTag`, `Effect.Service` and `Effect.Tag` are the Effect 3 shapes); an id other than `@kcvv/<workspace>/<ClassName>` (`api`, `web`, `api-contract`); a class name that does not end in `Service`; a class with no `static readonly layer…` member |
| `no-live-layer-name`                                         | A layer named `*Live`. The names are `layer` (ready for production), `layerWithoutDependencies` (dependencies open), `layerTest` (a fixed fake) and `layerMemory` (the full behaviour in memory). A handler group is not named `*Live` either                                                                                   |
| `no-own-error-class`                                         | `extends Error`, `Data.TaggedError`, `Data.Error`: every error of our own is a `Schema.TaggedError`, in the file of the service that raises it, or in the folder's `errors.ts` when two files raise it                                                                                                                          |
| `no-throw-in-effect-service`, `no-promise-in-effect-service` | A `throw`, or a `Promise` in the interface, of a service: errors are typed in the error channel                                                                                                                                                                                                                                 |
| `no-direct-time` (`apps/api`)                                | `Date.now()` and `new Date()`. Effect code reads `Clock.currentTimeMillis` (or `DateTime.now`); a pure function takes `now` as a required argument, with no default. One file is exempt: `apps/api/src/psd/gate-do.ts`                                                                                                          |
| `no-global-fetch` (`apps/api`)                               | The global `fetch`, with no allow list. Every outgoing call is an Effect that requires `HttpClient`; the service's `layer` provides `FetchHttpClient.layer`. `verifyTurnstile` and the Slack alert are Effects, not services                                                                                                    |
| `no-service-yield-outside-group` (`apps/api`)                | A `yield*` of a service in a handler file outside the `HttpApiBuilder.group` build function. The group reads its services once; its handlers and helpers use those values, and nothing below the group asks by tag                                                                                                              |
| `no-or-die-in-handler` (`apps/api`)                          | `Effect.orDie` in a handler: a typed error keeps its declared status, a defect is a 500                                                                                                                                                                                                                                         |

- **Where a rule is proven.** Each workspace proves its rules on fixtures in its own lint test (`apps/api/src/lint/tests/effect-rules.test.ts`, `apps/web/test/lint/effect-rules.test.ts`, `packages/api-contract/src/lint/effect-rules.test.ts`); the cases every workspace shares are written once, in `scripts/effect-rule-cases.mjs`. A new shared rule gets its cases there, and its registration in `EFFECT_PLUGIN_RULES` of `scripts/effect-rules.mjs`.
- **Not checked:** every service method is `Effect.fn("<Class>.<method>")` and a private helper is `Effect.fnUntraced` or a plain function (#3943 rule 4, ledger row R226). A selector cannot tell a method from a plain member without types.
- **Tests.** `apps/web` and `packages/api-contract` use `@effect/vitest` (`it.effect`, `layer(...)`; a test provides `X.layerTest`). `apps/api` stays on Vitest 4 (the Cloudflare pool takes no Vitest 5) and writes the same shape by hand: `Effect.runPromise` plus `Effect.provide`, a fake client for `HttpClient`, and no test replaces the global `fetch`.
- **The lists.** Every old file sits on `eslint-suppressions.json` of its workspace (`apps/api` and `apps/web`; `packages/api-contract` has none), registered in `scripts/ratchet-lists.json`. A new break is red, and a PR that adds an entry fails `pnpm lint:ratchet`. A slice that moves a service removes its files with `pnpm --filter @kcvv/api exec eslint . --prune-suppressions` (`pnpm --filter @kcvv/web lint:prune` for the web) and commits the file. How the lists work: `docs/agents/module-borders.md`.

## Sanity Reads

A Sanity read goes through `SanityService`, never a Sanity client's `fetch`. Every content read goes through `SanityService.query` (`apps/web/src/lib/sanity/sanity-service.ts`; the one exception is the preview-secret check in `/api/preview/enable`, because `validatePreviewUrl` takes a client), which fails with a typed `SanityReadError`. Lint rule `kcvv/no-sanity-client-import` (R140, #4006) holds it: only `lib/sanity/client.ts`, `sanity-service.ts` and that route import `@sanity/client` or the module that builds the clients, a type import aside. The result type comes from typegen (`apps/web/src/lib/sanity/sanity.types.ts`) through the query string, so a caller writes no result type. In preview mode (an editor's draft-mode cookie) it reads unpublished changes and ignores cache options — see `apps/web/CLAUDE.md`. A repository is a module of query functions, not a tag (`docs/adr/0002-one-sanity-service-repositories-are-query-functions.md`).

```typescript
// apps/web/src/lib/repositories/sponsor.repository.ts
import { defineQuery } from "groq";
import { Effect } from "effect";
import { SANITY_LIST_REVALIDATE, SANITY_TAGS } from "../sanity/cache-tags";
import { SanityService } from "../sanity/sanity-service";

export const SPONSORS_QUERY = defineQuery(
  `*[_type == "sponsor" && active == true] { ... }`,
);

export const findSponsors = Effect.fn("findSponsors")(function* () {
  const sanity = yield* SanityService;
  return yield* sanity.query(
    SPONSORS_QUERY,
    {},
    {
      revalidate: SANITY_LIST_REVALIDATE,
      tags: [SANITY_TAGS.sponsors],
    },
  );
});

// A test answers the query with typed rows; the real function runs.
findSponsors().pipe(
  Effect.provide(SanityService.layerTest({ [SPONSORS_QUERY]: rows })),
);
```

A page is a loader Effect plus a plain view (`docs/adr/0003-a-page-is-a-loader-plus-a-view.md`): copy `apps/web/src/app/(landing)/sponsors/`.

## Running Effects in a Page

`runPromise` from `@/lib/effect/runtime` only accepts an effect whose error channel is `never`, so every failure is resolved at the call site (#2433):

- **Section read** (the page survives without it): `degradeSection(effect, fallback, note)` from `lib/effect/degrade.ts`. Use `degradeSectionFlagged` when the fallback value (e.g. `null`) is also a real result.
- **Subject read** (the page is about it): `Effect.orDie` with a one-line reason — a failure goes to the global boundary.
- **BFF call**: classify first, not `degradeSection`. `BffService` fails with the contract's own `HttpNotFound` or a `BffError` (`lib/effect/bff-service.ts`) whose `reason` is `"permanent"` (a response this deploy cannot decode, or a request the worker refused) or `"transient"` (a timeout, a transport error, a 5xx); a page never names Effect's own error tags. `degradeIfPermanent` (`lib/effect/degrade-if-permanent.ts`) degrades `HttpNotFound` and a permanent `BffError`. A transient failure still rejects, so ISR serves the last good page instead of caching the fallback. Once the read is already a rejected `Promise`, classify with `isPermanentBffFailure` (`lib/effect/classify-bff-failure.ts`). A page test gives `BffService.layerTest({ getRanking: () => Effect.fail(new BffError({ reason: "permanent" })) })`.

```typescript
import { Effect } from "effect";
import type { RankingTable } from "@kcvv/api-contract";
import type { BffServiceInterface } from "@/lib/effect/bff-service";
import { degradeIfPermanent } from "@/lib/effect/degrade-if-permanent";

// From `ploegen/[slug]/(detail)/loader.ts`: the loader holds the classified read,
// `page.tsx` runs the whole loader once.
const readStandings = (bff: BffServiceInterface, psdTeamId: number) =>
  degradeIfPermanent(
    bff.getRanking(psdTeamId).pipe(
      // A 404 here means "no ranking published yet": resolve it to an empty
      // table BEFORE classifying, or the page loses its `no-table` state.
      Effect.catchTag("HttpNotFound", () =>
        Effect.succeed([] as readonly RankingTable[]),
      ),
    ),
    null, // other permanent failure → section shows "unavailable"
  );
```

## api-contract Rules

- `moduleResolution: bundler` — no `.js` extensions on imports inside `packages/api-contract/src/`
- After any change: `pnpm turbo build --filter=@kcvv/web` — tsc passing ≠ Turbopack happy
- Barrel re-export pitfall: never `export * from A` + `export * from B` if A re-exports something from B
- `PsdApi` groups today: `matches`, `ranking`, `opponent`, `related`, `search`, `forms`. Players, teams, staff and articles come from Sanity repositories, not the BFF

## BFF / Wrangler

Use Node 24 — the repo's own floor (`.nvmrc`, `package.json` → `engines.node`). Wrangler's own `engines.node` is `>=22.0.0` (`apps/api/node_modules/wrangler/package.json`), but 24 is the one number to act on here. Always run wrangler through `corepack pnpm` (workspace-pinned version; Homebrew's pnpm 8 rewrites the lockfile — `docs/agents/ralph.md` § Bootstrap), never `npx` (resolves whatever's cached or latest). `scripts/check-repo-rules.test.mjs` fails any `npx` run of wrangler in a tracked doc, workflow, script or `.husky` file (R207; tests and dated docs are not scanned).

**Production deploys from CI on merge to `main`** (`ci.yml`'s `deploy` job) — a hand deploy from a worktree is the exception, not the normal path. When you do need one, both CI deploy jobs build `api-contract` first; skip that step and a manual deploy can bundle a missing or stale contract.

```bash
# Build api-contract first — both CI deploy jobs do this before deploying (ci.yml "Build api-contract" steps)
corepack pnpm turbo build --filter=@kcvv/api-contract

# Staging first — verify there before production. `deploy` is a pnpm BUILT-IN
# command name, so always spell out `run` — `pnpm --filter @kcvv/api deploy`
# (no `run`) silently invokes pnpm's own deploy, not this script.
corepack pnpm --filter @kcvv/api run deploy:staging

# Production — normally CI-only (see above); only run by hand for a deliberate
# out-of-band deploy
corepack pnpm --filter @kcvv/api run deploy

# Tail logs — production by default; add --env staging for the staging worker
corepack pnpm --filter @kcvv/api exec wrangler tail --format pretty
corepack pnpm --filter @kcvv/api exec wrangler tail --format pretty --env staging

# Check KV — production by default; add --env staging for the staging namespace
corepack pnpm --filter @kcvv/api exec wrangler kv key get --binding=PSD_CACHE --remote "sync:team-cursor"
corepack pnpm --filter @kcvv/api exec wrangler kv key get --binding=PSD_CACHE --remote "sync:team-cursor" --env staging
```

## PSD API

- Base: `https://clubapi.prosoccerdata.com`
- Auth headers: `x-api-key`, `x-api-club`, `Authorization: Bearer ...`
- Keys live in `.dev.vars` (local) and Wrangler secrets (production)
