/**
 * The `/kalender` page's data (#3992, ADR 0003): the season's matches of every
 * shown team merged with the event feed into one chronological calendar feed,
 * the team chips, and the homepage agenda on top (#3430). `page.tsx` runs it;
 * a test gives it `SanityService.layerTest` and `BffService.layerTest`.
 */
import { Effect } from "effect";
import { BffService, BFF_FAN_OUT_CONCURRENCY } from "@/lib/effect/bff-service";
import { degradeSection } from "@/lib/effect/degrade";
import type { Match } from "@/lib/effect/match.schema";
import {
  findUpcomingEventFeed,
  type EventListItemVM,
} from "@/lib/repositories/event.repository";
import { findTeams } from "@/lib/repositories/team.repository";
import { readUpcomingMatchesOrNull } from "@/lib/server/match-data";
import {
  transformMatchToCalendar,
  buildCalendarFeed,
  type CalendarMatch,
  type CalendarFeedItem,
  type CalendarTeamInfo,
} from "./utils";

export interface CalendarPageData {
  readonly feed: CalendarFeedItem[];
  readonly teams: CalendarTeamInfo[];
  /** `null` when the agenda read failed, which the band shows as "unavailable" (#2399). */
  readonly upcoming: readonly Match[] | null;
}

/**
 * The calendar's own reads. The team list is this page's subject — without it
 * there is no calendar to filter — so its failure stays in the error channel
 * and the caller takes the page down with it (#2433 rule 2/3). An empty feed
 * would assert "the club plays nothing", which is the lie #2399 exists to stop
 * telling. The reads *inside* are sections and degrade — one team's fixtures
 * failing must not cost the other twenty-seven, and the event feed is a second
 * stream layered on the matches, not the calendar itself.
 */
const readCalendar = Effect.fn("readCalendar")(function* () {
  const bff = yield* BffService;

  // Teams first, to know which PSD IDs to query. The merged event feed —
  // `event` docs + `articleType:event` articles (Phase 6.E, #1968), so
  // event-articles surface on the calendar alongside matches — depends on
  // neither the team list nor the match fan-out, so it rides along here
  // instead of trailing the whole fan-out on a `force-dynamic` route (#2441).
  const [allTeams, feedItems] = yield* Effect.all(
    [
      findTeams(),
      degradeSection(
        findUpcomingEventFeed(),
        [] as EventListItemVM[],
        "[Calendar] event-feed lookup failed; rendering matches only.",
      ),
    ],
    { concurrency: "unbounded" },
  );
  const teamsWithPsd = allTeams.filter((t) => t.psdId !== null);

  // Full-season matches for all teams in parallel. Each read degrades on any
  // failure, a defect included, instead of the permanent-only `degradeIfPermanent`:
  // this route is `force-dynamic`, so there is no ISR page to fall back on and
  // one team's hiccup must not cost the other twenty-seven (#3992).
  const matchArrays = yield* Effect.all(
    teamsWithPsd.map((t) =>
      degradeSection(
        bff.getMatches(Number(t.psdId)),
        [] as readonly Match[],
        `[Calendar] Failed to fetch matches for team ${t.name} (psdId: ${t.psdId}); rendering the calendar without them.`,
      ),
    ),
    { concurrency: BFF_FAN_OUT_CONCURRENCY },
  );

  // Flatten, enrich with team label, and deduplicate by match ID.
  // The Sanity team name, not the BFF's `kcvv_team_label`: the filter
  // chips below use `displayName`, so a row must spell its team the same way.
  const deduplicatedMatches = matchArrays
    .flatMap((matches, i) => {
      const teamLabel = teamsWithPsd[i]!.displayName;
      return matches.map((m) => ({
        ...transformMatchToCalendar(m),
        team: teamLabel,
      }));
    })
    .reduce((map, cal) => {
      if (!map.has(cal.id)) map.set(cal.id, cal);
      return map;
    }, new Map<number, CalendarMatch>());

  const teams: CalendarTeamInfo[] = teamsWithPsd.map((t) => ({
    id: t.id,
    name: t.displayName,
    psdId: Number(t.psdId),
    label: t.displayName,
  }));

  // Compose matches + the event feed into one chronological, discriminated
  // `CalendarFeedItem[]` (each tagged with its `kalenderType`). The widget
  // filters this by type and projects it back to the renderers. The feed
  // already resolved each event's detail href (`/evenementen/[slug]` for
  // event docs, `/nieuws/[slug]` for articles).
  const feed = buildCalendarFeed([...deduplicatedMatches.values()], feedItems);

  return { feed, teams };
});

export const loadCalendarPage = Effect.fn("loadCalendarPage")(function* () {
  const [calendar, upcoming] = yield* Effect.all(
    [
      readCalendar(),
      // The homepage agenda on top of the calendar (#3430): a section, so a
      // failed read shows the band's "unavailable" state, never a failed page.
      readUpcomingMatchesOrNull(
        "[Calendar] upcoming-matches read failed; agenda unavailable.",
      ),
    ],
    { concurrency: "unbounded" },
  );
  return { ...calendar, upcoming } satisfies CalendarPageData;
});
