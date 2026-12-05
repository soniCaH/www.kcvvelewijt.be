# Vercel firewall rules (dashboard rate limit + `vercel.json` Meta deny)

Read this before you change a firewall rule, or add a page that renders on demand from a PSD id. `apps/web/CLAUDE.md` → "Vercel firewall rules (dashboard rate limit + `vercel.json` Meta deny)" points here.

The project is on Vercel **Pro**. Two firewall rules exist, in two places.

1. **`psd-pages-per-ip`, the rate limit — dashboard only** (Project → Firewall → Configure). `vercel.json` cannot hold a rate limit, so nothing in this repo creates, changes or checks it: a fresh project or a deleted rule has none until a human sets it again (#3484).
2. **The Meta deny rule — in `apps/web/vercel.json`** (`routes`, see the last section). It ships with every deploy.

| Setting | Value                                                                                    |
| ------- | ---------------------------------------------------------------------------------------- |
| Name    | `psd-pages-per-ip`                                                                       |
| If      | Request Path → matches regex → `^/(tegenstander\|wedstrijd)/`                            |
| Then    | Rate Limit → Fixed window, **60 s**, **30 requests**, key **IP** → action **Deny** (429) |

Save, then **Publish**. `apps/web/src/app/__tests__/route-rules.test.ts` reads the regex above and fails a page rendered on demand from a PSD id (its own param goes through `parsePsdId`) that sits outside it (R201). `scripts/check-code-rules.test.mjs` runs on a docs-only change too and fails a regex that no longer matches `/tegenstander/` or `/wedstrijd/`. Check it by requesting the **same** real match page 31 times within a minute (same URL = cached, no PSD cost); the last responses are `429`.

**Why these two paths.** `/tegenstander/[clubId]` and `/wedstrijd/[matchId]` are the only pages whose `generateStaticParams` is `[]` over a PSD id: every new valid id renders on demand and costs PSD calls (`/tegenstander` about 4 × (1 + seasons) per club). `parsePsdId` stops junk ids, but a bot walking real-looking integers still mints a fresh render each time — that drains the shared PSD quota and costs billed usage, or pauses the project if spend management is set to pause. Traffic the rule blocks is not billed. Search is not on this rule: the worker limits it (#3468).

**AI Bots managed ruleset: Log** (Project → Firewall → Bot Management, published 2026-10-21, #3620). Log mode records crawler requests and blocks nothing. It runs for 7 days to measure what crawlers cost before any of them is blocked; the numbers go on #3596 and are the baseline for every later crawler ticket. Like the rate-limit rule, it lives in the dashboard only. Change it to anything other than Log only through a #3596 ticket, and update this line in the same change.

## Meta crawlers: deny rule in `vercel.json` (#3949)

`meta-externalagent` and `meta-webindexer` are denied (`403`, `x-vercel-mitigated: deny`) on `/wedstrijd/…`, `/tegenstander/…` and `/ploegen/<team>` with everything under it (`/ploegen/<team>/wedstrijden` too). The `/ploegen` index stays open. Decided 2026-12-01 on #3596: `Disallow: /tegenstander/` alone was ignored (Meta fetched it 325 times in 7 days).

It is one `routes` entry in `apps/web/vercel.json`: `src` is the path regex, `has` matches the `user-agent` header with a regex (case-insensitive), `mitigate.action` is `deny`. Vercel docs: Custom rules → `routes` + `has` + `mitigate`. Proven on a preview deployment on 2026-12-01 (#3949 triage notes); on a preview, deployment protection answers before the rule, so open the deployment's share link first.

**Never match `facebookexternalhit`:** it builds the link-preview card when a supporter shares a page. Googlebot and OAI-SearchBot are not matched either.

`apps/web/src/app/robots.ts` carries the same agents and prefixes as `robots.txt` groups (production only) — the signal next to the block. A test in `apps/web/src/app/robots.test.ts` reads `vercel.json` and fails when the agents or prefixes differ, so change both files together. The rule's `src` must keep the form `/(a|b)/(.+)` and its header value the form `.*(x|y).*`, or that test cannot read it.
