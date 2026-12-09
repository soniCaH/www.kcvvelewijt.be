/**
 * The gallery detail loader over `BffService.layerTest` (#3994, ADR 0003): the
 * real mappers and `mergeRelatedRow` run; the BFF is the edge.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
  BffError,
  BffService,
  type BffServiceInterface,
} from "@/lib/effect/bff-service";
import type { GalleryDetailVM } from "@/lib/repositories/photoGallery.repository";
import { loadGalleryPage } from "./loader";

const gallery = (over: Partial<GalleryDetailVM> = {}): GalleryDetailVM => ({
  id: "gallery-1",
  updatedAt: "2026-09-02T10:00:00Z",
  title: "KCVV - Perk",
  slug: "kcvv-perk",
  publishedAt: "2026-09-01",
  descriptionText: "",
  descriptionRich: null,
  images: [],
  linkedEvent: null,
  ...over,
});

const linkedEvent: NonNullable<GalleryDetailVM["linkedEvent"]> = {
  id: "event-1",
  title: "Jeugdwedstrijddag",
  slug: "jeugdwedstrijddag",
  dateStart: "2026-09-05T09:00:00Z",
  dateEnd: null,
  coverImageUrl: "https://cdn.sanity.io/event.jpg",
};

const related = [
  {
    id: "article-1",
    slug: "zege-tegen-perk",
    type: "article" as const,
    score: 0.9,
    title: "Zege tegen Perk",
    excerpt: "KCVV wint.",
    imageUrl: null,
  },
];

const load = (
  g: GalleryDetailVM,
  getRelated: BffServiceInterface["getRelated"],
) =>
  loadGalleryPage(g).pipe(Effect.provide(BffService.layerTest({ getRelated })));

describe("loadGalleryPage", () => {
  it.effect("hands the gallery to the view as it was read", () =>
    Effect.gen(function* () {
      const g = gallery();
      const data = yield* load(g, () => Effect.succeed([]));
      expect(data.gallery).toBe(g);
    }),
  );

  it.effect("asks the BFF for the content nearest to this gallery", () =>
    Effect.gen(function* () {
      const asked: string[] = [];
      yield* loadGalleryPage(gallery()).pipe(
        Effect.provide(
          BffService.layerTest({
            getRelated: (id) => {
              asked.push(id);
              return Effect.succeed([]);
            },
          }),
        ),
      );
      expect(asked).toEqual(["gallery-1"]);
    }),
  );

  it.effect(
    "puts the documented event first, then the BFF's nearest content",
    () =>
      Effect.gen(function* () {
        const { relatedRowItems } = yield* load(gallery({ linkedEvent }), () =>
          Effect.succeed(related),
        );
        expect(relatedRowItems.map((item) => item.href)).toEqual([
          "/evenementen/jeugdwedstrijddag",
          "/nieuws/zege-tegen-perk",
        ]);
        expect(relatedRowItems[0]).toMatchObject({
          badge: "EVENEMENT",
          analyticsSource: "domain",
        });
      }),
  );

  it.effect("shows a linked event with no start date, without a date", () =>
    Effect.gen(function* () {
      const { relatedRowItems } = yield* load(
        gallery({ linkedEvent: { ...linkedEvent, dateStart: "" } }),
        () => Effect.succeed([]),
      );
      expect(relatedRowItems).toHaveLength(1);
      expect(relatedRowItems[0]?.date).toBeUndefined();
    }),
  );

  it.effect("drops a linked event that has no slug or no title", () =>
    Effect.gen(function* () {
      const noSlug = yield* load(
        gallery({ linkedEvent: { ...linkedEvent, slug: "" } }),
        () => Effect.succeed([]),
      );
      const noTitle = yield* load(
        gallery({ linkedEvent: { ...linkedEvent, title: "" } }),
        () => Effect.succeed([]),
      );
      expect(noSlug.relatedRowItems).toEqual([]);
      expect(noTitle.relatedRowItems).toEqual([]);
    }),
  );

  it.effect(
    "renders the gallery without a related row when the BFF read fails",
    () =>
      Effect.gen(function* () {
        const data = yield* load(gallery({ linkedEvent }), () =>
          Effect.fail(new BffError({ reason: "transient" })),
        );
        // The section degrades, the domain tier still stands.
        expect(data.relatedRowItems.map((item) => item.href)).toEqual([
          "/evenementen/jeugdwedstrijddag",
        ]);
      }),
  );

  it.effect("survives a defect in the BFF read too", () =>
    Effect.gen(function* () {
      const data = yield* load(gallery(), () => Effect.die(new Error("boom")));
      expect(data.relatedRowItems).toEqual([]);
    }),
  );
});
