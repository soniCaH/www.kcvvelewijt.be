import { Clock, Context, Effect, Layer } from "effect";
import { defineQuery } from "groq";
import { DateTime } from "luxon";
import { fetchGroq, type SanityReadError } from "../sanity/fetch-groq";
import { SanityService } from "../sanity/sanity-service";
import { CLUB_TIMEZONE, clubDayStart, clubToday } from "../utils/dates";
import type { EventType } from "@/lib/sanity/event-type";
import type {
  EVENTS_QUERY_RESULT,
  EVENT_ARTICLES_QUERY_RESULT,
  EVENT_BY_SLUG_QUERY_RESULT,
  SHARE_EVENTS_QUERY_RESULT,
} from "../sanity/sanity.types";

// ─── GROQ Queries ────────────────────────────────────────────────────────────

// Upcoming-only: an event stays in the list through the end of its last day in
// Brussels time (#3478). `$dayStart` is Brussels midnight today as a UTC ISO
// string (`clubDayStart()`), compared as `dateTime`s: a single-moment event
// would otherwise leave at its own start time, and a `$today` date string would
// hide an all-day event that starts at local midnight. A missing `$dayStart`
// empties /inhoud, so every caller must pass it.
export const EVENTS_QUERY =
  defineQuery(`*[_type == "event" && dateTime(coalesce(dateEnd, dateStart)) >= dateTime($dayStart)] | order(dateStart asc) {
  "id": _id, "title": coalesce(title, ""), "slug": coalesce(slug.current, ""), eventType, "dateStart": coalesce(dateStart, ""), dateEnd, location, "featuredOnHome": false,
  "href": coalesce(externalLink.url, "#"),
  "coverImageUrl": coverImage.asset->url + "?w=1200&h=675&q=80&fm=webp&fit=crop&crop=focalpoint&fp-x=" + string(coalesce(coverImage.hotspot.x, 0.5)) + "&fp-y=" + string(coalesce(coverImage.hotspot.y, 0.5))
}`);

export const NEXT_FEATURED_EVENT_QUERY = defineQuery(`
  coalesce(
    *[_type == "event" && featuredOnHome == true && dateStart > $now] | order(dateStart asc) [0] {
      "id": _id, "title": coalesce(title, ""), "slug": coalesce(slug.current, ""), eventType, "dateStart": coalesce(dateStart, ""), dateEnd, location, "featuredOnHome": coalesce(featuredOnHome, false),
      "href": coalesce(externalLink.url, "#"),
      "coverImageUrl": coverImage.asset->url + "?w=1200&h=675&q=80&fm=webp&fit=crop&crop=focalpoint&fp-x=" + string(coalesce(coverImage.hotspot.x, 0.5)) + "&fp-y=" + string(coalesce(coverImage.hotspot.y, 0.5))
    },
    *[_type == "event" && dateStart > $now] | order(dateStart asc) [0] {
      "id": _id, "title": coalesce(title, ""), "slug": coalesce(slug.current, ""), eventType, "dateStart": coalesce(dateStart, ""), dateEnd, location, "featuredOnHome": coalesce(featuredOnHome, false),
      "href": coalesce(externalLink.url, "#"),
      "coverImageUrl": coverImage.asset->url + "?w=1200&h=675&q=80&fm=webp&fit=crop&crop=focalpoint&fp-x=" + string(coalesce(coverImage.hotspot.x, 0.5)) + "&fp-y=" + string(coalesce(coverImage.hotspot.y, 0.5))
    }
  )
`);

/**
 * Detail-page projection: full event payload for `/evenementen/[slug]`. The
 * `externalLink` object is read whole so the page can decide whether to
 * render the optional CTA. `coverImageUrl` is sized for the event hero.
 * `eventType` + `location` drive the `<EventHero>` pill, kicker and location
 * line (#1967); a missing `eventType` falls back to "Andere" at render time.
 */
const EVENT_BY_SLUG_QUERY =
  defineQuery(`*[_type == "event" && slug.current == $slug][0] {
  "id": _id,
  "updatedAt": _updatedAt,
  "title": coalesce(title, ""),
  "slug": coalesce(slug.current, ""),
  eventType,
  "dateStart": coalesce(dateStart, ""),
  dateEnd,
  location,
  "coverImageUrl": coverImage.asset->url + "?w=1600&h=900&q=80&fm=webp&fit=crop&crop=focalpoint&fp-x=" + string(coalesce(coverImage.hotspot.x, 0.5)) + "&fp-y=" + string(coalesce(coverImage.hotspot.y, 0.5)),
  "coverImageAlt": coverImage.alt,
  externalLink
}`);

/**
 * Phase 6.E §5 (#1968) — `articleType == "event"` articles that also belong in
 * the `/evenementen` feed. The event date lives on the first `eventFact` body
 * block, so the upcoming filter compares `coalesce(endDate, date)` against
 * `$today` (a Brussels-local `yyyy-MM-dd`). `$today`, not `now()`, keeps a
 * same-day all-day event in the list: the fact `date` is a date-only string,
 * which would lose lexicographically to a full `now()` datetime on its own day.
 * An article with a per-day schedule also stays while any session is today or
 * later: editors leave `endDate` empty when `sessions` is filled (#3906).
 * Only published articles surface (mirrors `ARTICLES_QUERY`'s publish window).
 * The merged ordering is applied in `mergeEventFeed`, so no `order()` here.
 */
export const EVENT_ARTICLES_QUERY =
  defineQuery(`*[_type == "article" && articleType == "event" && publishedAt <= now() && (!defined(unpublishAt) || unpublishAt > now()) && (coalesce(body[_type == "eventFact"][0].endDate, body[_type == "eventFact"][0].date) >= $today || count(body[_type == "eventFact"][0].sessions[date >= $today]) > 0)] {
  "id": _id,
  "title": coalesce(pt::text(title), title, ""),
  "slug": coalesce(slug.current, ""),
  "fact": body[_type == "eventFact"][0]{ date, endDate, startTime, location, eventType, sessions[]{ _key, date, startTime, endTime } }
}`);

/**
 * `/share` (#3540): events from `$since` (Brussels midnight 7 days ago) on,
 * soonest first, plus one deep-linked event by `$slug` (`""` = none) so a link
 * to an older event still opens it. Raw cover URL + crop + hotspot, as in
 * `SHARE_ARTICLES_QUERY`. The client reads the published perspective, so
 * `picked` never returns a draft.
 */
const SHARE_EVENT_PROJECTION = `{
  "slug": coalesce(slug.current, ""), "title": coalesce(title, ""), eventType,
  "dateStart": coalesce(dateStart, ""), dateEnd, location,
  "coverUrl": coverImage.asset->url, "hotspot": coverImage.hotspot{ x, y },
  "crop": coverImage.crop{ top, bottom, left, right },
  "dimensions": coverImage.asset->metadata.dimensions{ width, height }
}`;

export const SHARE_EVENTS_QUERY = defineQuery(`{
  "list": *[_type == "event" && defined(slug.current) && dateTime(coalesce(dateEnd, dateStart)) >= dateTime($since)] | order(dateStart asc) [0...30] ${SHARE_EVENT_PROJECTION},
  "picked": *[_type == "event" && slug.current == $slug][0] ${SHARE_EVENT_PROJECTION}
}`);

// ─── View Models ─────────────────────────────────────────────────────────────

/** GROQ projection now returns the final shape — EventVM is a type alias.
 *  Omit + re-declare normalises the `coalesce()` unions typegen emits. */
export type EventVM = Omit<
  EVENTS_QUERY_RESULT[number],
  "title" | "slug" | "dateStart" | "href" | "featuredOnHome"
> & {
  title: string;
  slug: string;
  dateStart: string;
  href: string;
  featuredOnHome: boolean;
};

/** One `/share` picker row (#3540) — see `SHARE_EVENTS_QUERY`. */
export type ShareEventRow = SHARE_EVENTS_QUERY_RESULT["list"][number];

export type EventDetailVM = Omit<
  NonNullable<EVENT_BY_SLUG_QUERY_RESULT>,
  "title" | "slug" | "dateStart"
> & {
  title: string;
  slug: string;
  dateStart: string;
};

// ─── Merged list feed (Phase 6.E §5, #1968) ────────────────────────────────────

/** Source of a merged feed item — drives the link target, kept for tests too. */
export type EventListSource = "event" | "article";

/**
 * One row of the merged `/evenementen` feed: a Sanity `event` document or an
 * `articleType:event` article, normalised to the shape `<TicketStub>` consumes.
 * `href` is the resolved detail target — `/evenementen/[slug]` for event docs,
 * `/nieuws/[slug]` for event articles — so the list never re-derives the path.
 * `eventType` reuses the colour-map key type (`event-type-style`), so an
 * article-sourced value (whose `eventFact` enum is authored identically) is
 * always a valid `EVENT_TYPE_FILL` key — drift between the two enums would
 * surface as a compile error in `mergeEventFeed`.
 */
export interface EventListItemVM {
  id: string;
  title: string;
  href: string;
  dateStart: string;
  dateEnd: string | null;
  eventType: EventType | null;
  location: string | null;
  source: EventListSource;
  /**
   * One entry per day of an article's per-day schedule (`eventFact.sessions`),
   * soonest first. Present only when the schedule has a valid day. The two
   * calendars show these through `expandSessions` (`lib/utils/event-sessions.ts`), never the
   * `dateStart`→`dateEnd` span (#3906).
   */
  sessions?: readonly EventSessionVM[];
}

export interface EventSessionVM {
  /** The session's Sanity `_key`: stable when its date or hours change. */
  key: string;
  dateStart: string;
  dateEnd: string | null;
}

/** Strict `HH:mm` (00–23 : 00–59). */
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Build an event ISO from an `eventFact`'s calendar `date` + optional `time`
 * (`HH:mm`). The fact date is a Brussels wall-clock day, so it is encoded as an
 * offset-aware ISO in `CLUB_TIMEZONE`: `parseEventDateTime` then round-trips it
 * to the same local time (its explicit-offset branch wins over the
 * `{ zone: "utc" }` default). A missing/invalid `time` yields local midnight,
 * which `<TicketStub>` reads as all-day and renders without a time — matching
 * how event-doc `00:00` starts are handled. Returns `null` for an absent or
 * unparseable date so the caller can drop the row.
 */
const articleFactToIso = (
  date: string | null | undefined,
  time?: string | null,
): string | null => {
  if (!date) return null;
  // Strict HH:mm (00–23 : 00–59). A malformed or absent time falls back to
  // local midnight (all-day) rather than poisoning `DateTime.fromISO` into an
  // invalid value — a time typo must not silently drop an otherwise-valid event
  // from the feed. Only an unparseable `date` (guarded below) drops the row.
  const hhmm = typeof time === "string" && HHMM.test(time) ? time : "00:00";
  const dt = DateTime.fromISO(`${date}T${hhmm}`, { zone: CLUB_TIMEZONE });
  return dt.isValid ? dt.toISO() : null;
};

/**
 * Merge the two upcoming-only sources into one chronological feed. Event docs
 * keep their datetime `dateStart`; article-sourced events derive theirs from
 * the first `eventFact` block (date + optional start time). Both are sorted
 * ascending by absolute instant so the month grouping in `<EventMonthList>`
 * receives a single ordered list. Article rows with no resolvable date are
 * dropped (an `articleType:event` should always carry an `eventFact` date, but
 * the projection types it optional).
 */
export const mergeEventFeed = (
  eventRows: EVENTS_QUERY_RESULT,
  articleRows: EVENT_ARTICLES_QUERY_RESULT,
): EventListItemVM[] => {
  const fromEvents: EventListItemVM[] = eventRows.map((row) => ({
    id: row.id,
    title: row.title,
    href: `/evenementen/${row.slug}`,
    dateStart: row.dateStart,
    dateEnd: row.dateEnd ?? null,
    eventType: row.eventType ?? null,
    location: row.location ?? null,
    source: "event",
  }));

  const fromArticles = articleRows.flatMap((row): EventListItemVM[] => {
    const fact = row.fact;
    const dateStart = articleFactToIso(fact?.date, fact?.startTime);
    if (!dateStart) return [];
    const sessions = (fact?.sessions ?? [])
      .flatMap((s): EventSessionVM[] => {
        const start = articleFactToIso(s.date, s.startTime);
        if (!start) return [];
        // An end counts only next to a valid start: a lone end would make a
        // timed block from midnight. No valid start = an all-day session.
        const timed =
          !!s.startTime &&
          HHMM.test(s.startTime) &&
          !!s.endTime &&
          HHMM.test(s.endTime);
        const end = timed
          ? DateTime.fromISO(`${s.date}T${s.endTime}`, { zone: CLUB_TIMEZONE })
          : null;
        // An end at or before the start runs past midnight: it ends next day.
        const endIso = end?.isValid
          ? (end <= DateTime.fromISO(start, { zone: CLUB_TIMEZONE })
              ? end.plus({ days: 1 })
              : end
            ).toISO()
          : null;
        return [{ key: s._key, dateStart: start, dateEnd: endIso }];
      })
      // Brussels wall-clock ISOs: the text order is the time order.
      .sort((a, b) => a.dateStart.localeCompare(b.dateStart));
    return [
      {
        id: row.id,
        title: row.title,
        href: `/nieuws/${row.slug}`,
        dateStart,
        dateEnd: articleFactToIso(fact?.endDate),
        eventType: fact?.eventType ?? null,
        location: fact?.location ?? null,
        source: "article",
        ...(sessions.length > 0 ? { sessions } : {}),
      },
    ];
  });

  // Sort by absolute instant. An unparseable `dateStart` (only reachable via a
  // malformed event doc — `dateStart` is schema-`required`) sorts to the end
  // rather than poisoning the comparator with NaN; `<EventMonthList>` then drops
  // it when grouping.
  const sortKey = (iso: string): number => {
    // Offset-less input reads as UTC — the stored contract — rather than as
    // whatever zone the render happens to run in.
    const ms = DateTime.fromISO(iso, { zone: "utc" }).toMillis();
    return Number.isNaN(ms) ? Number.POSITIVE_INFINITY : ms;
  };
  return [...fromEvents, ...fromArticles].sort(
    (a, b) => sortKey(a.dateStart) - sortKey(b.dateStart),
  );
};

// ─── Queries ─────────────────────────────────────────────────────────────────

/**
 * Plain query functions (#3995, ADR 0002): they require `SanityService`. The
 * rest of this file is still the old tag, until the event repository moves
 * (#3992); its methods read through these.
 */

/** The upcoming event documents, from the start of the club's day. */
export const findEvents = Effect.fn("findEvents")(function* () {
  const sanity = yield* SanityService;
  return yield* sanity.query(EVENTS_QUERY, { dayStart: clubDayStart() });
});

/** The next featured event, else the next upcoming one; `null` when there is none. */
export const findNextFeaturedEvent = Effect.fn("findNextFeaturedEvent")(
  function* () {
    const sanity = yield* SanityService;
    const now = yield* Clock.currentTimeMillis;
    const row = yield* sanity.query(NEXT_FEATURED_EVENT_QUERY, {
      now: new Date(now).toISOString(),
    });
    return row ?? null;
  },
);

/** The `/share` event picker's read (#3540). */
export const findEventsForShare = Effect.fn("findEventsForShare")(function* (
  slug: string | undefined,
) {
  const sanity = yield* SanityService;
  return yield* sanity.query(SHARE_EVENTS_QUERY, {
    since: clubDayStart(7),
    slug: slug ?? "",
  });
});

// ─── Service ─────────────────────────────────────────────────────────────────

export interface EventRepositoryInterface {
  readonly findAll: () => Effect.Effect<EventVM[], SanityReadError>;
  /**
   * Merged `/evenementen` feed: upcoming `event` docs + `articleType:event`
   * articles, chronological. `findAll` stays event-docs-only for the calendar
   * (Phase 6.D) and the legacy list.
   */
  readonly findUpcomingForList: () => Effect.Effect<
    EventListItemVM[],
    SanityReadError
  >;
  readonly findNextFeatured: () => Effect.Effect<
    EventVM | null,
    SanityReadError
  >;
  readonly findBySlug: (
    slug: string,
  ) => Effect.Effect<EventDetailVM | null, SanityReadError>;
}

export class EventRepository extends Context.Service<
  EventRepository,
  EventRepositoryInterface
>()("EventRepository") {}

export const EventRepositoryLive = Layer.succeed(EventRepository, {
  findAll: () => findEvents().pipe(Effect.provide(SanityService.layer)),
  findUpcomingForList: () =>
    Effect.all({
      events: fetchGroq<EVENTS_QUERY_RESULT>(EVENTS_QUERY, {
        dayStart: clubDayStart(),
      }),
      articles: fetchGroq<EVENT_ARTICLES_QUERY_RESULT>(EVENT_ARTICLES_QUERY, {
        // Brussels-local calendar day — see EVENT_ARTICLES_QUERY's $today note.
        today: clubToday(),
      }),
    }).pipe(
      Effect.map(({ events, articles }) => mergeEventFeed(events, articles)),
    ),
  findNextFeatured: () =>
    findNextFeaturedEvent().pipe(Effect.provide(SanityService.layer)),
  findBySlug: (slug) =>
    fetchGroq<EVENT_BY_SLUG_QUERY_RESULT>(EVENT_BY_SLUG_QUERY, { slug }).pipe(
      Effect.map((row) => row ?? null),
    ),
});
