/**
 * The opponent group, in the target shape (#3983; the model is
 * `handlers/ranking.ts`): the build function reads the services once, the
 * handler uses those values, the cache is `TypedKvCacheService.typed(schema)`
 * and time comes from `Clock`. The test goes through `HttpApiTest`
 * (`tests/opponent.scenario.ts`).
 */
import { Clock, Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";
import { PsdApi, OpponentHistory } from "@kcvv/api-contract";
import { PsdService, isPartialFanout } from "../psd/service";
import { shouldServeStale } from "../psd/errors";
import { TTL, TypedKvCacheService } from "../cache/kv-cache";
import { withErrorMapping } from "./error-mapping";
import { CACHE_VERSION, hasValidKickoff, isPastInPlay } from "./matches";
import { kickoffMs } from "../psd/wall-clock";

const HOUR_MS = 60 * 60 * 1000;

/**
 * Soft cache TTL (seconds) for one squad's history against one opponent.
 *
 * The flat 7-day TTL pinned a pre-kickoff snapshot: Erpe-Mere's page still
 * showed the 18 Oct match as "Gepland" the morning after a 0–5 loss
 * (2026-10-19). While a match is past kickoff + 2 h (`IN_PLAY_MS`, #3669) but
 * still "scheduled" (PSD has no score yet), refresh at matchday cadence for
 * 48 h, like `teamMatchesTtl`; then daily until the 7-day TTL. While it is in
 * play (kickoff to kickoff + 2 h) it counts as neither: nothing to fetch. A
 * refresh is a whole season fan-out, so a match PSD never scores must not cost
 * one every 15 min for a week, yet a page nobody opened for two days still
 * catches its result.
 */
export const opponentHistoryTtl = (
  history: OpponentHistory,
  now: number,
): number => {
  const pendingFor = history.matches
    .filter((m) => m.status === "scheduled" && hasValidKickoff(m))
    .map((m) => kickoffMs(m.date))
    .filter((kickoff) => isPastInPlay(kickoff, now))
    .map((kickoff) => now - kickoff);
  if (pendingFor.some((ms) => ms < 48 * HOUR_MS)) {
    return TTL.MATCH_DETAIL_MATCHDAY;
  }
  if (pendingFor.some((ms) => ms < TTL.OPPONENT_HISTORY * 1000)) {
    return TTL.MATCHES_TEAM;
  }
  return TTL.OPPONENT_HISTORY;
};

export const OpponentHandlers = HttpApiBuilder.group(
  PsdApi,
  "opponent",
  Effect.fn(function* (handlers) {
    const psd = yield* PsdService;
    const opponentHistoryCache = (yield* TypedKvCacheService).typed(
      OpponentHistory,
    );

    const getOpponentHistory = (teamId: number, clubId: number) =>
      Effect.gen(function* () {
        // Read once, before the cache: the soft TTL and `refreshInline` below
        // both judge the cached history against this instant.
        const now = yield* Clock.currentTimeMillis;
        // #2491: `transformPsdGame` gained a `venue` field — see the matching
        // `CACHE_VERSION` comment in `handlers/matches.ts`. A cached pre-#2491
        // entry under the old key would keep every opponent-history match venue-
        // less for up to `TTL.OPPONENT_HISTORY * 2` (the stale-serve window) after
        // this deploys. Versioned with every match cache key — see
        // `CACHE_VERSION` in `handlers/matches.ts`.
        return yield* opponentHistoryCache.getOrFetch(
          `opponent:team:${CACHE_VERSION}:${teamId}:club:${clubId}`,
          psd.getOpponentHistory(teamId, clubId),
          (history) => opponentHistoryTtl(history, now),
          TTL.OPPONENT_HISTORY * 2,
          {
            shouldServeStale,
            isPartial: isPartialFanout,
            // A stale copy with a played match still "Gepland" is the wrong
            // answer, and ISR would freeze it into the page for 15 min: fetch now.
            refreshInline: (history) =>
              opponentHistoryTtl(history, now) !== TTL.OPPONENT_HISTORY,
          },
        );
      });

    return handlers.handle(
      "getOpponentHistory",
      ({ params: { teamId, clubId } }) =>
        withErrorMapping(getOpponentHistory(teamId, clubId)),
    );
  }),
);
