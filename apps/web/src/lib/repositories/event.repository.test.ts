import { afterEach, describe, expect, it, vi } from "vitest";
import { Effect, Layer } from "effect";
import { SanityService } from "../sanity/sanity-service";
import type { SanityReadError } from "../sanity/fetch-groq";
import { parseEventDateTime } from "../utils/event-datetime";
import { buildIcalFeed } from "../utils/ical";
import type {
  EVENTS_QUERY_RESULT,
  EVENT_ARTICLES_QUERY_RESULT,
  EVENT_BY_SLUG_QUERY_RESULT,
  NEXT_FEATURED_EVENT_QUERY_RESULT,
} from "../sanity/sanity.types";

// Mock the sanity client before importing the repository
// The client module builds the clients when the app runs (#3981).
const { sanityClient } = vi.hoisted(() => ({
  sanityClient: {
    fetch: vi.fn(),
  },
}));
vi.mock("../sanity/client", () => ({
  makeSanityClients: () => ({
    published: sanityClient,
    preview: sanityClient,
  }),
}));

import {
  EVENTS_QUERY,
  EVENT_ARTICLES_QUERY,
  EventRepository,
  EventRepositoryLive,
  findEventsForShare,
  mergeEventFeed,
} from "./event.repository";

const mockFetch = sanityClient.fetch as unknown as ReturnType<typeof vi.fn>;

const runWithRepo = <A>(
  effect: Effect.Effect<A, SanityReadError, EventRepository | SanityService>,
) => {
  return Effect.runPromise(
    Effect.provide(
      effect,
      Layer.mergeAll(EventRepositoryLive, SanityService.layer),
    ),
  );
};

/** Fixture matches the new GROQ projection shape (field renaming + coalescing done in GROQ) */
const makeEventRow = (
  overrides: Partial<EVENTS_QUERY_RESULT[number]> = {},
): EVENTS_QUERY_RESULT[number] => {
  return {
    id: "event-1",
    title: "Spaghetti-avond",
    slug: "spaghetti-avond",
    eventType: "Clubevent",
    dateStart: "2026-04-15T18:00:00Z",
    dateEnd: "2026-04-15T22:00:00Z",
    location: "Sportpark Driesput, Elewijt",
    href: "https://tickets.example.com",
    coverImageUrl: "https://cdn.sanity.io/event.webp",
    featuredOnHome: false,
    ...overrides,
  };
};

/**
 * Fixture for an `articleType:event` article row (EVENT_ARTICLES_QUERY shape).
 * `fact` accepts a partial (merged onto the default block) or an explicit
 * `null` (article with no `eventFact` — projects as `fact: null`).
 */
type ArticleRow = EVENT_ARTICLES_QUERY_RESULT[number];
type ArticleFact = NonNullable<ArticleRow["fact"]>;
const makeArticleRow = (
  overrides: Partial<Omit<ArticleRow, "fact">> & {
    fact?: Partial<ArticleFact> | null;
  } = {},
): ArticleRow => {
  const { fact, ...rest } = overrides;
  const base: ArticleFact = {
    date: "2026-09-14",
    endDate: null,
    startTime: "10:00",
    location: "Sportpark Driesput, Elewijt",
    eventType: "Jeugdwerking",
    sessions: null,
  };
  return {
    id: "article-1",
    title: "Jeugdtornooi groot succes",
    slug: "jeugdtornooi-verslag",
    fact: fact === null ? null : { ...base, ...fact },
    ...rest,
  };
};

const makeEventDetailRow = (
  overrides: Partial<NonNullable<EVENT_BY_SLUG_QUERY_RESULT>> = {},
): NonNullable<EVENT_BY_SLUG_QUERY_RESULT> => {
  return {
    id: "event-1",
    updatedAt: "2026-04-01T12:00:00Z",
    title: "Spaghetti-avond",
    slug: "spaghetti-avond",
    eventType: "Clubevent",
    dateStart: "2026-04-15T18:00:00Z",
    dateEnd: "2026-04-15T22:00:00Z",
    location: "Sportpark Driesput, Elewijt",
    coverImageUrl: "https://cdn.sanity.io/event.webp",
    coverImageAlt: null,
    externalLink: { url: "https://tickets.example.com", label: "Tickets" },
    ...overrides,
  };
};

const makeFeaturedEventRow = (
  overrides: Partial<NonNullable<NEXT_FEATURED_EVENT_QUERY_RESULT>> = {},
): NonNullable<NEXT_FEATURED_EVENT_QUERY_RESULT> => {
  return {
    id: "event-2",
    title: "Seizoensopener",
    slug: "seizoensopener",
    eventType: "Clubevent",
    dateStart: "2026-08-01T14:00:00Z",
    dateEnd: null,
    location: "Sportpark Driesput, Elewijt",
    href: "#",
    coverImageUrl: "https://cdn.sanity.io/featured.webp",
    featuredOnHome: true,
    ...overrides,
  };
};

describe("EventRepository", () => {
  describe("findAll", () => {
    it("returns GROQ projection shape directly — no post-fetch transform", async () => {
      const row = makeEventRow();
      mockFetch.mockResolvedValueOnce([row]);

      const events = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* EventRepository;
          return yield* repo.findAll();
        }),
      );

      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        id: "event-1",
        title: "Spaghetti-avond",
        dateStart: "2026-04-15T18:00:00Z",
        dateEnd: "2026-04-15T22:00:00Z",
        href: "https://tickets.example.com",
        coverImageUrl: "https://cdn.sanity.io/event.webp",
        featuredOnHome: false,
      });
    });

    it("GROQ coalesce handles nulls — title defaults to empty string, href to #", async () => {
      mockFetch.mockResolvedValueOnce([
        makeEventRow({
          title: "",
          dateEnd: null,
          href: "#",
          coverImageUrl: null,
        }),
      ]);

      const [e] = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* EventRepository;
          return yield* repo.findAll();
        }),
      );

      expect(e.title).toBe("");
      expect(e.dateEnd).toBeNull();
      expect(e.href).toBe("#");
      expect(e.coverImageUrl).toBeNull();
    });

    it("projects eventType and location, passing nulls through untouched", async () => {
      mockFetch.mockResolvedValueOnce([
        makeEventRow({ eventType: "Jeugdwerking", location: "Kantine" }),
        makeEventRow({ eventType: null, location: null }),
      ]);

      const [typed, untyped] = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* EventRepository;
          return yield* repo.findAll();
        }),
      );

      expect(typed.eventType).toBe("Jeugdwerking");
      expect(typed.location).toBe("Kantine");
      expect(untyped.eventType).toBeNull();
      expect(untyped.location).toBeNull();
    });

    it("queries upcoming-only events ordered by start date", () => {
      // The filter runs in GROQ (fetch is mocked here), so guard the query
      // shape directly: upcoming-only on coalesce(dateEnd, dateStart) against
      // Brussels midnight keeps in-progress multi-day events and single-moment
      // events visible through the end of their last day (#3478).
      expect(EVENTS_QUERY).toContain(
        "dateTime(coalesce(dateEnd, dateStart)) >= dateTime($dayStart)",
      );
      expect(EVENTS_QUERY).not.toContain("now()");
      expect(EVENTS_QUERY).toContain("order(dateStart asc)");
      expect(EVENTS_QUERY).toContain("eventType");
      expect(EVENTS_QUERY).toContain("location");
    });
  });

  describe("$dayStart (#3478)", () => {
    afterEach(() => {
      vi.useRealTimers();
      mockFetch.mockReset();
    });

    it("findAll passes Brussels midnight as a UTC ISO $dayStart", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      // 23:30 UTC on 16 Oct is 01:30 on 17 Oct in Brussels (CEST, +02:00).
      vi.setSystemTime(new Date("2026-10-16T23:30:00Z"));
      mockFetch.mockResolvedValueOnce([]);

      await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* EventRepository;
          return yield* repo.findAll();
        }),
      );

      expect(mockFetch).toHaveBeenCalledWith(EVENTS_QUERY, {
        dayStart: "2026-10-16T22:00:00.000Z",
      });
    });

    it("findUpcomingForList passes $dayStart to the events query too", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-10-17T12:00:00Z"));
      mockFetch.mockResolvedValue([]);

      await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* EventRepository;
          return yield* repo.findUpcomingForList();
        }),
      );

      expect(mockFetch).toHaveBeenCalledWith(EVENTS_QUERY, {
        dayStart: "2026-10-16T22:00:00.000Z",
      });
    });

    it.each([
      ["findAll", (repo: EventRepository["Service"]) => repo.findAll()],
      [
        "findUpcomingForList",
        (repo: EventRepository["Service"]) => repo.findUpcomingForList(),
      ],
    ])(
      "keeps an all-day event that starts at local midnight today (%s)",
      async (_name, call) => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date("2026-10-17T15:00:00Z"));
        mockFetch.mockResolvedValue([]);

        await runWithRepo(
          Effect.gen(function* () {
            const repo = yield* EventRepository;
            return yield* call(repo);
          }),
        );

        // What actually reached Sanity: the live query text and its params.
        const eventsCall = mockFetch.mock.calls.find(
          ([query]) =>
            typeof query === "string" && query.includes('_type == "event"'),
        );
        expect(eventsCall).toBeDefined();
        const [query, params] = eventsCall as [string, { dayStart: string }];
        expect(query).toContain(
          "dateTime(coalesce(dateEnd, dateStart)) >= dateTime($dayStart)",
        );
        expect(query).not.toContain("now()");
        expect(params.dayStart).toBe("2026-10-16T22:00:00.000Z");

        // An all-day event without dateEnd, starting at Brussels midnight today,
        // passes `>= $dayStart` — and the old `>= now()` would have dropped it.
        const allDayStart = "2026-10-16T22:00:00Z";
        expect(Date.parse(allDayStart)).toBeGreaterThanOrEqual(
          Date.parse(params.dayStart),
        );
        expect(Date.parse(allDayStart)).toBeLessThan(Date.now());
      },
    );
  });

  describe("findNextFeatured", () => {
    it("returns null when no upcoming events", async () => {
      mockFetch.mockResolvedValueOnce(null);

      const result = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* EventRepository;
          return yield* repo.findNextFeatured();
        }),
      );

      expect(result).toBeNull();
    });

    it("returns GROQ projection shape directly for featured event", async () => {
      mockFetch.mockResolvedValueOnce(makeFeaturedEventRow());

      const result = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* EventRepository;
          return yield* repo.findNextFeatured();
        }),
      );

      expect(result).toMatchObject({
        id: "event-2",
        title: "Seizoensopener",
        slug: "seizoensopener",
        dateStart: "2026-08-01T14:00:00Z",
        dateEnd: null,
        href: "#",
        coverImageUrl: "https://cdn.sanity.io/featured.webp",
        featuredOnHome: true,
      });
    });
  });

  describe("findBySlug", () => {
    it("returns null when no event matches the slug", async () => {
      mockFetch.mockResolvedValueOnce(null);

      const result = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* EventRepository;
          return yield* repo.findBySlug("missing");
        }),
      );

      expect(result).toBeNull();
    });

    it("returns the detail projection including externalLink for matching slug", async () => {
      mockFetch.mockResolvedValueOnce(makeEventDetailRow());

      const result = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* EventRepository;
          return yield* repo.findBySlug("spaghetti-avond");
        }),
      );

      expect(result).toMatchObject({
        id: "event-1",
        slug: "spaghetti-avond",
        title: "Spaghetti-avond",
        externalLink: { url: "https://tickets.example.com", label: "Tickets" },
      });
    });

    it("preserves null externalLink when the field is absent", async () => {
      mockFetch.mockResolvedValueOnce(
        makeEventDetailRow({ externalLink: null }),
      );

      const result = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* EventRepository;
          return yield* repo.findBySlug("spaghetti-avond");
        }),
      );

      expect(result?.externalLink).toBeNull();
    });
  });

  describe("findEventsForShare (#3540)", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("reads from Brussels midnight 7 days ago, with an empty slug when there is no deep link", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-10-17T10:00:00Z"));
      mockFetch.mockResolvedValueOnce({ list: [], picked: null });

      await runWithRepo(findEventsForShare(undefined));

      expect(mockFetch).toHaveBeenCalledWith(expect.any(String), {
        since: "2026-10-09T22:00:00.000Z",
        slug: "",
      });
    });
  });

  describe("findUpcomingForList", () => {
    it("fetches both sources and returns one merged, chronologically-sorted feed", async () => {
      // Two concurrent fetches (Effect.all) — route by query identity, not call
      // order, since the requests race.
      mockFetch.mockImplementation((query: string) => {
        if (query === EVENTS_QUERY)
          return Promise.resolve([
            makeEventRow({
              id: "event-late",
              slug: "seizoensafsluiter",
              dateStart: "2026-09-20T18:00:00Z",
              dateEnd: null,
            }),
          ]);
        if (query === EVENT_ARTICLES_QUERY)
          return Promise.resolve([
            makeArticleRow({
              id: "article-early",
              fact: { date: "2026-09-14" },
            }),
          ]);
        return Promise.resolve(null);
      });

      try {
        const feed = await runWithRepo(
          Effect.gen(function* () {
            const repo = yield* EventRepository;
            return yield* repo.findUpcomingForList();
          }),
        );

        expect(feed.map((item) => item.id)).toEqual([
          "article-early",
          "event-late",
        ]);
        expect(feed.map((item) => item.source)).toEqual(["article", "event"]);
        expect(feed[0]?.href).toBe("/nieuws/jeugdtornooi-verslag");
        expect(feed[1]?.href).toBe("/evenementen/seizoensafsluiter");
      } finally {
        mockFetch.mockReset();
      }
    });
  });
});

describe("EVENT_ARTICLES_QUERY", () => {
  it("selects upcoming event-articles by their eventFact date within the publish window", () => {
    expect(EVENT_ARTICLES_QUERY).toContain('articleType == "event"');
    // Upcoming is gated on the first eventFact's date, against the Brussels
    // $today param (not now()) so a same-day all-day event stays in the list.
    expect(EVENT_ARTICLES_QUERY).toContain(
      'coalesce(body[_type == "eventFact"][0].endDate, body[_type == "eventFact"][0].date) >= $today',
    );
    // Only published, non-unpublished articles surface (mirrors ARTICLES_QUERY).
    expect(EVENT_ARTICLES_QUERY).toContain("publishedAt <= now()");
    expect(EVENT_ARTICLES_QUERY).toContain(
      "(!defined(unpublishAt) || unpublishAt > now())",
    );
  });
});

describe("mergeEventFeed", () => {
  it("orders event docs and event articles together by date, regardless of source", () => {
    const feed = mergeEventFeed(
      [
        makeEventRow({
          id: "e-mid",
          slug: "e-mid",
          dateStart: "2026-09-15T18:00:00Z",
          dateEnd: null,
        }),
        makeEventRow({
          id: "e-last",
          slug: "e-last",
          dateStart: "2026-09-25T18:00:00Z",
          dateEnd: null,
        }),
      ],
      [
        makeArticleRow({ id: "a-first", fact: { date: "2026-09-10" } }),
        makeArticleRow({ id: "a-third", fact: { date: "2026-09-20" } }),
      ],
    );

    expect(feed.map((item) => item.id)).toEqual([
      "a-first",
      "e-mid",
      "a-third",
      "e-last",
    ]);
  });

  it("links event docs to /evenementen/[slug] and event articles to /nieuws/[slug]", () => {
    const [art, evt] = mergeEventFeed(
      [makeEventRow({ id: "e", slug: "spaghetti-avond" })],
      [makeArticleRow({ id: "a", slug: "jeugdtornooi-verslag" })],
    ).sort((x, y) => (x.source < y.source ? -1 : 1)); // "article" < "event"

    expect(art).toMatchObject({
      source: "article",
      href: "/nieuws/jeugdtornooi-verslag",
    });
    expect(evt).toMatchObject({
      source: "event",
      href: "/evenementen/spaghetti-avond",
    });
  });

  it("carries the article's eventType + location from its eventFact block", () => {
    const [item] = mergeEventFeed(
      [],
      [
        makeArticleRow({
          fact: { eventType: "Supportersactiviteit", location: "De Kantine" },
        }),
      ],
    );

    expect(item).toMatchObject({
      eventType: "Supportersactiviteit",
      location: "De Kantine",
    });
  });

  it("derives the article start from eventFact date + startTime (Brussels wall-clock)", () => {
    const [timed] = mergeEventFeed(
      [],
      [makeArticleRow({ fact: { date: "2026-09-14", startTime: "18:30" } })],
    );

    const dt = parseEventDateTime(timed!.dateStart);
    expect(dt.toFormat("yyyy-MM-dd")).toBe("2026-09-14");
    expect(dt.toFormat("HH:mm")).toBe("18:30");
  });

  it("treats a start-time-less article as all-day — local midnight, so <TicketStub> omits the time", () => {
    const [allDay] = mergeEventFeed(
      [],
      [makeArticleRow({ fact: { date: "2026-09-14", startTime: null } })],
    );

    const dt = parseEventDateTime(allDay!.dateStart);
    expect(dt.toFormat("yyyy-MM-dd")).toBe("2026-09-14");
    expect(dt.toFormat("HH:mm")).toBe("00:00");
  });

  it("sorts an event with an unparseable dateStart to the end instead of poisoning the order", () => {
    const feed = mergeEventFeed(
      [
        makeEventRow({ id: "broken", slug: "broken", dateStart: "" }),
        makeEventRow({
          id: "valid",
          slug: "valid",
          dateStart: "2026-09-12T18:00:00Z",
        }),
      ],
      [],
    );

    expect(feed.map((item) => item.id)).toEqual(["valid", "broken"]);
  });

  it("keeps an article with a malformed startTime as all-day rather than dropping it", () => {
    const [item] = mergeEventFeed(
      [],
      // "99:99" passes a naive \d{2}:\d{2} check but is not a real time — it
      // must fall back to all-day (00:00), not poison the date and drop the row.
      [makeArticleRow({ fact: { date: "2026-09-14", startTime: "99:99" } })],
    );

    expect(item?.id).toBe("article-1");
    const dt = parseEventDateTime(item!.dateStart);
    expect(dt.toFormat("yyyy-MM-dd")).toBe("2026-09-14");
    expect(dt.toFormat("HH:mm")).toBe("00:00");
  });

  it("drops article rows whose eventFact has no resolvable date", () => {
    const feed = mergeEventFeed(
      [makeEventRow({ id: "kept", slug: "kept" })],
      [
        makeArticleRow({ id: "no-date", fact: { date: null } }),
        makeArticleRow({ id: "no-fact", fact: null }),
      ],
    );

    expect(feed.map((item) => item.id)).toEqual(["kept"]);
  });
});

describe("an event article with a per-day schedule, in the calendar feed (#3906)", () => {
  // The Initiator/UEFA C course: 13 Mondays, not one span from first to last.
  const mondays = [
    "2027-01-25",
    "2027-02-01",
    "2027-02-15",
    "2027-02-22",
    "2027-03-01",
    "2027-03-08",
    "2027-03-15",
    "2027-03-22",
    "2027-04-12",
    "2027-04-19",
    "2027-04-26",
    "2027-05-03",
    "2027-05-10",
  ];
  type Session = NonNullable<ArticleFact["sessions"]>[number];
  const session = (
    date: string,
    startTime: string | null = null,
    endTime: string | null = null,
  ): Session => ({ _key: `k-${date}-${startTime}`, date, startTime, endTime });
  const feed = (sessions: Session[]) =>
    buildIcalFeed(
      [],
      mergeEventFeed(
        [],
        [
          makeArticleRow({
            fact: {
              date: "2027-01-25",
              endDate: "2027-05-10",
              startTime: null,
              sessions,
            },
          }),
        ],
      ),
      "matches-and-events",
    ).replace(/\r\n /g, "");

  it("emits one timed VEVENT per session, never one all-day span", () => {
    const ics = feed(mondays.map((date) => session(date, "18:30", "22:30")));

    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(13);
    expect(ics).not.toContain("VALUE=DATE");
    expect(ics).toContain("DTSTART;TZID=Europe/Brussels:20270125T183000");
    expect(ics).toContain("DTEND;TZID=Europe/Brussels:20270510T223000");
    // Each session needs its own UID, or a calendar app keeps only one.
    expect(new Set(ics.match(/^UID:.*$/gm))).toHaveProperty("size", 13);
  });

  it("gives two sessions on the same day and hour two UIDs", () => {
    const ics = feed([
      { ...session("2027-01-25"), _key: "a" },
      { ...session("2027-01-25"), _key: "b" },
    ]);

    expect(new Set(ics.match(/^UID:.*$/gm))).toHaveProperty("size", 2);
  });

  it("makes a session without hours an all-day entry on that one day", () => {
    const ics = feed([session("2027-01-25"), session("2027-02-01")]);

    expect(ics).toContain("DTSTART;VALUE=DATE:20270125");
    expect(ics).toContain("DTEND;VALUE=DATE:20270126");
    expect(ics).not.toContain("DTEND;VALUE=DATE:20270511");
  });

  it("makes a session with an end but no valid start all-day, never a block from midnight", () => {
    const ics = feed([
      session("2027-02-01", "18u30", "22:30"),
      session("2027-02-08", null, "22:30"),
    ]);

    expect(ics).toContain("DTSTART;VALUE=DATE:20270201");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270208");
    expect(ics).not.toContain("T000000");
  });

  it("ends a session that runs past midnight on the next day", () => {
    const ics = feed([session("2027-03-06", "20:00", "01:00")]);

    expect(ics).toContain("DTSTART;TZID=Europe/Brussels:20270306T200000");
    expect(ics).toContain("DTEND;TZID=Europe/Brussels:20270307T010000");
  });
});

describe("EVENT_ARTICLES_QUERY keeps a per-day schedule while a session is ahead (#3906)", () => {
  it("also matches an article whose later sessions are today or after", () => {
    expect(EVENT_ARTICLES_QUERY).toContain(
      'count(body[_type == "eventFact"][0].sessions[date >= $today]) > 0',
    );
  });
});
