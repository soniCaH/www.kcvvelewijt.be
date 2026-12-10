/**
 * The events list loader over `SanityService.layerTest` (#3992, ADR 0003): the
 * rows are typed by Sanity typegen and the real merge runs.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
  EVENTS_QUERY,
  EVENT_ARTICLES_QUERY,
} from "@/lib/repositories/event.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type {
  EVENTS_QUERY_RESULT,
  EVENT_ARTICLES_QUERY_RESULT,
} from "@/lib/sanity/sanity.types";
import { loadEvenementenPage } from "./loader";

const eventRow = (
  over: Partial<EVENTS_QUERY_RESULT[number]> = {},
): EVENTS_QUERY_RESULT[number] => ({
  id: "event-1",
  title: "Spaghetti-avond",
  slug: "spaghetti-avond",
  eventType: "Clubevent",
  dateStart: "2026-09-12T18:00:00Z",
  dateEnd: null,
  location: "Sportpark Driesput, Elewijt",
  href: "#",
  coverImageUrl: null,
  featuredOnHome: false,
  ...over,
});

const articleRow = (
  over: Partial<EVENT_ARTICLES_QUERY_RESULT[number]> = {},
): EVENT_ARTICLES_QUERY_RESULT[number] => ({
  id: "article-1",
  title: "Jeugdtornooi",
  slug: "jeugdtornooi-verslag",
  fact: {
    date: "2026-09-20",
    endDate: null,
    startTime: "10:00",
    location: "Sportpark Driesput, Elewijt",
    eventType: "Jeugdwerking",
    sessions: null,
  },
  ...over,
});

const load = (
  events: EVENTS_QUERY_RESULT,
  articles: EVENT_ARTICLES_QUERY_RESULT,
) =>
  loadEvenementenPage().pipe(
    Effect.provide(
      SanityService.layerTest({
        [EVENTS_QUERY]: events,
        [EVENT_ARTICLES_QUERY]: articles,
      }),
    ),
  );

describe("loadEvenementenPage", () => {
  it.effect("is an empty feed when nothing is coming up", () =>
    Effect.gen(function* () {
      expect(yield* load([], [])).toEqual({ events: [] });
    }),
  );

  it.effect(
    "merges event documents and event articles, linking each to its own page",
    () =>
      Effect.gen(function* () {
        const { events } = yield* load([eventRow()], [articleRow()]);

        expect(events.map(({ href, source }) => ({ href, source }))).toEqual([
          { href: "/evenementen/spaghetti-avond", source: "event" },
          { href: "/nieuws/jeugdtornooi-verslag", source: "article" },
        ]);
      }),
  );

  it.effect("fails with the Sanity read's own error when a read fails", () =>
    Effect.gen(function* () {
      const failure = yield* loadEvenementenPage().pipe(
        Effect.provide(
          SanityService.layerTest({
            [EVENTS_QUERY]: () =>
              Effect.fail(new SanityReadError({ cause: new Error("down") })),
            [EVENT_ARTICLES_QUERY]: [],
          }),
        ),
        Effect.flip,
      );

      expect(failure).toBeInstanceOf(SanityReadError);
    }),
  );
});
