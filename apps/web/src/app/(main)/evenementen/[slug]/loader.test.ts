/**
 * The event detail loader over `SanityService.layerTest` (#3992, ADR 0003):
 * the rows are typed by Sanity typegen, and the real mappers and
 * `mergeRelatedRow` run; Sanity is the edge.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
  EVENTS_QUERY,
  type EventDetailVM,
} from "@/lib/repositories/event.repository";
import { GALLERIES_BY_EVENT_QUERY } from "@/lib/repositories/photoGallery.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type {
  EVENTS_QUERY_RESULT,
  GALLERIES_BY_EVENT_QUERY_RESULT,
} from "@/lib/sanity/sanity.types";
import { loadEventPage } from "./loader";

const event = (over: Partial<EventDetailVM> = {}): EventDetailVM => ({
  id: "event-1",
  updatedAt: "2026-04-01T12:00:00Z",
  title: "Spaghetti-avond",
  slug: "spaghetti-avond",
  eventType: "Clubevent",
  dateStart: "2026-04-15T18:00:00Z",
  dateEnd: null,
  location: "Sportpark Driesput, Elewijt",
  coverImageUrl: null,
  coverImageAlt: null,
  externalLink: null,
  ...over,
});

const eventRow = (
  over: Partial<EVENTS_QUERY_RESULT[number]> = {},
): EVENTS_QUERY_RESULT[number] => ({
  id: "event-2",
  title: "Kerstmarkt",
  slug: "kerstmarkt",
  eventType: "Clubevent",
  dateStart: "2026-12-12T10:00:00Z",
  dateEnd: null,
  location: "Sportpark Driesput, Elewijt",
  href: "#",
  coverImageUrl: null,
  featuredOnHome: false,
  ...over,
});

const galleryRow = (
  over: Partial<GALLERIES_BY_EVENT_QUERY_RESULT[number]> = {},
): GALLERIES_BY_EVENT_QUERY_RESULT[number] => ({
  id: "gallery-1",
  title: "Spaghetti 2025",
  slug: "spaghetti-2025",
  publishedAt: "2025-04-16",
  imageCount: 12,
  coverUrl: "https://cdn.sanity.io/gallery.jpg",
  coverLqip: null,
  ...over,
});

const load = (
  e: EventDetailVM,
  rows: {
    events?: EVENTS_QUERY_RESULT;
    galleries?: GALLERIES_BY_EVENT_QUERY_RESULT;
  } = {},
) =>
  loadEventPage(e).pipe(
    Effect.provide(
      SanityService.layerTest({
        [EVENTS_QUERY]: rows.events ?? [],
        [GALLERIES_BY_EVENT_QUERY]: rows.galleries ?? [],
      }),
    ),
  );

describe("loadEventPage", () => {
  it.effect(
    "hands the event to the view as it was read, with its canonical URL",
    () =>
      Effect.gen(function* () {
        const e = event();
        const data = yield* load(e);

        expect(data.event).toBe(e);
        expect(data.canonicalUrl).toMatch(/\/evenementen\/spaghetti-avond$/);
      }),
  );

  it.effect("puts the linked galleries above the other upcoming events", () =>
    Effect.gen(function* () {
      const data = yield* load(event(), {
        events: [eventRow()],
        galleries: [galleryRow()],
      });

      expect(data.relatedRowItems.map((item) => item.title)).toEqual([
        "Spaghetti 2025",
        "Kerstmarkt",
      ]);
    }),
  );

  it.effect("leaves the event itself out of its own siblings", () =>
    Effect.gen(function* () {
      const data = yield* load(event(), {
        events: [
          eventRow({ id: "event-1", title: "Spaghetti-avond" }),
          eventRow(),
        ],
      });

      expect(data.relatedRowItems.map((item) => item.title)).toEqual([
        "Kerstmarkt",
      ]);
    }),
  );

  it.effect("asks for the galleries of this event's id", () =>
    Effect.gen(function* () {
      const asked: Record<string, unknown>[] = [];
      yield* loadEventPage(event()).pipe(
        Effect.provide(
          SanityService.layerTest({
            [EVENTS_QUERY]: [],
            [GALLERIES_BY_EVENT_QUERY]: (params) => {
              asked.push(params);
              return Effect.succeed([]);
            },
          }),
        ),
      );

      expect(asked).toEqual([{ eventId: "event-1" }]);
    }),
  );

  it.effect("renders the event without galleries when their read fails", () =>
    Effect.gen(function* () {
      const data = yield* loadEventPage(event()).pipe(
        Effect.provide(
          SanityService.layerTest({
            [EVENTS_QUERY]: [eventRow()],
            [GALLERIES_BY_EVENT_QUERY]: () =>
              Effect.fail(new SanityReadError({ cause: new Error("down") })),
          }),
        ),
      );

      expect(data.relatedRowItems.map((item) => item.title)).toEqual([
        "Kerstmarkt",
      ]);
    }),
  );

  it.effect(
    "renders the event with its galleries, and no siblings, when the upcoming events cannot be read",
    () =>
      Effect.gen(function* () {
        const e = event();
        const data = yield* loadEventPage(e).pipe(
          Effect.provide(
            SanityService.layerTest({
              [EVENTS_QUERY]: () =>
                Effect.fail(new SanityReadError({ cause: new Error("down") })),
              [GALLERIES_BY_EVENT_QUERY]: [galleryRow()],
            }),
          ),
        );

        expect(data.event).toBe(e);
        expect(data.relatedRowItems.map((item) => item.title)).toEqual([
          "Spaghetti 2025",
        ]);
      }),
  );

  it.effect("has no JSON-LD input for an event without a place (#3910)", () =>
    Effect.gen(function* () {
      const withPlace = yield* load(event());
      const withoutPlace = yield* load(event({ location: null }));

      expect(withPlace.eventJsonLdInput).toMatchObject({
        name: "Spaghetti-avond",
        location: "Sportpark Driesput, Elewijt",
      });
      expect(withoutPlace.eventJsonLdInput).toBeUndefined();
    }),
  );
});
