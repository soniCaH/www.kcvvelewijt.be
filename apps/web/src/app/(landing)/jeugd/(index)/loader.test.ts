/**
 * The `/jeugd` loader over `SanityService.layerTest` (#3994, ADR 0003): the
 * rows are typed by Sanity typegen and the real repository mappers run.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { ARTICLES_PAGINATED_QUERY } from "@/lib/repositories/article.repository";
import { JEUGD_LANDING_PAGE_QUERY } from "@/lib/repositories/jeugd-landing-page.repository";
import { TEAMS_LANDING_QUERY } from "@/lib/repositories/team.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type {
  ARTICLES_PAGINATED_QUERY_RESULT,
  JEUGD_LANDING_PAGE_QUERY_RESULT,
  TEAMS_LANDING_QUERY_RESULT,
} from "@/lib/sanity/sanity.types";
import { loadJeugdPage } from "./loader";

const team = (
  over: Partial<TEAMS_LANDING_QUERY_RESULT[number]>,
): TEAMS_LANDING_QUERY_RESULT[number] => ({
  _id: "team",
  psdId: null,
  name: "KCVV Elewijt",
  displayName: null,
  slug: "kcvv-elewijt",
  age: "U13",
  division: null,
  divisionFull: null,
  tagline: null,
  teamImageUrl: null,
  staff: null,
  ...over,
});

const article: ARTICLES_PAGINATED_QUERY_RESULT[number] = {
  id: "a1",
  title: "Jeugdkamp",
  lead: "",
  slug: "jeugdkamp",
  publishedAt: "2026-09-01T10:00:00Z",
  featured: false,
  tags: ["Jeugd"],
  articleType: null,
  coverImageUrl: null,
};

const card = (
  over: Partial<
    NonNullable<
      NonNullable<JEUGD_LANDING_PAGE_QUERY_RESULT>["editorialCards"]
    >[number]
  >,
) => ({
  tag: "Aansluiten",
  title: "Word lid",
  description: null,
  arrowText: null,
  href: "/club/word-lid",
  imageUrl: null,
  position: "medium" as const,
  cardType: "nav" as const,
  ...over,
});

const down = () => Effect.fail(new SanityReadError({ cause: "down" }));

const load = (answers: {
  teams?: TEAMS_LANDING_QUERY_RESULT | typeof down;
  articles?: ARTICLES_PAGINATED_QUERY_RESULT | typeof down;
  cards?: JEUGD_LANDING_PAGE_QUERY_RESULT | typeof down;
}) =>
  loadJeugdPage().pipe(
    Effect.provide(
      SanityService.layerTest({
        [TEAMS_LANDING_QUERY]: answers.teams ?? [],
        [ARTICLES_PAGINATED_QUERY]: answers.articles ?? [],
        [JEUGD_LANDING_PAGE_QUERY]: answers.cards ?? null,
      }),
    ),
  );

describe("loadJeugdPage", () => {
  it.effect("groups the youth teams by division, named by display name", () =>
    Effect.gen(function* () {
      const { youthByDivision } = yield* load({
        teams: [
          team({ _id: "u8", slug: "u8", age: "U8", displayName: "U8 Wit" }),
          team({
            _id: "u13",
            slug: "u13",
            age: "U13",
            displayName: "U13 Groen",
          }),
        ],
      });
      expect(
        youthByDivision
          .filter((g) => g.teams.length > 0)
          .map((g) => [g.label, g.teams.map((t) => t.displayName)]),
      ).toEqual([
        ["Onderbouw", ["U8 Wit"]],
        ["Middenbouw", ["U13 Groen"]],
      ]);
    }),
  );

  it.effect("asks for the three newest Jeugd articles", () =>
    Effect.gen(function* () {
      const sent: Record<string, unknown>[] = [];
      const data = yield* loadJeugdPage().pipe(
        Effect.provide(
          SanityService.layerTest({
            [TEAMS_LANDING_QUERY]: [],
            [JEUGD_LANDING_PAGE_QUERY]: null,
            [ARTICLES_PAGINATED_QUERY]: (params) => {
              sent.push(params);
              return Effect.succeed([article]);
            },
          }),
        ),
      );
      expect(sent).toEqual([{ offset: 0, end: 3, category: "Jeugd" }]);
      expect(data.articles.map((a) => a.slug)).toEqual(["jeugdkamp"]);
    }),
  );

  it.effect(
    "maps the editor's nav cards, and skips a card it cannot place",
    () =>
      Effect.gen(function* () {
        const { editorialConfig } = yield* load({
          cards: {
            editorialCards: [
              card({ title: "Word lid" }),
              card({ title: "Zonder plek", position: null }),
            ],
          },
        });
        expect(editorialConfig?.map((c) => c.title)).toEqual(["Word lid"]);
      }),
  );

  it.effect("has no editor config for an unset singleton", () =>
    Effect.gen(function* () {
      expect((yield* load({})).editorialConfig).toBeNull();
    }),
  );

  it.effect(
    "keeps the page when a section read fails: each one on its own",
    () =>
      Effect.gen(function* () {
        const data = yield* load({
          teams: down,
          articles: down,
          cards: down,
        });
        expect(data.youthByDivision.flatMap((g) => g.teams)).toEqual([]);
        expect(data.articles).toEqual([]);
        expect(data.editorialConfig).toBeNull();
      }),
  );

  it.effect("keeps the other sections when one read fails", () =>
    Effect.gen(function* () {
      const data = yield* load({
        teams: down,
        articles: [article],
      });
      expect(data.youthByDivision.flatMap((g) => g.teams)).toEqual([]);
      expect(data.articles).toHaveLength(1);
    }),
  );
});
