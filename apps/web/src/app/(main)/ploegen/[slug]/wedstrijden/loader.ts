/**
 * The team's full fixture list (#3990, ADR 0003): the team (read by the page,
 * shared with the layout and `generateMetadata` through `fetchTeamOrNull`) and
 * its matches. `page.tsx` runs it; a test gives it `BffService.layerTest`.
 */
import { Clock, Effect } from "effect";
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

  // No classification at all (#3041): the team already resolved from Sanity, so
  // any failure here is the matches read alone, and a 404 page for a team that
  // exists is worse than the error boundary. `HttpNotFound` is a PSD outage on a
  // list read (an unknown team id is `200 []`; a season gap is `[]` from the
  // BFF), and `[]` would print "Nog geen wedstrijden" for a full fixture list.
  const rawMatches = psdTeamId === null ? [] : yield* bff.getMatches(psdTeamId);

  return {
    team,
    psdTeamId,
    matches: rawMatches.map(transformMatchToSchedule),
    now: new Date(yield* Clock.currentTimeMillis),
  } satisfies TeamMatchesPageData;
});
