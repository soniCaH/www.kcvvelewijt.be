/**
 * The calendar feed's data (#4126, ADR 0003): which team ids a request may
 * select, the matches read for them, and the ICS body. `route.ts` runs the
 * reads and wraps them in `unstable_cache`, and keeps the HTTP shape; a test
 * gives these `SanityService.layerTest` and `BffService.layerTest`.
 */
import { Effect } from "effect";
import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import type { Match } from "@kcvv/api-contract";
import { BffService, BFF_FAN_OUT_CONCURRENCY } from "@/lib/effect/bff-service";
import {
  findUpcomingEventFeed,
  type EventListItemVM,
} from "@/lib/repositories/event.repository";
import {
  findHiddenPsdIds,
  findTeams,
} from "@/lib/repositories/team.repository";
import {
  buildIcalFeed,
  getFeedVariantMeta,
  normalizeCacheKey,
  resolveFeedVariant,
  type MatchSide,
} from "@/lib/utils/ical";
import { parsePsdId } from "@/lib/utils/psd-id";

// 15 min — this feed is built from live PSD match data (bff.getMatches), so its
// cache (unstable_cache revalidate + Cache-Control) is aligned to the BFF
// freshness window rather than holding fixtures for 12h.
export const CACHE_MAX_AGE = 900;
export const MAX_TEAM_IDS = 20;

export const parseSide = (raw: string | null): MatchSide => {
  if (raw === "home" || raw === "away") return raw;
  return "all";
};

/** The feed is public for `CACHE_MAX_AGE`, except in preview mode, which read unpublished changes (#3619). */
export const calendarCacheControl = (preview: boolean): string =>
  preview
    ? "private, no-store"
    : `max-age=${CACHE_MAX_AGE}, s-maxage=${CACHE_MAX_AGE}`;

/** Sanity `psdId`s → numbers by the same strict rule as a request's `teamIds` (#3486). */
const toPsdIds = (psdIds: readonly (string | null)[]): number[] =>
  psdIds
    .map((psdId) => (psdId == null ? null : parsePsdId(psdId)))
    .filter((id) => id !== null);

/** Every shown team's `psdId`, in Sanity order — the all-teams feed. */
const readKnownTeamIds = Effect.fn("readKnownTeamIds")(function* () {
  const teams = yield* findTeams();
  return toPsdIds(teams.map((t) => t.psdId));
});

export interface SelectableTeamIds {
  readonly shown: readonly number[];
  readonly hidden: readonly number[];
}

/**
 * The ids `teamIds` may select: every shown team's, plus every hidden team's
 * (`showInNavigation: false`). Only `shown` ever makes the all-teams feed, so
 * a hidden team is served only when its id is named (#3898).
 */
export const readSelectableTeamIds = Effect.fn("readSelectableTeamIds")(
  function* () {
    const [shown, hidden] = yield* Effect.all(
      [readKnownTeamIds(), findHiddenPsdIds()],
      { concurrency: "unbounded" },
    );
    return { shown, hidden: toPsdIds(hidden) } satisfies SelectableTeamIds;
  },
);

/**
 * `read`, or `null` when it fails: a failed team read must not take down a
 * feed whose matches are already cached. The caller then keys on the strict
 * ids alone, and the all-teams feed reads the shown list only on a miss, so a
 * failed read never adds a hidden team to it.
 */
export const orNullWhenFailed = async <A>(
  read: () => Promise<A>,
): Promise<A | null> => {
  try {
    return await read();
  } catch (error) {
    unstable_rethrow(error);
    console.warn(
      "[Calendar API] team lookup failed; keying on strict ids only.",
      error,
    );
    return null;
  }
};

/**
 * `read`, or `[]` when it fails. The catch lives outside the cache boundary on
 * purpose: `unstable_cache` only overwrites its entry when the wrapped read
 * resolves, so a degraded `[]` never reaches the events data cache
 * (`ical:events`, #2711 round 2). The matches-only response `GET` then sends
 * still carries the public `Cache-Control`, so an HTTP cache may hold it for
 * `CACHE_MAX_AGE`.
 */
export const emptyWhenFailed = async (
  read: () => Promise<EventListItemVM[]>,
): Promise<EventListItemVM[]> => {
  try {
    return await read();
  } catch (error) {
    unstable_rethrow(error);
    console.warn(
      "[Calendar API] event-feed lookup failed; rendering matches only.",
      error,
    );
    return [];
  }
};

/**
 * `teamIds` → the one list both the cache key and the fan-out use (#3486):
 * strict ids only (`parsePsdId`), deduped, sorted, shown or hidden team
 * `psdId`s only (#3898), capped at `MAX_TEAM_IDS` after dedupe. `?teamIds=1,1,01`, `?teamIds=1,x1`
 * and `?teamIds=1` therefore share one cache entry and one PSD call. Empty
 * when nothing valid remains — the caller falls back to the all-teams feed,
 * as for an absent `teamIds`. `knownIds` `null` (the team read failed) skips
 * the known-team filter, so a known selection still lands on its usual key.
 */
export const selectTeamIds = (
  raw: string | null,
  knownIds: readonly number[] | null,
): number[] => {
  if (!raw) return [];
  const known = knownIds && new Set(knownIds);
  const ids = new Set(
    raw
      .split(",")
      .map((s) => parsePsdId(s.trim()))
      .filter((id): id is number => id !== null && (!known || known.has(id))),
  );
  return [...ids].sort((a, b) => a - b).slice(0, MAX_TEAM_IDS);
};

/**
 * What the matches read is keyed and fanned out by: the selected ids and their
 * cache key. `teamIds` `null` is the all-teams feed whose list could not be
 * read up front; it is read on a cache miss only (`readMatches`).
 */
export const planMatchesRead = (
  rawTeamIds: string | null,
  side: MatchSide,
  known: SelectableTeamIds | null,
) => {
  const selected = selectTeamIds(
    rawTeamIds,
    known && [...known.shown, ...known.hidden],
  );
  return {
    teamIds: selected.length > 0 ? selected : (known?.shown ?? null),
    cacheKey: normalizeCacheKey(selected.length > 0 ? selected : null, side),
  };
};

/** The matches of each team, flat. `teamIds` `null` = the all-teams feed, read here. */
export const readMatches = Effect.fn("readMatches")(function* (
  teamIds: readonly number[] | null,
) {
  const ids = teamIds ?? (yield* readKnownTeamIds());
  const bff = yield* BffService;
  const results = yield* Effect.all(
    ids.map((id) => bff.getMatches(id)),
    { concurrency: BFF_FAN_OUT_CONCURRENCY },
  );
  return results.flat();
});

/**
 * The ICS body and the download filename. `includeEvents` is the `events=1`
 * query flag, resolved once into the feed variant (#2717); events passed
 * without it keep the matches-only naming.
 */
export const composeCalendar = (
  matches: readonly Match[],
  events: readonly EventListItemVM[],
  includeEvents: boolean,
  side: MatchSide,
) => {
  const variant = resolveFeedVariant(includeEvents);
  return {
    body: buildIcalFeed(matches, events, variant, side),
    filename: getFeedVariantMeta(variant).filename,
  };
};

/**
 * The club activities (#2704) for the route's cached read. Deliberately not
 * degraded: `unstable_cache` only overwrites its entry when the wrapped read
 * resolves, so a failure must reject here and Next keeps the last good list; a
 * degraded `[]` would be cached for `CACHE_MAX_AGE`.
 */
export const readUpcomingEvents = Effect.fn("readUpcomingEvents")(function* () {
  return yield* findUpcomingEventFeed().pipe(
    // `unstable_cache` must never commit a degraded body: a failure
    // rejects this callback, so Next keeps the last good entry.
    Effect.orDie,
  );
});

/** What `GET` answers when the feed could not be built: a generic 500, details only in the server log. */
export const calendarFailureResponse = (error: unknown): NextResponse => {
  console.error("[Calendar API] Error:", error);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
};
