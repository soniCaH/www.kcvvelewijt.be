/**
 * The ranking group — the example of the target shape for a handler group
 * (#3979). Copy this file, not a group that still asks by tag:
 *
 * - the build function reads every service once (`yield*` here and nowhere
 *   else in the file, lint rule `kcvv/no-service-yield-outside-group`);
 * - the handler and its helper use those values, so a refresh handed to the
 *   background runner holds its services and asks for nothing. Those are the
 *   request's services, and the refresh outlives the request (`ctx.waitUntil`
 *   after `dispose()`): a service a group reads must hold no cleanup tied to
 *   the request (no `acquireRelease`, no `addFinalizer`; #3957);
 * - the cache is `TypedKvCacheService.typed(schema)`, and its fetch asks for
 *   nothing by tag (#4011);
 * - time comes from `Clock`, so a test drives it with `TestClock`;
 * - the test goes through `HttpApiTest` over fake services
 *   (`tests/ranking.scenario.ts`).
 */
import { Clock, Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";
import { PsdApi, RankingTableArray } from "@kcvv/api-contract";
import { PsdService } from "../psd/service";
import { shouldServeStale, ResourceNotFoundError } from "../psd/errors";
import {
  HARD_TTL_DEFAULT,
  isNotFoundMarker,
  KvCacheService,
  TTL,
  TypedKvCacheService,
} from "../cache/kv-cache";
import { withErrorMapping } from "./error-mapping";

export const RankingHandlers = HttpApiBuilder.group(
  PsdApi,
  "ranking",
  Effect.fn(function* (handlers) {
    const psd = yield* PsdService;
    const kv = yield* KvCacheService;
    const rankingCache = (yield* TypedKvCacheService).typed(RankingTableArray);

    const getRanking = (teamId: number) => {
      const cacheKey = `ranking:team:${teamId}`;
      // "No table" is an answer, not a failure — remember it (#3059). Raised
      // inside the cache, it was never stored, so every team without a table
      // (onderbouw/middenbouw, U19) reached PSD on every read; once the daily
      // quota ran out those reads 503'd and took their pages down while every
      // team with a table kept serving its cached copy.
      //
      // A key of its own, never `[]` in `cacheKey`: a table that is already
      // cached must survive a refresh that briefly answers empty or 404, so
      // the note is written only when `cacheKey` holds nothing. A PSD 404
      // lands here too: both already left this handler as the same 404. Cost:
      // a youth table that gets published shows up to one `TTL.RANKING` later,
      // and a glitch on a cold key (no read for the 7-day hard TTL) hides a
      // real table as long. Accepted: fewer PSD calls is the whole point.
      const noTableKey = `ranking:none:team:${teamId}`;
      const noTable = new ResourceNotFoundError({
        message: "No ranking data found",
        resourceType: "ranking",
        resourceId: teamId,
      });

      const fetchRanking = Effect.gen(function* () {
        const tables = yield* psd.getRanking(teamId);
        if (tables.length === 0) return yield* noTable;
        return tables;
      });

      // The note holds when it was written and stays in KV for the 7-day hard
      // TTL, like any cached value: fresh for `TTL.RANKING`, stale after. A
      // stale note sends the read back to PSD, but if PSD is down it still
      // answers — "stale is the floor" (#2321) — so an expired note on a day
      // the quota is spent cannot take the page down again.
      return Effect.gen(function* () {
        const notedAt = Number((yield* kv.get(noTableKey)) ?? NaN);
        if ((yield* Clock.currentTimeMillis) - notedAt < TTL.RANKING * 1000)
          return yield* noTable;
        return yield* rankingCache
          .getOrFetch(cacheKey, fetchRanking, TTL.RANKING, undefined, {
            shouldServeStale,
          })
          .pipe(
            Effect.tapErrorTag("ResourceNotFound", () =>
              Effect.gen(function* () {
                const table = yield* kv.get(cacheKey);
                // The not-found marker (#3468) is not a table either.
                if (table !== null && !isNotFoundMarker(table)) return;
                const now = yield* Clock.currentTimeMillis;
                yield* kv.set(noTableKey, String(now), HARD_TTL_DEFAULT);
              }),
            ),
            Effect.catchIf(
              (error) => !Number.isNaN(notedAt) && shouldServeStale(error),
              () => Effect.fail(noTable),
            ),
          );
      });
    };

    return handlers.handle("getRanking", ({ params: { teamId } }) =>
      withErrorMapping(getRanking(teamId)),
    );
  }),
);
