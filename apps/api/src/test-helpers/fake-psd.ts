import { Effect } from "effect";
import type { PsdServiceInterface } from "../psd/service";

const notNeeded = (method: string) => () =>
  Effect.die(`PsdService.${method} is not needed in this test`);

/**
 * A `PsdService` for a handler-group test: `answers` holds the methods the
 * test cares about, every other method dies with its name, so a read the test
 * did not plan for fails loudly.
 */
export const fakePsd = (
  answers: Partial<PsdServiceInterface> = {},
): PsdServiceInterface => ({
  getTeamMatches: notNeeded("getTeamMatches"),
  getNextMatches: notNeeded("getNextMatches"),
  getMatchesWindow: notNeeded("getMatchesWindow"),
  getUpcomingMatches: notNeeded("getUpcomingMatches"),
  getMatchDetail: notNeeded("getMatchDetail"),
  getRanking: notNeeded("getRanking"),
  getOpponentHistory: notNeeded("getOpponentHistory"),
  getPlayerStats: notNeeded("getPlayerStats"),
  getCurrentSeasonId: notNeeded("getCurrentSeasonId"),
  ...answers,
});
