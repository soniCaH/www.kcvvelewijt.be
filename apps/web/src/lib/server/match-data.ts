import { cache } from "react";
import { Effect } from "effect";
import { runPromise } from "@/lib/effect/runtime";
import { degradeSection } from "@/lib/effect/degrade";
import { BffService, type BffFailure } from "@/lib/effect/bff-service";
import { findTeams } from "@/lib/repositories/team.repository";
import { transformMatchToSchedule } from "@/lib/utils/match-schedule";
import {
  pickLastResult,
  pickNextFixture,
  selectSeniorTeams,
  type SeniorTeamCandidate,
} from "@/lib/utils/first-teams";
import type { Match } from "@kcvv/api-contract";
import type { ScheduleRow } from "@/lib/utils/match-schedule.types";

/**
 * How long a played match stays newsworthy enough to headline the strip.
 * Past this, the strip drops back to fixture-only.
 *
 * Sized against the fixture calendar, not against a news cycle. The original
 * 72 h (#2387) expired on the Tuesday evening after a Saturday kickoff, so the
 * strip ran fixture-only for most of every week, and one bye weekend blanked
 * the result slot entirely. Fifteen days clears a skipped weekend with room to
 * spare, while a genuinely dormant strip — winter break, end of season — still
 * falls back to the fixture alone rather than headlining a stale scoreline.
 *
 * Only the past arm of this window is load-bearing. The check is symmetric
 * (`Math.abs`, #2423) so that a forfeit awarded before kickoff can reach the
 * slot, but how far ahead one may be dated is `pickLastResult`'s own, tighter
 * `SETTLED_LOOKAHEAD_MS` — widening here admits no future match it would not.
 */
export const RESULT_RECENCY_MS = 15 * 24 * 60 * 60 * 1000;

export interface MatchStripData {
  /**
   * Most recent played match, only when inside `RESULT_RECENCY_MS`. Never a
   * pitch-reservation placeholder or a reduced tournament fixture with no
   * scoreline yet: a booking carries no score, and neither does an
   * unconfirmed tournament opponent, so `matchSlot`'s shared
   * `matchRowKind` guard never routes either to the result slot and
   * `pickLastResult` cannot return one (#2688/#2802). Guarded there, not
   * re-checked here — one owner for the rule.
   */
  result: ScheduleRow | null;
  /**
   * Next scheduled fixture. Can be a placeholder — `<MatchStripView>` branches
   * on `.kind` to render the reduced treatment.
   */
  fixture: ScheduleRow | null;
}

/**
 * The A side drives the strip: the first senior team by slug, so
 * `eerste-elftallen-a` precedes `-b`. Shares `selectSeniorTeams` with the
 * homepage's `<FirstTeamsBlock>` wiring so the two cannot drift.
 */
export const pickFirstTeamPsdId = (
  teams: readonly SeniorTeamCandidate[],
): number | null => {
  const first = selectSeniorTeams(teams)[0];
  return first?.psdId ? Number(first.psdId) : null;
};

/** One map per render: the reads of the strip and of a page share its entries. */
const readsOfThisRender = cache(
  () => new Map<number, Effect.Effect<readonly Match[], BffFailure>>(),
);

/**
 * A team's full season feed as an Effect, deduplicated per render the way
 * `getTeamMatches` is, with the BFF's own failure kept typed (`BffError` or
 * `HttpNotFound`) for a page that classifies it (#3990). `getTeamMatches` reads
 * through this, so the strip and a page that calls either share one BFF read.
 */
export const readTeamMatches = Effect.fn("readTeamMatches")(function* (
  psdId: number,
) {
  const bff = yield* BffService;
  const reads = readsOfThisRender();
  // `Effect.cached`: the read runs once, in the fiber of whoever asks first,
  // and every later caller of this render shares its exit. Built with
  // `runSync` so the get and the set are one step: two concurrent first callers
  // cannot each build a read.
  const read =
    reads.get(psdId) ?? Effect.runSync(Effect.cached(bff.getMatches(psdId)));
  reads.set(psdId, read);
  return yield* read;
});

/**
 * A team's full season feed, deduplicated per render.
 *
 * The homepage and the `<MatchStrip>` in its layout both want the A side's
 * feed, and nothing else collapses that into one read: Next's `fetch`
 * memoization opts out whenever the caller passes an `AbortSignal`, which
 * Effect's `FetchHttpClient` always does — so 100% of BFF traffic
 * bypasses it and the dedupe has to be explicit (#2441).
 *
 * This is per-render memoization only. It is not a TTL, and no `unstable_cache`
 * belongs in front of it — see the note on `BffService` (#2389). For the
 * same reason this helper must stay out of `api/calendar.ics/route.ts`, whose
 * reads *are* wrapped in `unstable_cache`.
 *
 * Reach for it on any surface that can co-render `<MatchStripSlot />` — the
 * (landing) layout mounts it, as do `/ploegen/[slug]`, `/wedstrijd/[matchId]`
 * and `/spelers/[slug]`. Elsewhere (`/kalender`, `/scheurkalender`,
 * `sitemap.ts`) call `bff.getMatches` inside your own `Effect.all`: there is no
 * second reader to dedupe against, and those sites need the tagged error
 * channel this helper flattens away.
 *
 * Rejects on a BFF failure; each call site owns its own fallback, because they
 * disagree about what "no matches" should mean.
 */
export const getTeamMatches = (psdId: number): Promise<readonly Match[]> =>
  // Rejects on purpose (see this function's own docblock) — each call site
  // owns its own fallback. `Effect.orDie` only makes that pre-existing
  // decision visible to the narrowed `runPromise` signature (#2864).
  runPromise(readTeamMatches(psdId).pipe(Effect.orDie));

/**
 * The strip's data from the A side's season feed: the last result (only when
 * inside `RESULT_RECENCY_MS`) and the next fixture. The result/fixture split
 * reuses `pickLastResult` / `pickNextFixture` from `first-teams.ts`, so the
 * strip and `<FirstTeamsBlock>` cannot disagree about which match is "the last
 * one". `null` when neither side is there.
 */
export const buildStripData = (
  matches: readonly Match[],
  now: Date,
): MatchStripData | null => {
  const lastResult = pickLastResult(matches, now);
  const nextFixture = pickNextFixture(matches, now);

  // Symmetric on purpose: `pickLastResult` can return a match dated ahead
  // of now (a forfeit awarded before kickoff), and a one-sided
  // `now - date <= WINDOW` is trivially true for any future date — the
  // window could never expire one (#2423).
  const isRecent =
    lastResult !== undefined &&
    Math.abs(now.getTime() - lastResult.date.getTime()) <= RESULT_RECENCY_MS;

  const result = isRecent ? transformMatchToSchedule(lastResult) : null;
  const fixture = nextFixture ? transformMatchToSchedule(nextFixture) : null;

  if (!result && !fixture) return null;
  return { result, fixture };
};

/**
 * The first team's last result and next fixture for `<MatchStrip>`.
 *
 * Reads the A side's full season feed rather than the club-wide
 * `getNextMatches()` — that endpoint only ever returns upcoming matches, so
 * the strip was structurally incapable of showing a score (#2387).
 *
 * `readMatches` is the feed read: production gives `getTeamMatches`, which
 * dedupes it per render, and a test gives its own. It rejects on a BFF
 * failure; `null` here means no team or no match, and the caller hides the
 * strip on a failure (see `getFirstTeamStripData`).
 */
export const loadFirstTeamStrip = Effect.fn("loadFirstTeamStrip")(function* (
  readMatches: (psdId: number) => Promise<readonly Match[]>,
) {
  // The strip is chrome, not a page subject, so its Sanity read degrades
  // in-effect: no teams → no `psdId` → `null`. Not `Effect.orDie`: at build a
  // Sanity defect reaching `runPromise` bails the whole page to on-demand
  // rendering (#3135), too much for a strip.
  const teams = yield* degradeSection(
    findTeams(),
    [],
    "[MatchStrip] teams read failed; hiding the strip.",
  );

  const psdId = pickFirstTeamPsdId(teams);
  if (psdId === null) return null;

  const matches = yield* Effect.tryPromise({
    try: () => readMatches(psdId),
    catch: (cause) => cause,
  });
  return buildStripData(matches, new Date());
});

/**
 * The strip's data, or `null` when neither side is available or any call
 * fails: the strip is chrome on landing pages, and a dead upstream must not
 * take the page with it. The homepage surfaces the outage separately, in the
 * match sections that own that story.
 *
 * Wrapped in React `cache()` for request-level deduplication — multiple Server
 * Components calling this in the same render share a single fetch.
 */
export const getFirstTeamStripData = cache(
  async function getFirstTeamStripData(): Promise<MatchStripData | null> {
    return runPromise(
      degradeSection(
        loadFirstTeamStrip(getTeamMatches),
        null,
        "[MatchStrip] strip read failed; hiding the strip.",
      ),
    );
  },
);

/**
 * Every visible team's next fixture (`getNextMatches`): the agenda band's read,
 * on the homepage and on `/kalender` (#3430). A section read: any failure,
 * typed or a defect, gives `null`, which the band shows as "unavailable"
 * (#2399), while `[]` stays a genuinely empty agenda.
 */
export const fetchUpcomingMatchesOrNull = (
  note: string,
): Promise<readonly Match[] | null> =>
  runPromise(
    degradeSection(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* bff.getNextMatches();
      }),
      null as readonly Match[] | null,
      note,
    ),
  );
