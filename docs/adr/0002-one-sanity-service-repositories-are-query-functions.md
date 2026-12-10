# One SanityService; repositories are query functions

Status: accepted (#3981, decided in #3940, #3943 rule 7 and #3945 step 5).

## Context

Every web repository was a `Context.Service` tag with a `*Live` layer. Each method called `fetchGroq`, which built nothing: it read the module-scope `sanityClient` (`lib/sanity/client.ts` decoded the Sanity env at import) and decided preview mode on every call. So the tag wrapped a module that already owned the real dependency. A test could not swap Sanity: it had to `vi.mock` the client module or the repository module, and 17 test files did. The repository tag also forwarded calls one to one, which the deletion test calls a pass-through: removing it moves no complexity into a caller.

## Decision

- **`SanityService`** (`apps/web/src/lib/sanity/sanity-service.ts`, id `@kcvv/web/SanityService`) is the one authority over Sanity reads. It owns the clients, the read token and the preview decision. Its `layer` builds the clients when the app runs (`makeSanityClients()` reads the env when called, not at import). Its one method is `query(groq, params?, cache?)`; the result type comes from Sanity typegen (`SanityQueries`), so a caller writes no result type.
- **A repository is a module of plain query functions** that require `SanityService`: `export const findSponsors = Effect.fn("findSponsors")(function* () { const sanity = yield* SanityService; ... })`. No tag, no layer. `apps/web/src/lib/repositories/sponsor.repository.ts` is the example.
- **A test provides `SanityService.layerTest(rows)`**: a map from query to rows (or to a handler that sees the params and cache options). The rows are typed by typegen, so a row of the wrong shape fails `type-check`. A query with no answer dies with a message that names it. No test mocks one of our own modules to reach Sanity.
- `fetchGroq` is gone (#3996). Every content read calls `SanityService.query`; the one exception is the preview-secret check in `/api/preview/enable` (`apps/web/src/app/api/preview/enable/route.ts`), because `validatePreviewUrl` from `@sanity/preview-url-secret` takes a client.
- `SanityReadError` is a `Schema.TaggedError` in the service's file.

## Why a tag per repository was rejected

- A repository has one production implementation and no second one that a caller selects. Its seam was hypothetical; the real variation (published, preview, a test) sits at Sanity.
- A tag per repository makes every page list every repository in its requirements, and makes every test build a fake per repository. One service makes it one fake: the rows.
- The query functions stay deep enough on their own: each one owns its GROQ, its cache tags and its mapping, and its test runs the real query function over `layerTest`.

## Consequences

- `runtime.ts`'s `AppLayer` merges exactly two layers, `SanityService.layer` and `BffService.layer`; a page that calls a query function needs nothing more.
- Only the preview endpoint calls `makeSanityClients()` directly; it stays on published data. The sitemap reads through `SanityService` since #3995 (`apps/web/src/lib/repositories/sitemap.repository.ts`).
- `cross-page-consistency.test.ts` rule 10 accepts the query-function shape only: a repository file that holds a tag fails the file load (#3996).
