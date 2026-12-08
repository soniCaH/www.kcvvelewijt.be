# A page is a loader Effect plus a plain view

Status: accepted (#3981, decided in #3940 and #3944 rules 2 and 6).

## Context

A page's `page.tsx` read Sanity, mapped the rows, chose how each failure resolves and rendered the markup, all in one async Server Component. A test of that file had to render an async component and mock the modules it read from, so the mapping, the sort and the markup were only tested through mocks of our own code.

## Decision

A route folder holds three files:

- **`loader.ts`**: one `Effect.fn` that returns the page's data. It calls query functions (ADR 0002) and maps their rows to the view's props. It has no JSX.
- **`view.tsx`**: a plain component that takes that data as props. It reads nothing and runs no Effect.
- **`page.tsx`**: metadata, `revalidate`, and one `runPromise` of the loader, with the failure resolved at the call site (`degradeSection` for a section, `Effect.orDie` with its reason for the subject; `apps/web/CLAUDE.md`). Then it renders the view.

`apps/web/src/app/(landing)/sponsors/` is the example to copy.

Tests follow the files: the loader test provides `SanityService.layerTest` rows and runs the real mapper (`loader.test.ts`); the view test renders plain data (`view.test.tsx`); E2E covers `page.tsx` (`test/e2e/routes.spec.ts`).

## Why

- The loader is the whole data story of the page, and it is tested over the same seam production uses: no `vi.mock` of our own modules.
- The view is a pure function of its props, so its test and its stories need no data layer.
- `page.tsx` is too thin to hold a bug a unit test would find, so E2E is enough for it.

## Consequences

- A loader's error channel says which reads can fail; `page.tsx` resolves each one on purpose.
- Pages move to this shape one slice at a time; until then both shapes exist.
