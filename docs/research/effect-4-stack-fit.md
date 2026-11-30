# Does Effect 4 run on our stack?

1. **Go on every runtime and tool.** `effect` 4.1.7 ran in workerd, on Vitest 4.1.12, under tsgo and in a Next.js 16.4.6 build, each proven in a scratch project with this repo's pinned versions.
2. **Go, with code changes:** the Worker entry point (new builder names, and a service a handler yields is now a per-request requirement) and the web `runPromise` unwrap (`FiberFailure` is gone).
3. **Not forced:** a Vitest major, `@effect/vitest`, `@effect/platform-cloudflare`, a language service. All four are optional.
4. **Bump together, one change:** `effect` 3.22.5 → 4.1.7 in `apps/api`, `apps/web` and `packages/api-contract`, and **remove** `@effect/platform` 0.97.2 from all three. Nothing else has to move.
5. **Accepted risk:** everything under `effect/http` and `effect/http-api` is `@stability unstable`: it may break in a **minor** release, so pin `effect` exactly and treat each 4.x minor as a migration.

Research ticket: [#3937](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3937), map: [#3936](https://github.com/soniCaH/www.kcvvelewijt.be/issues/3936). Read on 2026-11-30. Effect sources are the `Effect-TS/effect` repo at commit [`4d6ba15`](https://github.com/Effect-TS/effect/tree/4d6ba15caf0df09d5b8c4f23e5b745f80e94baa4) (`main`, 2026-11-30); "EFF" below is `https://github.com/Effect-TS/effect/blob/4d6ba15caf0df09d5b8c4f23e5b745f80e94baa4`.

## Verdict per item

| Item                                        | Verdict                    | What it costs                                                                   |
| ------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------- |
| Cloudflare Workers (workerd)                | Go                         | Rewrite of the entry point's builder calls; see "Workers"                       |
| `@stability unstable` HTTP modules          | Go, risk accepted          | Exact pin; a minor bump is reviewed like a major                                |
| Next.js 16.4.6 build and client bundles     | Go                         | `runPromise` unwrap is rewritten (it gets simpler)                              |
| Vitest 4.1.12 + `@cloudflare/vitest-plugin` | Go, no Vitest major forced | Nothing. `@effect/vitest` is optional and is the only thing that needs Vitest 5 |
| `@typescript/native-preview` (tsgo)         | Go                         | Nothing                                                                         |
| `@effect/platform-cloudflare`               | Not needed                 | Do not install                                                                  |

## Packages that move

Must bump in the same change (they share types through `packages/api-contract`, and v4 packages share one version number, EFF`/MIGRATION.md` L16-L38):

| Package            | Today  | After   | Where                                            |
| ------------------ | ------ | ------- | ------------------------------------------------ |
| `effect`           | 3.22.5 | 4.1.7   | `apps/api`, `apps/web`, `packages/api-contract`  |
| `@effect/platform` | 0.97.2 | removed | same three; folded into `effect` (no v4 release) |

- `@effect/platform` has no v4: npm `latest` is 0.97.2 with peer `effect ^3.22.2` (`https://registry.npmjs.org/@effect/platform`). The rename map says it "was folded into the effect package" (EFF`/migration/v3-to-v4.md` L489).
- `pnpm why effect -r` in this repo shows only those three workspaces and `@effect/platform` depend on `effect`. No third-party dependency holds an `effect@3` peer.
- `effect` 4.1.7 has no dependencies, no peer dependencies and no `engines` field (`https://registry.npmjs.org/effect/4.1.7`). Its README asks for TypeScript 5.9+, Node.js 22.19+ and `strict` (EFF`/README.md` L19-L21); the repo is on TypeScript 6.0.3 and Node 24.22.3 (`.nvmrc`).

Optional, each its own decision, none needed for the migration:

| Package                       | Pulls in                                                                                                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@effect/vitest` 4.1.7        | `vitest` 5.x in every workspace, plus `@vitest/browser`, `@vitest/browser-playwright`, `@vitest/ui`, `@vitest/coverage-v8`, `@vitest/coverage-istanbul` at the same 5.x |
| `@effect/tsgo` 0.74.1         | Nothing by itself (`effect-tsgo tsc` ships its own compiler); `effect-tsgo patch` needs `typescript` 7                                                                  |
| `@effect/platform-cloudflare` | `@effect/sql-sqlite-do`, `@cloudflare/workers-types ^5.20261121.1` (repo is on 5.20261120.1)                                                                            |

## Workers (workerd): go

**The v4 names.** All from the generated rename map, EFF`/migration/v3-to-v4.md`:

| v3 (`apps/api/src/index.ts`)              | v4                                                                                                 | Source                    |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------- |
| `HttpApiBuilder.api(PsdApi)` (L83)        | `HttpApiBuilder.layer(PsdApi)` from `effect/http-api`                                              | L6925                     |
| `HttpApiBuilder.toWebHandler(...)` (L174) | `HttpRouter.toWebHandler(...)` from `effect/http`; "the handler and dispose lifecycle is retained" | L6941                     |
| `WorkerPlatformLayer` (L69-L74)           | `HttpServer.layerServices` from `effect/http`                                                      | see below                 |
| `Effect.withConfigProvider` (L169)        | `Effect.provideService` with `ConfigProvider.ConfigProvider`                                       | L10517                    |
| `@effect/platform` imports (L10-L16)      | `effect` (FileSystem, Path), `effect/http` (Etag, HttpPlatform), `effect/http-api`                 | L18-L20, L116, L128, L141 |

**`WorkerPlatformLayer` becomes one built-in layer.** `HttpApiBuilder.layer` still requires `Etag.Generator | HttpRouter | FileSystem | HttpPlatform | Path` (EFF`/packages/effect/src/http-api/HttpApiBuilder.ts` L71-L85). `HttpServer.layerServices` provides exactly the four platform ones: `HttpPlatform.layer`, `Path.layer`, `Etag.layerWeak` and `FileSystem.layerNoop({})` (EFF`/packages/effect/src/http/HttpServer.ts` L294-L318). Effect's own serverless example uses it under `HttpRouter.toWebHandler` (EFF`/ai-docs/src/51_http-server/10_basics.ts` L61-L64). One difference: it uses the weak ETag generator, ours is the strong one. The Worker serves no files, so nothing reads it. The four pieces also still exist one by one (`FileSystem.layerNoop`, `Etag.layer`: L6875, L6811).

**A service yielded in a handler body is now a per-request requirement.** This is the one change the rename map does not spell out. Our handlers read services inside the handler (`apps/api/src/handlers/ranking.ts` L56, L68). In v4 that requirement surfaces on the route layer as `HttpRouter.Request<"Requires", X>`, and `Layer.provide` does not discharge it. Measured in the scratch Worker: with `Layer.provide(Layer.succeed(WorkerEnv, env))` the layer type was `Layer<never, never, HttpRouter | Request<"Requires", WorkerEnv>>` and `handler` demanded a second `context` argument (`TS2554`). Three ways out, to be chosen in the spec:

1. `HttpRouter.provideRequest(layer)` (EFF`/packages/effect/src/http/HttpRouter.ts` L1375-L1399): keeps handler bodies as they are. Used in the scratch Worker below.
2. `Layer.provideMerge` at the top, so the service is part of the handler's own output (the signature excludes `A` from the request requirements, same file L1544-L1545).
3. Read the service once when the group is built (`HttpApiBuilder.group(Api, "x", Effect.fn(function* (handlers) { const s = yield* S; ... }))`), which is how Effect's own example does it (EFF`/ai-docs/src/51_http-server/fixtures/server/Users/http.ts` L9-L15).

**Per-request build, as today, works.** `toWebHandler` documents: "On Cloudflare Workers, build the handler at module scope: fibers started inside `fetch` capture that request's async context", with bindings read from `cloudflare:workers` (EFF`/packages/effect/src/http/HttpRouter.ts` L1495-L1504). That is advice for a handler shared across requests. Ours is built from `env` and `ctx` inside `fetch` and disposed in `finally` (`apps/api/src/index.ts` L174-L181), so no fiber outlives its request; the scratch Worker keeps that shape and passed 50 sequential requests. Moving to module scope is a design option, not a need: `import { env } from "cloudflare:workers"` is documented at `https://developers.cloudflare.com/workers/runtime-apis/bindings/`, but `ctx` (which `BackgroundRunnerLive(env, ctx)` takes, L97) has no module-scope equivalent in that page. Unconfirmed: whether a module-scope build is worth it for us.

**Effect tests itself in workerd.** `packages/effect/test/ai/McpServer/Workerd.test.ts` bundles a Worker with esbuild and runs it in Miniflare with `nodejs_compat` (EFF`/packages/effect/test/ai/McpServer/Workerd.test.ts` L9-L36, fixture EFF`/packages/effect/test/ai/McpServer/fixtures/workerd.ts`).

**Scratch proof** (outside the repo; `effect` 4.1.7, `wrangler` 4.165.0, `@cloudflare/vitest-plugin` 1.8.5, `vitest` 4.1.12, `compatibility_date` 2024-09-23 + `nodejs_compat`, the values in `apps/api/wrangler.toml` L3-L4):

```typescript
import { Context, Effect, Layer } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { Api, NotFound, Team } from "./api";

export interface Env {
  readonly GREETING: string;
  readonly CACHE: KVNamespace;
}
export class WorkerEnv extends Context.Service<WorkerEnv, Env>()("WorkerEnv") {}

const TeamsLive = HttpApiBuilder.group(Api, "teams", (handlers) =>
  handlers.handle("getById", ({ params }) =>
    Effect.gen(function* () {
      const env = yield* WorkerEnv;
      if (params.id === 404) return yield* new NotFound({ id: params.id });
      const cached = yield* Effect.promise(() => env.CACHE.get("name"));
      return new Team({
        id: params.id,
        name: cached ?? "A-ploeg",
        greeting: env.GREETING,
      });
    }),
  ),
);

export const buildAppLayer = (env: Env) =>
  HttpApiBuilder.layer(Api).pipe(
    Layer.provide(TeamsLive),
    HttpRouter.provideRequest(Layer.succeed(WorkerEnv, env)),
    Layer.provide(HttpServer.layerServices),
  );

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { handler, dispose } = HttpRouter.toWebHandler(buildAppLayer(env), {
      disableLogger: true,
    });
    try {
      return await handler(request);
    } finally {
      await dispose();
    }
  },
} satisfies ExportedHandler<Env>;
```

Results, run inside workerd through the Vitest plugin: a decoded path param with an env var and a real KV read answered 200; a declared `Schema.TaggedError` with `httpApiStatus: 404` answered 404; an unknown route answered 404; the derived `HttpApiClient.make(Api)` decoded the Worker's answer. 5 of 5 tests passed.

**Bundle size** (`wrangler deploy --dry-run --minify`, nothing deployed):

| Worker                                 | Total upload | gzip       |
| -------------------------------------- | ------------ | ---------- |
| Scratch Worker, Effect 4, one endpoint | 581.76 KiB   | 190.21 KiB |
| `apps/api` today, Effect 3, whole BFF  | 929.61 KiB   | 291.33 KiB |

The limit is 64 MiB uncompressed and 1 second of startup (`https://developers.cloudflare.com/workers/platform/limits/`). Unconfirmed: the migrated BFF's real size and its `startup_time_ms`; only a real `wrangler deploy` or `versions upload` reports the latter.

## `@stability unstable`: go, with a pin

**What it promises.** "`@stability unstable` means an API may receive new features in patch releases and breaking changes in minor releases." `experimental` may break in a patch; `stable` and untagged APIs follow strict semver (EFF`/MIGRATION.md` L46-L51). `http` and `http-api` are on the unstable list, and "moving these modules does not stabilize their APIs" (L65-L69). Every API in the table above is tagged unstable in source, including `FileSystem.layerNoop` and `Path.layer` in the root package (EFF`/packages/effect/src/FileSystem.ts` L860, EFF`/packages/effect/src/Path.ts` L927).

**What that means here.** The whole contract (`packages/api-contract`), the Worker entry point and the web client (`HttpApiClient`) sit on unstable APIs. `effect` is already pinned exactly in all three `package.json` files; keep it that way, and have Renovate hold `effect` minors the way it holds the major today.

**How it gets flagged.** By the Effect language service, which this repo does not run (no `@effect/language-service` or `@effect/tsgo` in any `package.json` or `tsconfig`). So today nothing flags it. If it is added:

- For TypeScript 7 the language service is `@effect/tsgo` (0.74.1, `https://registry.npmjs.org/@effect/tsgo`); the older `@effect/language-service` README says "If you are using TypeScript 7.0 or newer, use `@effect/tsgo` instead" (`https://github.com/Effect-TS/language-service/blob/main/README.md`).
- The rule is `unstableApiUsage`, default severity `warning`, code `TS377136`, Effect v4 only (`https://github.com/Effect-TS/tsgo/blob/main/docs/rules/unstable-api-usage.md`).
- `allowedUnstableApis` permits by module subtree or by `module#export`. "Matching is case-sensitive and respects path segments: `effect/http` does not permit `effect/http-api`" (`https://github.com/Effect-TS/tsgo/blob/main/README.md`, section after the example config).
- Effect's own repo turns the rule off (`"unstableApiUsage": "off"`, EFF`/tsconfig.base.json` L40).

Measured on the scratch Worker with `effect-tsgo tsc --noEmit`: 11 `TS377136` warnings and exit code 1 with the default config; 0 warnings and exit code 0 with this:

```json
{
  "compilerOptions": {
    "plugins": [
      {
        "name": "@effect/language-service",
        "allowedUnstableApis": [
          "effect/http",
          "effect/http-api",
          "effect/testing"
        ]
      }
    ]
  }
}
```

`@effect/tsgo` 0.74.1 lists TypeScript `7.0.2`, `7.1.0-beta` and `7.1.0-dev.20261126.1` as supported, not our `7.0.0-dev.20260707.2`. `effect-tsgo tsc` ran here anyway because it ships its own compiler build. Unconfirmed: `effect-tsgo patch` against `@typescript/native-preview`.

## Next.js 16.4.6: go

Scratch app: `next` 16.4.6, `react` 19.3.0, `effect` 4.1.7, a `ManagedRuntime` behind a `runPromise` like `apps/web/src/lib/effect/runtime.ts`.

- **`next build` passed**, including Next's own type-check; an ISR page (`revalidate = 60`) that reads through the runtime prerendered and served 200.
- **Client bundles stay clean under the existing rule.** A `"use client"` component that loads a Schema decoder with `import()` (the pattern in `apps/web/CLAUDE.md`, "No cast on parsed JSON") put all Effect code in one lazy chunk (176 375 bytes, 59 092 gzip). None of the 7 scripts in the page's first HTML held Effect code. Unconfirmed: how that lazy chunk compares with today's v3 chunk for the same decoders; not measured.
- **`FiberFailure` is gone, so the unwrap in `runPromise` must be rewritten.** The rename map: `Runtime.isFiberFailure` → none, `Runtime.FiberFailureCauseId` → none, "The runner error wrapper was removed" (EFF`/migration/v3-to-v4.md` L13910-L13940); the `Runtime` module keeps only process teardown helpers (EFF`/migration/runtime.md` L81-L88). `squashFiberFailure` in `apps/web/src/lib/effect/classify-bff-failure.ts` L66-L70 will not compile.
- **The rewrite gets simpler.** Measured on Vitest: in v4 `runtime.runPromise` rejects with the thrown value itself (`expect(caught).toBe(boom)` passed, `.digest` intact), and a typed failure rejects with the bare error value. Measured in the scratch app: a page that calls `notFound()` inside `Effect.sync` through a plain `runtime.runPromise`, with no unwrap and no `unstable_rethrow`, answered **404**; its sibling answered 200. So the reason for #3034's unwrap (a wrapper that dropped `.digest`) no longer exists. `isPermanentBffFailure` reads `_tag` off the squashed value and needs the same rewrite.

Not tested: the build-phase `connection()` exit for a transient `SanityReadError` (#3135), `redirect()`, and a Vercel deployment. Nothing in them depends on Effect internals beyond the rejection value covered above.

## Vitest: go, no major forced

- `@effect/vitest` 4.1.7 peers on `vitest >=5.0.0 <6.0.0` (EFF`/packages/vitest/package.json` L54). It is a separate, optional package ("These packages must be bumped ... alongside `effect`" applies only when you use them). The repo does not use it today (map #3936).
- The test tools live in the core package: `effect/testing` holds `TestClock`, `TestConsole`, `TestSchema` (EFF`/packages/effect/src/testing`), and `effect/http-api` holds `HttpApiTest` (EFF`/ai-docs/src/51_http-server/20_testing.ts` L44-L48).
- Measured on `vitest` 4.1.12 with a plain `it()`: a `TestClock.adjust(60_000)` test passed with `Effect.provide(TestClock.layer())`, and the workerd project ran Effect 4 through `@cloudflare/vitest-plugin` 1.8.5. 7 of 7 tests across the `node` and `workers` projects, the same two-project layout as `apps/api/vitest.config.ts`.
- If `@effect/vitest` is wanted later, Vitest 5 is open on the Cloudflare side: `@cloudflare/vitest-plugin` 1.8.5 peers on `vitest ^4.1.0 || ^5.0.0` (`https://registry.npmjs.org/@cloudflare/vitest-plugin/1.8.5`). `@storybook/addon-vitest` 10.6.9 peers on `^4.0.0 || ^5.0.0`; unconfirmed for the repo's 10.6.8. The `@vitest/*` packages peer on the exact Vitest version, so all of them move in one change. `vitest` 5.1.2 is `latest` (`https://registry.npmjs.org/vitest`). Not tested here: this repo's suites on Vitest 5.

## tsgo: go

- The scratch Worker (HttpApi, `Context.Service`, `Schema.Class`, `Schema.TaggedError`, the derived client) type-checks clean with `@typescript/native-preview` 7.0.0-dev.20260707.2 (0.5 s) and with `typescript` 6.0.3, with the compiler options of `apps/api/tsconfig.json`. Both reported the same single error before the per-request fix, so they agree on the v4 types that matter here.
- Effect type-checks itself on the native compiler: `"check": "effect-tsgo tsrs -b tsconfig.json"`, `typescript ^7.0.2` (EFF`/package.json` L20, L81), and its README recommends TypeScript 7.
- A title search of open `Effect-TS/effect` issues for "tsgo", "next.js" and "cloudflare workers" found no bug that touches this stack (two open Workers items are feature requests: #10617, #6752). That is a search result, not proof of absence.
- Unconfirmed: type-check time for the full v4 codebase. One closed issue (#10396) was about check cost in RPC clients, which we do not use.

## `@effect/platform-cloudflare`: not needed

Its README: "Runs Effect Cluster on Cloudflare Durable Objects ... This package is experimental. Its APIs may change in patch releases" (EFF`/packages/platform/cloudflare/README.md` L3-L5). Its modules are cluster, workflow, queue and tracer (EFF`/packages/platform/cloudflare/src`); none is an HTTP server or a platform layer. A fetch-handler Worker needs only `effect/http` (the scratch Worker installs nothing else). Our one Durable Object, `PsdGate`, is a plain class and does not use Effect Cluster.

## Found on the way (not in the question)

- **`HttpApiDecodeError` is renamed and changes kind.** → `HttpApiSchemaError`, which "is a defect unless transformed by schema-error middleware" (EFF`/migration/v3-to-v4.md` L7029). `PERMANENT_BFF_TAGS` in `apps/web/src/lib/effect/classify-bff-failure.ts` L37-L41 lists `HttpApiDecodeError` and `ParseError` by name.
- **`HttpApiError.NotFound` now has a JSON body**; `NotFoundNoContent` keeps the empty 404 (L7033).
- **`Schema.NumberFromString` accepts garbage.** "Unlike v3, `"abc"` decodes to `NaN`, while `""` and whitespace-only strings decode to `0`" (L14842). Measured: `/teams/abc` answered 200 with `"id":"NaN"`. Our path params add `S.int()` (`packages/api-contract/src/api/matches.ts` L14), which rejects `NaN`, but a blank value would decode to `0`.
- **Endpoint definitions change shape**: `setPath(S.Struct({...}))` becomes a `params` option on the endpoint constructor (L7139, L7193), and the client takes `params`/`query` instead of `path`/`urlParams` (L6945).
- **`apps/web/src/app/__tests__/cross-page-consistency.test.ts` L1261** pins `Context.Tag`; the v4 form is `Context.Service` (EFF`/migration/services.md`).

## Method

Three scratch projects under a temp directory, none in this repo, no dependency changed here: a Worker (type-check with tsgo and tsc, Vitest on Node and in workerd, `wrangler deploy --dry-run`), a Next.js app (`next build`, then `next start` for three requests, then stopped), and a shallow clone of `Effect-TS/effect`. npm facts come from `https://registry.npmjs.org/<name>` on 2026-11-30. Note: the ticket names Next.js 16.4.5; `apps/web/package.json` is on 16.4.6, which is what was tested.
