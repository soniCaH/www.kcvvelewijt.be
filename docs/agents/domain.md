# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

**Layout: single-context.** One `GLOSSARY.md` + `docs/adr/` at the repo root. It's a monorepo, but the domain is a single football club — no per-context split, so there is no `GLOSSARY-MAP.md`.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root — this repo's canonical domain glossary. Read it before naming domain concepts.
- **`docs/domain-reference.md`** — the code names, Dutch labels, rules and history behind each glossary term. Read the entry when you touch the code that holds the term.
- **`docs/adr/`** — read ADRs that touch the area you're about to work in.

If any of these files don't exist, **proceed silently**. Don't flag their absence; don't suggest creating them upfront. `/domain-modeling` (reached via `/grill-with-docs` and `/improve-codebase-architecture`) creates them lazily when terms or decisions actually get resolved.

## File structure

```text
/
├── GLOSSARY.md                  ← canonical glossary
├── docs/
│   ├── domain-reference.md      ← code names, rules, history per term
│   └── adr/                     ← decisions that are hard to reverse (0001: the API contract is plain structs; 0002: one SanityService, repositories are query functions; 0003: a page is a loader plus a view)
├── apps/       (web · studio · api)
└── packages/   (api-contract · sanity-schemas · sanity-studio)
```

## Use the glossary's vocabulary

When your output names a domain concept (an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids.

**Adding a term:** the definition goes in `GLOSSARY.md`, in its `**Term**:` format and with no implementation detail. An entry has an `_Avoid_:` line only when a competing word exists. Code names, value lists, rules and history go in a matching `###` section of `docs/domain-reference.md`. A term that only refines a broader one (e.g. **Box** and **Chapter** under Organigram and Pillar, **Ranking** under Ranking Entry) may keep its detail in that parent section instead; the glossary entry then links there. `scripts/check-doc-rules.test.mjs` fails a term with neither a section nor a link to one (R61).

If the concept you need isn't in the glossary yet, that's a signal — either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0007 (...) — but worth reopening because…_
