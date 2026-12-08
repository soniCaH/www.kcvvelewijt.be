/**
 * The `/share` data (#3995, ADR 0003): the matchday window and the players
 * (the tool's subject), and the news and event pickers (sections), reduced to
 * the plain props the tool takes. `page.tsx` runs it; a test gives it
 * `SanityService.layerTest` and `BffService.layerTest`.
 */
import { Effect } from "effect";
import { BffService } from "@/lib/effect/bff-service";
import { degradeSection } from "@/lib/effect/degrade";
import type { Match } from "@/lib/effect/match.schema";
import { findArticlesForShare } from "@/lib/repositories/article.repository";
import type { ShareArticleRow } from "@/lib/repositories/article.repository";
import {
  findEventsForShare,
  type ShareEventRow,
} from "@/lib/repositories/event.repository";
import { findPlayers } from "@/lib/repositories/player.repository";
import {
  findMatchbals,
  type MatchbalSponsorVM,
} from "@/lib/repositories/sponsor.repository";
import { toDisplayZone, toMatchDisplayZone } from "@/lib/utils/dates";
import { capitalize } from "@/lib/utils/capitalize";
import { formatEventDays, isMultiDayEvent } from "@/lib/utils/event-datetime";
import {
  shareCover,
  type MatchOption,
  type PlayerForShare,
  type ShareItem,
} from "@/components/share";
import { DEFAULT_EVENT_TYPE } from "@/components/event/event-type-style";

/** `Zaterdag · 15:00` — one consumer, so the shape stays local (#2430 rule 2). */
const formatDateTime = (match: Match): string | undefined => {
  const weekday = capitalize(toMatchDisplayZone(match.date).toFormat("cccc"));
  return match.time ? `${weekday} · ${match.time}` : weekday;
};

export const toMatchOption = (
  match: Match,
  matchbals: ReadonlyMap<string, MatchbalSponsorVM>,
): MatchOption => {
  const home = match.home_team.name;
  const away = match.away_team.name;
  const teamLabel = match.kcvv_team_label ? ` (${match.kcvv_team_label})` : "";
  return {
    id: match.id,
    label: `${home} - ${away}${teamLabel}`,
    matchName: `${home} — ${away}`,
    competition: match.competition,
    dateTime: formatDateTime(match),
    homeLogo: match.home_team.logo,
    awayLogo: match.away_team.logo,
    kcvvTeamLabel: match.kcvv_team_label,
    matchbal: matchbals.get(String(match.id)),
  };
};

/**
 * `zaterdag 18 oktober` (or a multi-day `zaterdag 12 – zondag 13 oktober`) +
 * the date block's `18` / `okt` for the first day, in the club's zone.
 */
const dateParts = (
  iso: string | null | undefined,
  endIso?: string | null | undefined,
) => {
  const dt = iso ? toDisplayZone(iso) : null;
  if (!dt?.isValid)
    return { dt: null, multiDay: false, date: "", day: "", month: "" };
  const end = endIso ? toDisplayZone(endIso) : null;
  return {
    dt,
    multiDay: isMultiDayEvent(dt, end),
    date: formatEventDays(dt, end),
    day: dt.toFormat("d"),
    month: dt.toFormat("MMM").replace(".", ""),
  };
};

export const toArticleItem = (row: ShareArticleRow): ShareItem => {
  // An event article is dated by its event, every other one by publication.
  const fact = row.eventFact;
  const {
    dt: _dt,
    multiDay,
    ...date
  } = fact?.date
    ? dateParts(fact.date, fact.endDate)
    : dateParts(row.publishedAt);
  return {
    kind: "article",
    slug: row.slug,
    type: row.articleType ?? "announcement",
    title: row.title,
    spans: (row.spans ?? []).filter((s) => s.text),
    ...date,
    // A span's hour belongs to its first day only; the editor can type one.
    time: multiDay ? "" : (fact?.startTime ?? ""),
    location: fact?.location ?? "",
    cover: shareCover(row),
  };
};

export const toEventItem = (row: ShareEventRow): ShareItem => {
  const { dt, multiDay, ...date } = dateParts(row.dateStart, row.dateEnd);
  const hour = dt?.toFormat("HH:mm");
  return {
    kind: "event",
    slug: row.slug,
    type: row.eventType ?? DEFAULT_EVENT_TYPE,
    title: row.title,
    spans: [],
    ...date,
    // The event schema has no all-day flag: a local-midnight start is read
    // as all-day (no hour on the story), the same rule `<TicketStub>` uses.
    time: !multiDay && hour && hour !== "00:00" ? hour : "",
    location: row.location ?? "",
    cover: shareCover(row),
  };
};

/**
 * Section reads (#3540): the news and event pickers degrade to empty on a
 * failed Sanity read, so a broken read never blocks a match share. The
 * deep-linked slug rides along in the same read; unknown = `null`.
 */
const loadShareItems = Effect.fn("loadShareItems")(function* (
  articleSlug: string | undefined,
  eventSlug: string | undefined,
) {
  const empty = { list: [], picked: null };
  const [articles, events] = yield* Effect.all(
    [
      degradeSection(
        findArticlesForShare(articleSlug),
        empty,
        "[share] article picker read failed",
      ),
      degradeSection(
        findEventsForShare(eventSlug),
        empty,
        "[share] event picker read failed",
      ),
    ],
    { concurrency: 2 },
  );
  return {
    articles: articles.list.map(toArticleItem),
    events: events.list.map(toEventItem),
    pickedArticle: articles.picked ? toArticleItem(articles.picked) : null,
    pickedEvent: events.picked ? toEventItem(events.picked) : null,
  };
});

/**
 * Subject read: both pickers are this internal tool's entire content, so a
 * failed read (Sanity players or the BFF match window) stays in the error
 * channel and `page.tsx` takes the page down with it. The route is
 * `force-dynamic`, so there is no ISR fallback to protect either way (#2864).
 */
const loadShareSubject = Effect.fn("loadShareSubject")(function* () {
  const bff = yield* BffService;

  const [windowMatches, allPlayers, matchbals] = yield* Effect.all(
    [
      // Matchday-aware window: includes matches that already kicked off /
      // finished today (for goal/HT/FT/card posts) plus the next 7 days
      // (for pre-game posts). Replaces the old getNextMatches + today-only
      // filter, which dropped a match the moment it started (#2160).
      // Deliberately narrow (#2782), not converged onto
      // `degradeIfPermanent`'s split. Widening to also catch
      // a permanent `BffError` would degrade a genuine
      // contract-decode failure to the same empty picker as "no
      // upcoming matches" — this internal tool would silently render
      // with nothing to post about instead of surfacing the failure.
      // This route is `force-dynamic`, so there is no ISR
      // cache to fall back to anyway: a thrown transient failure already
      // hits the error boundary on every request until it clears, the
      // same outcome staying narrow leaves unchanged.
      bff
        .getMatchesWindow()
        .pipe(Effect.catchTag("HttpNotFound", () => Effect.succeed([]))),
      findPlayers(),
      // The Matchbal plate (#3925) is extra: a failed read shares without it.
      degradeSection(
        findMatchbals(),
        [],
        "[share] matchbal read failed; no sponsor plate",
      ),
    ],
    { concurrency: 3 },
  );

  // Oldest first: should two Matchbals name one match, the newest wins.
  const byMatch = new Map(
    matchbals.map((e) => [e.matchId, e.sponsor] as const),
  );
  const matches = windowMatches.map((m) => toMatchOption(m, byMatch));

  const players: PlayerForShare[] = allPlayers.map((p) => ({
    id: p.id,
    firstName: p.firstName,
    lastName: p.lastName,
    number: p.number,
    celebrationImageUrl: p.celebrationImageUrl,
    psdImageUrl: p.imageUrl,
  }));

  return { matches, players };
});

export const loadSharePage = Effect.fn("loadSharePage")(function* (
  articleSlug: string | undefined,
  eventSlug: string | undefined,
) {
  const [{ matches, players }, share] = yield* Effect.all(
    [loadShareSubject(), loadShareItems(articleSlug, eventSlug)],
    { concurrency: 2 },
  );
  const initial = (() => {
    if (articleSlug) {
      return { kind: "article" as const, item: share.pickedArticle };
    }
    if (eventSlug) return { kind: "event" as const, item: share.pickedEvent };
    return undefined;
  })();
  // A new key per deep link: client navigation between two links starts the
  // tool afresh instead of keeping the first link's state.
  const pageKey = (() => {
    if (articleSlug) return `a:${articleSlug}`;
    if (eventSlug) return `e:${eventSlug}`;
    return "share";
  })();
  return {
    pageKey,
    matches,
    players,
    articles: share.articles,
    events: share.events,
    initial,
  };
});

export type SharePageData = Effect.Success<ReturnType<typeof loadSharePage>>;
