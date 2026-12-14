# api-contract Package

Shared Effect 4 Schema types and HttpApi definition (`effect/http-api`, no `@effect/platform`) consumed by both `apps/web` and `apps/api` (Cloudflare Worker BFF).

## Structure

```text
src/
├── schemas/
│   ├── common.ts       ← DateFromStringOrDate, PathId (a digits-only path id)
│   ├── http-errors.ts  ← HttpServiceUnavailable, HttpBadGateway, HttpNotFound, HttpBadRequest, HttpTooManyRequests (429, #3468)
│   ├── match.ts        ← Match, MatchDetail, MatchTeam, MatchStatus, MatchLineup, MatchLineupPlayer, MatchEvent, CardType
│   ├── opponent.ts     ← OpponentHistory, OpponentInfo, OpponentSummary
│   ├── ranking.ts      ← RankingEntry, RankingArray, RankingTable, RankingTableArray
│   ├── related.ts      ← RelatedItem
│   ├── search.ts       ← SearchRequest, SearchResponse, TeamGuessRequest, TeamGuessResponse (#3559)
│   ├── forms.ts        ← MembershipRequest, MembershipResponse, EmailAddress
│   ├── darts.ts        ← DartsSignupRequest, DartsSignupResponse, DartsSpotsResponse, DARTS_TEAM_LIMIT (#3812)
│   └── index.ts        ← barrel
├── api/
│   ├── matches.ts      ← MatchesApi HttpApiGroup
│   ├── ranking.ts      ← RankingApi HttpApiGroup
│   ├── opponent.ts     ← OpponentApi HttpApiGroup
│   ├── related.ts      ← RelatedApi HttpApiGroup
│   ├── search.ts       ← SearchApi HttpApiGroup (`/search`, `/search/team-guess`)
│   ├── forms.ts        ← FormsApi HttpApiGroup
│   └── index.ts        ← PsdApi root export + BFF_KEY_HEADER (`x-kcvv-bff-key`, #3485) + CLIENT_IP_HEADER (`x-kcvv-client-ip`, #3468)
├── darts-facts.ts      ← `dartsFacts` (`darts.json`, the EK Darts date, hours, price and account, #3985), isDartsSignupClosed, dartsPriceAmount — plain functions over it, not schemas (#3812); `DARTS_VIDEO_ANCHOR`, the id of the format video's section on /darts that mail 2 links to (#4145)
├── organigram.ts       ← YOUTH_COORDINATOR_ROLE_CODES, TVJO_ROLE_CODE (#3420) — plain constants, not schemas
├── wire.test.ts        ← the BFF seam: every schema round-trips encode → JSON → decode (`S.toCodecJson`, the codec HttpApi puts on the wire)
└── index.ts            ← re-exports everything
```

## Rules

- All schemas use Effect Schema (`import { Schema as S } from "effect"`, no other alias and no other schema library: lint rule `kcvv/schema-import-alias`, #3977)
- No `S.Unknown` — every field must be typed (lint rule `kcvv/no-schema-unknown`; the `S.Array(S.Unknown)` wrapper that decodes items one by one is the one use, in `apps/api`)
- **Contract fields are `camelCase`** — lint rule `kcvv/no-snake-case-key` (`eslint.config.mjs`, R107, #4004) fails a key with an `_` run between letters or digits (`home_team`, `home__team`; `_tag` and a computed `[key]` pass) inside an `S.Struct`, an `S.TaggedStruct`, the fields of an `S.TaggedError<E>()("E", { ... })` or `S.TaggedClass`, and a `const` field bag that is named `<Name>Fields` or holds an `S.*` value. The object may sit behind `as const` / `satisfies`. Limit: a spread is not followed, so a bag in another file, built by a function, or with another name and only plain-identifier values is not found: name a bag `<Name>Fields`. The 16 snake_case keys of `schemas/match.ts` and `schemas/ranking.ts` are a guarded list in `eslint-suppressions.json`: a rename is a wire change with a cache-version bump, so it is never part of another change. Never add a key to the list; `eslint . --prune-suppressions` removes a renamed one.
- **No `let`** — lint rule `kcvv/no-let` (`eslint.config.mjs`, #3717), tests included. A `let` + `try/catch` becomes a helper that returns; a counter becomes `reduce`/`map`; shared state in a test is a `const` holder object.
- **No nested ternary** — lint rule `no-nested-ternary` (`eslint.config.mjs`, #3855), tests included. A multi-way choice becomes a small arrow helper whose `switch`/`if` chain returns, or a lookup object when every branch is a plain value; a single ternary inside a branch may stay.
- **Arrow functions only** — lint (`eslint.config.mjs`, #3866, rule #3865) fails every `function` declaration, tests included, `export default function` too (core `func-style: ["error", "expression"]` plus a `kcvv/no-default-function` selector). It does not check function expressions such as `const f = function () {}`. A helper is `const name = () => …` and goes above its first use at module load (a `const` has no hoisting; a break shows at runtime, not in type-check). A generator is `const name = function* () { … }`; `Effect.gen(function* () { … })` is an expression and passes. Class and object methods are not declarations.
- **Numbers are `S.Finite`, never `S.Number`.** JSON has no `NaN` or `Infinity`: a plain `JSON.stringify` sends both as `null` (Effect 4's `S.toCodecJson`, the wire codec, sends them as strings, but a reader that does not use the contract sees `null`), and then the decode on the other side fails. A path id is `PathId` (`schemas/common.ts`: digits only, then `S.NumberFromString`, then a whole number), a query id `S.NumberFromString.pipe(S.check(S.isInt()))`. Effect 4's `S.NumberFromString` reads `""` and `" "` as `0` and `"1e3"` as 1000, so a bare one would let `/matches/%20` reach the handler as team 0. `/match/NaN/detail` gets a 400 and never reaches PSD. `src/wire.test.ts` enforces both rules; red there means the wire is wrong, so fix the schema, not the test.
- **This package declares errors, never services.** Every error of ours is an `S.TaggedError` class (lint rule `kcvv/no-own-error-class` bans `extends Error` and `Data.TaggedError`), and the service-shape bans of #3977 run here too (`.claude/skills/kcvv-stack/SKILL.md` → "The Effect Shape"). The package has no `eslint-suppressions.json`: it had no old site.
- Schemas here are the single source of truth. `apps/web/src/lib/effect/match.schema.ts` holds re-exports only; never add a schema there.
- HttpApi groups live in `src/api/`, schemas in `src/schemas/` (lint rule `kcvv/http-api-group-in-api-folder`: `HttpApiGroup.make` outside `src/api/` fails)
- Export everything from `src/index.ts`
- No `.js` extensions in imports — `moduleResolution: "bundler"` is used (compatible with Next.js/Turbopack and Wrangler/esbuild); lint rule `kcvv/no-js-extension-import`
- After adding/changing schemas, run `pnpm --filter @kcvv/api-contract build` so apps/web picks up updated `.d.ts` files
- **An HTTP error's status must be attached as `{ httpApiStatus: N }`, never a bare `{ status: N }`** (lint rule `kcvv/no-bare-status-third-arg`; `src/schemas/http-errors.test.ts` reads the status `HttpApi.reflect` resolves for every exported error class, and fails on a class it has no row for, ledger row R177). `S.TaggedError<X>()(tag, fields, { httpApiStatus: N })` is what Effect 4's `effect/http-api` reads (`HttpApiSchema.status(N)` is the same for a schema that is not a class). `{ status: N }` type-checks — it is a valid plain schema annotation — but nothing reads it, and the error serves (and decodes) as the default 500 whatever number sits next to it. This is the #2440 bug, and the Effect 3 spelling (`HttpApiSchema.annotations({ status })`) fails the same way after the move to Effect 4. `tsc` cannot catch it: `src/schemas/http-errors.test.ts` reads the status HttpApi resolves for each error class off `HttpApi.reflect(PsdApi)`; add a row there for any new error class.
- **An endpoint is one options object**: `HttpApiEndpoint.get("name", "/path/:id", { params, query, payload, success, error })` (Effect 3 chained `.setPath().addSuccess().addError()`). A handler reads `({ params, query, payload })`.
- **A date that arrives as a string is `S.DateFromString`**; `S.Date` is "already a `Date`" in Effect 4 (`DateFromStringOrDate` is the union of the two).
- **A contract shape is `S.Struct` plus a type of the same name, never `S.Class`, `S.TaggedClass` or `S.ErrorClass`** (`export const X = S.Struct({ ... }); export type X = typeof X.Type;`; lint rule `kcvv/no-schema-class`, ledger row R227, [ADR 0001](../../docs/adr/0001-the-api-contract-is-plain-structs.md): a class schema refuses a plain answer with an HTTP 500 on a cold cache). A decode returns a plain object too: never `instanceof` a contract shape. `S.TaggedError` classes stay (errors).
