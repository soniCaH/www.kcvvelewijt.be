/**
 * The opponent page's data (#3989, ADR 0003): each flagship senior squad's own
 * head-to-head history against one opponent, reduced to the page's sections.
 * `page.tsx` runs it; a test gives it `SanityService.layerTest` and
 * `BffService.layerTest`.
 *
 * Retrieves one BFF read per squad, never summed together (#2463). Squad
 * selection reuses `selectSeniorTeams` (the same helper the homepage
 * first-team block and `/scheurkalender` already share) instead of a local
 * `age === "A"` test: that local test is what let Reserven (whose Sanity
 * `age` is also `"A"`) leak onto this page once #2414 flipped its
 * `showInNavigation` on. All the aggregation logic itself lives in the pure,
 * unit-tested `buildOpponentPageData` (`./opponent-data.ts`); this function
 * stays thin Effect plumbing: fan out, catch, hand the raw reads over.
 */
import { Effect } from "effect";
import { findTeams } from "@/lib/repositories/team.repository";
import { BffService } from "@/lib/effect/bff-service";
import { parsePsdId } from "@/lib/utils/psd-id";
import { selectSeniorTeams } from "@/lib/utils/first-teams";
import {
  buildOpponentPageData,
  type SquadHistoryResult,
} from "./opponent-data";

export const loadOpponentPage = Effect.fn("loadOpponentPage")(function* (
  clubId: number,
) {
  const bff = yield* BffService;

  const seniorTeams = selectSeniorTeams(yield* findTeams());
  if (seniorTeams.length === 0) return null;

  // Fetch opponent history for each senior squad. A 404 is no history; a
  // refusal by the upstream (a 502 or 503) costs this squad's section only;
  // any other failure propagates.
  //
  // Deliberately not `degradeIfPermanent` (#2782): the catch is per squad
  // inside this bounded-concurrency fan-out (`concurrency: 3`). A genuinely
  // unknown squad/opponent pairing (`HttpNotFound`) already degrades to
  // `history: null` below, and the page only calls `notFound()` once every
  // squad has failed (`buildOpponentPageData` returning `null`). Catching a
  // permanent `BffError` too would fold one squad's contract-decode failure
  // into that same sentinel: it would read as "never played this opponent"
  // instead of a failure, with no signal anything went wrong. At this
  // route's 15-minute ISR window that wrong read is what every visitor sees
  // for the whole window.
  //
  // The ISR fallback this protects (a rejected fan-out throws, and a *cached*
  // route keeps serving its last-good render) only exists once the route has
  // rendered at least once. On a cold render the same throw sends the visitor
  // to the error boundary instead. Staying narrow is the better of two
  // imperfect outcomes, not a guarantee that throwing is free.
  const results = yield* Effect.all(
    seniorTeams.flatMap((team) => {
      // selectSeniorTeams only admits teams carrying a psdId; one that
      // `parsePsdId` rejects (blank, leading zero, junk) is no squad to read.
      const psdId = parsePsdId(team.psdId ?? "");
      if (psdId === null) return [];
      // team.displayName is already the canonical display name
      // (teamDisplayName, resolved by `toTeamNavVM`), taken as-is, never
      // re-derived.
      const squadTeam = { psdId, squadLabel: team.displayName };
      return [
        bff.getOpponentHistory(psdId, clubId).pipe(
          Effect.map((history): SquadHistoryResult => ({
            team: squadTeam,
            history,
          })),
          Effect.catchTag(
            "HttpNotFound",
            (): Effect.Effect<SquadHistoryResult> =>
              Effect.succeed({ team: squadTeam, history: null }),
          ),
          // An upstream refusal (PSD's daily budget spent: a 503, or a 502)
          // costs this squad's section only: one refused B-ploeg read 500'd
          // the whole page while the A-ploeg history was cached. A timeout or
          // a transport failure is not caught: it throws, so ISR keeps the
          // last good render.
          Effect.catchIf(
            (error) => error.upstreamStatus !== undefined,
            (): Effect.Effect<SquadHistoryResult> =>
              Effect.succeed({
                team: squadTeam,
                history: null,
                unavailable: true,
              }),
          ),
        ),
      ];
    }),
    { concurrency: 3 },
  );

  // Nothing loaded and something failed: not a 404 (the club may well
  // exist). Throw, so ISR keeps serving the last good render.
  if (
    results.some((r) => r.unavailable) &&
    !results.some((r) => (r.history?.matches.length ?? 0) > 0)
  ) {
    return yield* Effect.die(
      new Error(`[Opponent] every squad's history failed for ${clubId}`),
    );
  }

  return buildOpponentPageData(clubId, results);
});
