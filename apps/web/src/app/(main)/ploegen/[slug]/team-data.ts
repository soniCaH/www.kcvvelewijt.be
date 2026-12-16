import { cache } from "react";
import { Effect } from "effect";
import { runPromise } from "@/lib/effect/runtime";
import { findTeamBySlug } from "@/lib/repositories/team.repository";

/**
 * Subject read shared by both children of this segment —
 * `(detail)/page.tsx` (`/ploegen/[slug]`) and `wedstrijden/page.tsx`
 * (`/ploegen/[slug]/wedstrijden`) — plus their respective `generateMetadata`
 * exports and this segment's own `layout.tsx` (existence check, #2968). A
 * failed read takes the page down with it via `Effect.orDie` (#2864).
 *
 * Wrapped in React `cache()` so every caller in one request's render pass
 * shares a single `findTeamBySlug`, so layout + generateMetadata + page make
 * one read, not three (only one of the two child segments ever renders per
 * request). The read is untagged: a team publish does not rebuild every
 * `/ploegen/<slug>` (#3483, #3915).
 */
/** The whole read, un-run: what `fetchTeamOrNull` runs and a test runs over
 *  `SanityService.layerTest`. */
export const teamProgram = (slug: string) =>
  // Subject read: the team is the whole page, so a failed read takes it down
  // with it; `null` (no such team) is the only value that gives a 404.
  findTeamBySlug(slug).pipe(Effect.orDie);

export const fetchTeamOrNull = cache(async (slug: string) =>
  runPromise(teamProgram(slug)),
);
