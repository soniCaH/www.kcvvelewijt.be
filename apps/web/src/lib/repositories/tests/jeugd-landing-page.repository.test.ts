/**
 * `findEditorialCards` over `SanityService.layerTest` (#3994): the rows are
 * typed by Sanity typegen.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
  JEUGD_LANDING_PAGE_QUERY,
  findEditorialCards,
  type EditorialCardConfig,
} from "../jeugd-landing-page.repository";
import { SanityService } from "../../sanity/sanity-service";
import type { JEUGD_LANDING_PAGE_QUERY_RESULT } from "../../sanity/sanity.types";

type CardRow = NonNullable<
  NonNullable<JEUGD_LANDING_PAGE_QUERY_RESULT>["editorialCards"]
>[number];

const makeCard = (overrides: Partial<CardRow> = {}): CardRow => ({
  tag: "Aansluiten",
  title: "Word lid van KCVV",
  description: "Nieuwe spelers zijn altijd welkom.",
  arrowText: "Schrijf je in",
  href: "/club/inschrijven",
  imageUrl: "https://cdn.sanity.io/aansluiten.webp",
  position: "medium",
  cardType: "nav",
  ...overrides,
});

const read = (row: JEUGD_LANDING_PAGE_QUERY_RESULT) =>
  findEditorialCards().pipe(
    Effect.provide(
      SanityService.layerTest({ [JEUGD_LANDING_PAGE_QUERY]: row }),
    ),
  );

describe("findEditorialCards", () => {
  it.effect("returns null when the Sanity document does not exist", () =>
    Effect.gen(function* () {
      expect(yield* read(null)).toBeNull();
    }),
  );

  it.effect("returns null when editorialCards field is null", () =>
    Effect.gen(function* () {
      expect(yield* read({ editorialCards: null })).toBeNull();
    }),
  );

  it.effect("returns null (not []) when editorialCards is an empty array", () =>
    Effect.gen(function* () {
      expect(yield* read({ editorialCards: [] })).toBeNull();
    }),
  );

  it.effect("maps a nav card correctly", () =>
    Effect.gen(function* () {
      const result = yield* read({ editorialCards: [makeCard()] });

      expect(result).toEqual<EditorialCardConfig[]>([
        {
          tag: "Aansluiten",
          title: "Word lid van KCVV",
          description: "Nieuwe spelers zijn altijd welkom.",
          arrowText: "Schrijf je in",
          href: "/club/inschrijven",
          imageUrl: "https://cdn.sanity.io/aansluiten.webp",
          position: "medium",
          cardType: "nav",
        },
      ]);
    }),
  );

  it.effect("maps an article slot card correctly", () =>
    Effect.gen(function* () {
      const result = yield* read({
        editorialCards: [
          makeCard({
            tag: null,
            title: null,
            description: null,
            arrowText: null,
            href: null,
            imageUrl: null,
            position: "featured",
            cardType: "article",
          }),
        ],
      });

      expect(result).toEqual<EditorialCardConfig[]>([
        {
          tag: null,
          title: null,
          description: null,
          arrowText: null,
          href: null,
          imageUrl: null,
          position: "featured",
          cardType: "article",
        },
      ]);
    }),
  );

  it.effect("maps multiple cards preserving order", () =>
    Effect.gen(function* () {
      const result = yield* read({
        editorialCards: [
          makeCard({ cardType: "article", position: "featured" }),
          makeCard({
            tag: "Visie",
            title: "Onze jeugdvisie",
            position: "third",
          }),
          makeCard({ cardType: "article", position: "medium" }),
        ],
      });

      expect(result?.map((card) => [card.cardType, card.tag])).toEqual([
        ["article", "Aansluiten"],
        ["nav", "Visie"],
        ["article", "Aansluiten"],
      ]);
    }),
  );

  it.effect("skips cards with unknown position values", () =>
    Effect.gen(function* () {
      const result = yield* read({
        editorialCards: [
          makeCard({ position: "featured" }),
          // card with null position is invalid - should be skipped
          makeCard({ position: null }),
        ],
      });

      expect(result?.map((card) => card.position)).toEqual(["featured"]);
    }),
  );
});
