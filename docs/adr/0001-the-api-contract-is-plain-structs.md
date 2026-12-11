# The API contract is plain structs

Status: accepted (#3978, decided in #3942 trap 1, #3943 rule 8 and #3945 step 5).

## Context

The 24 shapes of `packages/api-contract` were `S.Class` schemas. On Effect 4 the server encodes every answer with the contract schema, and a class schema accepts only a real instance. The PSD transforms and the handlers in `apps/api` build plain objects, so an endpoint answered HTTP 500 whenever its answer did not come out of the cache. A warm cache decodes the stored value into an instance and hides the fault, and no test saw it until the Effect 4 spike (#3942) ran every endpoint over an empty cache. #3976 shipped a stopgap, `asContractInstance`, that decoded each answer once more to make an instance, at the cost of a second decode per response.

## Decision

Every shape of the contract is `export const X = S.Struct({ ... })` plus `export type X = typeof X.Type`. A plain object is a valid answer, so a handler returns what it built. The lint rule `kcvv/no-schema-class` of `packages/api-contract` fails any `S.Class`, `S.TaggedClass` or `S.ErrorClass` there. Limit: it matches a direct `S.` or `Schema.` call, so an alias of the factory itself (`const C = S.Class; C<X>("X")`) or a renamed import (`import { Schema as Sch }`, banned by `kcvv/schema-import-alias`) is not seen. `S.TaggedError` stays: an error is a class by design. `handlers/tests/cold-cache.test.ts` in `apps/api` runs all 13 endpoints over an empty KV and proves the answers pass without a helper.

## Why instances were rejected

- A contract shape has no method, no getter and no behaviour; nothing used `instanceof` on one (the one use in the web, the darts signup, only told two decoded shapes apart) and no app code built one with `new`. An instance carried nothing a plain object lacks.
- The cost was a trap: it compiles, passes every test over a warm cache and fails in production.
- `asContractInstance` kept the trap closed only for a handler that remembered to call it, and added a second decode of every answer.
- A decode of a struct returns a plain object, so the web reads the same value the BFF sent.

## Consequences

- New contract fields are `camelCase`; the old `snake_case` keys stay (#4004 guards them).
- A struct decodes to a plain object, so `instanceof` on a contract shape is wrong: read the field you need, or decode with a schema that tells the shapes apart.
