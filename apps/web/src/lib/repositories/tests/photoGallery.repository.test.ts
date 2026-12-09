/**
 * The photo gallery queries over `SanityService.layerTest` (#3994): the rows
 * are typed by Sanity typegen, and a handler records what each query sends.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
  GALLERIES_BY_EVENT_QUERY,
  GALLERIES_BY_MATCH_QUERY,
  GALLERIES_QUERY,
  GALLERY_BY_SLUG_QUERY,
  findGalleriesByLinkedEvent,
  findGalleriesByLinkedMatch,
  findGalleriesPaginated,
  findGalleryBySlug,
} from "../photoGallery.repository";
import {
  SanityService,
  type GroqCacheOptions,
} from "../../sanity/sanity-service";
import type {
  GALLERIES_QUERY_RESULT,
  GALLERY_BY_SLUG_QUERY_RESULT,
} from "../../sanity/sanity.types";

const card: GALLERIES_QUERY_RESULT[number] = {
  id: "g1",
  title: "KCVV - Perk",
  slug: "kcvv-perk",
  publishedAt: "2026-09-01",
  imageCount: 12,
  coverUrl: "https://cdn.sanity.io/cover.jpg",
  coverLqip: null,
};

const detail: NonNullable<GALLERY_BY_SLUG_QUERY_RESULT> = {
  id: "g1",
  updatedAt: "2026-09-02T10:00:00Z",
  title: "KCVV - Perk",
  slug: "kcvv-perk",
  publishedAt: "2026-09-01",
  descriptionText: "Foto's van de wedstrijd",
  descriptionRich: null,
  images: [],
  linkedEvent: null,
};

const GALLERY_CACHE: GroqCacheOptions = {
  revalidate: 60 * 60 * 24,
  tags: ["galleries"],
};

type Sent = Array<[Record<string, unknown>, GroqCacheOptions | undefined]>;

describe("findGalleriesPaginated", () => {
  it.effect(
    "reads the window from offset to offset + limit, tagged galleries",
    () =>
      Effect.gen(function* () {
        const sent: Sent = [];
        const galleries = yield* findGalleriesPaginated({
          offset: 24,
          limit: 13,
        }).pipe(
          Effect.provide(
            SanityService.layerTest({
              [GALLERIES_QUERY]: (params, cache) => {
                sent.push([params, cache]);
                return Effect.succeed([card]);
              },
            }),
          ),
        );

        expect(galleries).toEqual([card]);
        expect(sent).toEqual([[{ offset: 24, end: 37 }, GALLERY_CACHE]]);
      }),
  );
});

describe("findGalleryBySlug", () => {
  const find = (row: GALLERY_BY_SLUG_QUERY_RESULT) =>
    findGalleryBySlug("kcvv-perk").pipe(
      Effect.provide(SanityService.layerTest({ [GALLERY_BY_SLUG_QUERY]: row })),
    );

  it.effect("returns the gallery as the query projects it", () =>
    Effect.gen(function* () {
      expect(yield* find(detail)).toEqual(detail);
    }),
  );

  it.effect("returns null for an unknown slug", () =>
    Effect.gen(function* () {
      expect(yield* find(null)).toBeNull();
    }),
  );

  it.effect("asks for the slug and leaves caching to the route", () =>
    Effect.gen(function* () {
      const sent: Sent = [];
      yield* findGalleryBySlug("kcvv-perk").pipe(
        Effect.provide(
          SanityService.layerTest({
            [GALLERY_BY_SLUG_QUERY]: (params, cache) => {
              sent.push([params, cache]);
              return Effect.succeed(null);
            },
          }),
        ),
      );

      expect(sent).toEqual([[{ slug: "kcvv-perk" }, undefined]]);
    }),
  );
});

describe("the linked galleries", () => {
  it.effect("reads the galleries of one PSD match, tagged galleries", () =>
    Effect.gen(function* () {
      const sent: Sent = [];
      const galleries = yield* findGalleriesByLinkedMatch("12345").pipe(
        Effect.provide(
          SanityService.layerTest({
            [GALLERIES_BY_MATCH_QUERY]: (params, cache) => {
              sent.push([params, cache]);
              return Effect.succeed([card]);
            },
          }),
        ),
      );

      expect(galleries).toEqual([card]);
      expect(sent).toEqual([[{ matchId: "12345" }, GALLERY_CACHE]]);
    }),
  );

  it.effect("reads the galleries of one event, tagged galleries", () =>
    Effect.gen(function* () {
      const sent: Sent = [];
      const galleries = yield* findGalleriesByLinkedEvent("event-1").pipe(
        Effect.provide(
          SanityService.layerTest({
            [GALLERIES_BY_EVENT_QUERY]: (params, cache) => {
              sent.push([params, cache]);
              return Effect.succeed([card]);
            },
          }),
        ),
      );

      expect(galleries).toEqual([card]);
      expect(sent).toEqual([[{ eventId: "event-1" }, GALLERY_CACHE]]);
    }),
  );
});
