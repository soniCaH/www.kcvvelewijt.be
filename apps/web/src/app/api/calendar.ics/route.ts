import { NextRequest, NextResponse } from "next/server";
import { Effect } from "effect";
import { unstable_cache } from "next/cache";
import { draftMode } from "next/headers";
import { runPromise } from "@/lib/effect/runtime";
import {
  findUpcomingEventFeed,
  type EventListItemVM,
} from "@/lib/repositories/event.repository";
import type { Match } from "@kcvv/api-contract";
import {
  CALENDAR_EVENTS_PARAM,
  CALENDAR_EVENTS_PARAM_VALUE,
} from "@/lib/utils/ical";
import {
  CACHE_MAX_AGE,
  calendarCacheControl,
  composeCalendar,
  emptyWhenFailed,
  orNullWhenFailed,
  parseSide,
  planMatchesRead,
  readMatches,
  readSelectableTeamIds,
} from "./loader";

export const runtime = "nodejs";

const fetchSelectableTeamIds = () =>
  runPromise(
    // Section read: the feed still works without the known-team filter.
    readSelectableTeamIds().pipe(Effect.orDie),
  );

/**
 * Fixtures, cached under a matches-only key (`normalizeCacheKey`, no longer
 * events-aware — #2711 round 2). `events` never changes which teams/sides are
 * in scope, so this cache is shared by an `events=1` and an `events=0`
 * request for the same `teamIds`/`side` instead of duplicating the PSD
 * fan-out per flag value. Built fresh per request because the key itself is
 * request-dependent (`teamIds`/`side`); `unstable_cache` still dedupes across
 * requests that land on the same key, same as pre-#2704.
 */
const fetchMatches = (
  teamIds: readonly number[] | null,
  cacheKey: string,
): Promise<readonly Match[]> => {
  return unstable_cache(
    () =>
      // Subject read: this cached function's whole return value is the matches
      // feed, and `unstable_cache` must never commit a degraded body (see
      // `fetchUpcomingEventsCached`'s doc below for the same rule) — the route's
      // own outer `try/catch` in `GET` turns an unhandled failure into a 500
      // (#2864).
      runPromise(readMatches(teamIds).pipe(Effect.orDie)),
    [cacheKey],
    { revalidate: CACHE_MAX_AGE },
  )();
};

/**
 * Club activities (#2704) — the same merged feed `/kalender` renders
 * (`findUpcomingEventFeed()`), upcoming-only by construction
 * (its GROQ filters, not a re-filter here).
 *
 * Cached under its own fixed key, decoupled from `teamIds`/`side` (#2711
 * review) — the flag is club-wide, so every distinct team selection a
 * subscriber can make would otherwise re-run this same two-query Sanity read
 * on its own 15-minute cycle.
 *
 * Deliberately *not* degraded inside this cached callback: `unstable_cache`
 * only overwrites its entry when the wrapped function resolves, so letting a
 * Sanity failure throw here means Next never caches it — the existing
 * last-good value (or nothing, if there isn't one yet) survives, matching
 * this repo's ISR rule ("caught ⇒ CACHED, throw ⇒ last-good", see root
 * CLAUDE.md's Effect & Server Component Patterns). `emptyWhenFailed` degrades
 * to `[]`, but only for its own return value — since #2711 round 2
 * removed the combined-body cache entirely (this function's own `ical:events`
 * entry is the *only* cache either read touches), that degrade can no longer
 * reach any cache at all, at any layer.
 */
const fetchUpcomingEventsCached = unstable_cache(
  (): Promise<EventListItemVM[]> =>
    runPromise(
      findUpcomingEventFeed().pipe(
        // `unstable_cache` must never commit a degraded body: a failure
        // rejects this callback, so Next keeps the last good entry.
        Effect.orDie,
      ),
    ),
  ["ical:events"],
  { revalidate: CACHE_MAX_AGE },
);

export const GET = async (request: NextRequest) => {
  const searchParams = request.nextUrl.searchParams;
  const side = parseSide(searchParams.get("side"));
  // Resolved once, here, from the `events=1` query flag. `composeCalendar`
  // turns it into the feed variant (NAME/X-WR-CALDESC and the download
  // filename) and nothing re-derives it (#2717). It also decides whether to
  // fetch the activities feed over the network at all, so the flag being off
  // skips the Sanity read entirely.
  const includeEvents =
    searchParams.get(CALENDAR_EVENTS_PARAM) === CALENDAR_EVENTS_PARAM_VALUE;

  try {
    // Outside the matches cache on purpose (#3486): the key is built from
    // this list, so it must be resolved before the cache is looked up.
    // Both team reads are revalidating Sanity fetches, not fresh reads, and a
    // failure only drops the known-team filter.
    const known = await orNullWhenFailed(fetchSelectableTeamIds);
    const { teamIds, cacheKey } = planMatchesRead(
      searchParams.get("teamIds"),
      side,
      known,
    );
    // Neither read's own cache can ever hold a degraded body: the matches
    // cache never sees a failure caught inside it (a Sanity/PSD blip on the
    // *events* side never reaches this fetch at all), and the events read's
    // own cache only ever stores a resolved value (see its doc). Composing
    // them into the final ICS string happens per request, uncached — cheap
    // string building over a few hundred matches, next to the I/O it
    // replaces (#2711 round 2).
    const [matches, events] = await Promise.all([
      fetchMatches(teamIds, cacheKey),
      includeEvents
        ? emptyWhenFailed(fetchUpcomingEventsCached)
        : Promise.resolve<EventListItemVM[]>([]),
    ]);

    const { body, filename } = composeCalendar(
      matches,
      events,
      includeEvents,
      side,
    );
    // The events read returned unpublished changes in preview mode, so the
    // feed must never reach a shared cache then (#3619).
    const preview = (await draftMode()).isEnabled;

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": calendarCacheControl(preview),
      },
    });
  } catch (error) {
    console.error("[Calendar API] Error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
};
