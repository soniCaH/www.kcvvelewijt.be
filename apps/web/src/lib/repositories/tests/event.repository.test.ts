/**
 * `findNextFeaturedEvent` over `SanityService.layerTest` (#3994): the rows are
 * typed by Sanity typegen, and the time comes from the `Clock`.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import {
  NEXT_FEATURED_EVENT_QUERY,
  findNextFeaturedEvent,
} from "../event.repository";
import { SanityService } from "../../sanity/sanity-service";
import type { NEXT_FEATURED_EVENT_QUERY_RESULT } from "../../sanity/sanity.types";

const featuredEventRow: NonNullable<NEXT_FEATURED_EVENT_QUERY_RESULT> = {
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
};

const find = (row: NEXT_FEATURED_EVENT_QUERY_RESULT) =>
  findNextFeaturedEvent().pipe(
    Effect.provide(
      SanityService.layerTest({ [NEXT_FEATURED_EVENT_QUERY]: row }),
    ),
  );

describe("findNextFeaturedEvent", () => {
  it.effect("returns null when no upcoming events", () =>
    Effect.gen(function* () {
      expect(yield* find(null)).toBeNull();
    }),
  );

  it.effect("returns GROQ projection shape directly for featured event", () =>
    Effect.gen(function* () {
      expect(yield* find(featuredEventRow)).toEqual(featuredEventRow);
    }),
  );

  it.effect("asks for the events after the clock's now", () =>
    Effect.gen(function* () {
      const sent: Record<string, unknown>[] = [];
      yield* TestClock.setTime(Date.parse("2026-09-15T12:00:00Z"));
      yield* findNextFeaturedEvent().pipe(
        Effect.provide(
          SanityService.layerTest({
            [NEXT_FEATURED_EVENT_QUERY]: (params) => {
              sent.push(params);
              return Effect.succeed(null);
            },
          }),
        ),
      );
      expect(sent).toEqual([{ now: "2026-09-15T12:00:00.000Z" }]);
    }),
  );
});
