/**
 * The team's full fixture list (#3990, ADR 0003): the team (read by the page,
 * shared with the layout and `generateMetadata` through `fetchTeamOrNull`) and
 * its matches. `page.tsx` runs it; a test gives it `BffService.layerTest`.
 */
import { Effect } from "effect";
import { BffService } from "@/lib/effect/bff-service";
import type { TeamDetailVM } from "@/lib/repositories/team.repository";
import { transformMatchToSchedule } from "@/lib/utils/match-schedule";
import type { ScheduleRow } from "@/lib/utils/match-schedule.types";
import { parsePsdId } from "@/lib/utils/psd-id";

export interface TeamMatchesPageData {
  readonly team: TeamDetailVM;
  /** The team's strict PSD id (`parsePsdId`), or `null` when it has none. */
  readonly psdTeamId: number | null;
  readonly matches: ScheduleRow[];
  /** One clock read for the whole render, for the "next match" highlight. */
  readonly now: Date;
}

export const loadTeamMatchesPage = Effect.fn("loadTeamMatchesPage")(function* (
  team: TeamDetailVM,
) {
  const psdTeamId = team.psdId ? parsePsdId(team.psdId) : null;
  const bff = yield* BffService;

  // No `catchTag` at all (#3041), and none of `degradeIfPermanent`'s
  // split either: `team` above already resolved from Sanity,
  // so every permanent failure on THIS read — a permanent `BffError`
  // and `HttpNotFound` alike — means only the
  // matches read failed, not the team. Calling `notFound()` for any of
  // them renders "Pagina niet gevonden" for a team whose lookup just
  // succeeded, and under that team's own indexable metadata, since
  // `generateMetadata` resolves the same subject separately.
  //
  // `HttpNotFound` used to be the one exception. It cannot mean what
  // `classify-bff-failure.ts` documents it to mean here — a stale
  // `psdId` in Sanity — because `getMatches` is a LIST read: PSD answers
  // an unknown team id with `200 []`, which decodes cleanly, and only
  // `/games/{id}/info` opts into `emptyBodyIsNotFound`.
  //
  // It had a second producer that DID deserve degrading: `getTeamMatches`
  // opens on `getCurrentSeason()`, whose "No active season found"
  // `ResourceNotFoundError` maps to the same `HttpNotFound`. That is a
  // season gap, not a failure — the team really has no fixtures. It is
  // answered as `[]` at the only layer that can tell the two apart, the
  // BFF (`apps/api/src/psd/service.ts`, #3041), so it never arrives here
  // as an error at all.
  //
  // What reaches this read as `HttpNotFound` is therefore PSD 404-ing the
  // endpoint itself — an outage. Degrading THAT to `[]` would print "Nog
  // geen wedstrijden gepland" for a team with a full fixture list, so the
  // absence is left to the error boundary to report honestly.
  const rawMatches = psdTeamId === null ? [] : yield* bff.getMatches(psdTeamId);

  return {
    team,
    psdTeamId,
    matches: rawMatches.map(transformMatchToSchedule),
    now: new Date(),
  } satisfies TeamMatchesPageData;
});
