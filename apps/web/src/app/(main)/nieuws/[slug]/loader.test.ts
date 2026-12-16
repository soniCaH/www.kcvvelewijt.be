/**
 * The article loader over `BffService.layerTest` (#3991, ADR 0003): the linked
 * match and the semantic related items are two BFF reads around the article,
 * both enhancements. A failure of either, a 404 as much as an outage, keeps the
 * article up without that section (#2433 rule 3/4); the loader reads no Sanity,
 * the article reaches it as its argument.
 */
import { describe, expect, it, vi } from "@effect/vitest";
import { Effect } from "effect";
import { HttpNotFound } from "@kcvv/api-contract";
import type { RelatedItem } from "@kcvv/api-contract";
import { BffError, BffService } from "@/lib/effect/bff-service";
import { createMatchDetail } from "@/app/(main)/wedstrijd/[matchId]/match-detail.fixtures";
import { articleVM, paragraph } from "./article.fixtures";
import { articleMetadata, loadArticlePage } from "./loader";

type Bff = Parameters<typeof BffService.layerTest>[0];

const related = (id: string): RelatedItem => ({
  id,
  slug: `artikel-${id}`,
  type: "article",
  score: 0.9,
  title: `Artikel ${id}`,
  excerpt: "",
  imageUrl: null,
});

const load = (article = articleVM(), bff: Bff = {}) =>
  loadArticlePage(article).pipe(
    Effect.provide(
      BffService.layerTest({ getRelated: () => Effect.succeed([]), ...bff }),
    ),
  );

const kcvvRecap = {
  articleType: "matchRecap" as const,
  linkedMatch: "12345",
};

const finishedMatch = createMatchDetail({
  status: "finished",
  competition: "3e Provinciale",
  home_team: { id: 1235, name: "KCVV Elewijt", score: 2 },
  away_team: { id: 42, name: "FC Perk", score: 1 },
  events: [{ id: 1, type: "goal", minute: 12, team: "home", player: "Jan" }],
});

describe("loadArticlePage", () => {
  it.effect(
    "reads the related items of the article's own id, and no match for a plain article",
    () =>
      Effect.gen(function* () {
        const getRelated = vi.fn(() => Effect.succeed([related("r1")]));
        // `getMatchDetail` has no answer: a read of it would die.
        const data = yield* load(articleVM(), { getRelated });

        expect(getRelated).toHaveBeenCalledWith("article-1");
        expect(data.heroMatch).toBeNull();
        expect(data.matchGoals).toBeNull();
        expect(data.relatedRowItems.map((i) => i.href)).toEqual([
          "/nieuws/artikel-r1",
        ]);
      }),
  );

  it.effect("derives the share link, date, reading time and first tag", () =>
    Effect.gen(function* () {
      const data = yield* load(
        articleVM({
          tags: ["Jeugd", "A-Ploeg"],
          body: [paragraph("p1", "woord ".repeat(400))],
        }),
      );

      expect(data.shareConfig).toEqual({
        url: "https://www.kcvvelewijt.be/nieuws/zege-tegen-perk",
        title: "Zege tegen Perk",
      });
      expect(data.primaryCategory).toBe("Jeugd");
      expect(data.publishedDate).toBe("20 maart 2026");
      expect(data.readingTime).toBe("2 min lezen");
      expect(data.bodyLayout.rendersArticleBody).toBe(true);
      expect(data.bodyLayout.endGapOwnedAbove).toBe(true);
      expect(data.creditsCarryTopGap).toBe(false);
    }),
  );

  it.effect(
    "gives an article with no publishedAt no date (a draft in preview)",
    () =>
      Effect.gen(function* () {
        const data = yield* load(articleVM({ publishedAt: null }));

        expect(data.publishedDate).toBeUndefined();
      }),
  );

  it.effect(
    "has no body, no tail and carries the credits' gap itself when the body is empty",
    () =>
      Effect.gen(function* () {
        const data = yield* load(articleVM({ body: null }));

        expect(data.bodyLayout.rendersArticleBody).toBe(false);
        expect(data.bodyLayout.hasTail).toBe(false);
        expect(data.creditsCarryTopGap).toBe(true);
      }),
  );

  it.effect(
    "shows the credits of an interview always, of others only with an author or photographer",
    () =>
      Effect.gen(function* () {
        expect(
          (yield* load(articleVM({ articleType: "interview" }))).showsCredits,
        ).toBe(true);
        expect((yield* load(articleVM())).showsCredits).toBe(false);
        expect((yield* load(articleVM({ author: " Tom " }))).showsCredits).toBe(
          true,
        );
        expect(
          (yield* load(articleVM({ photographer: "An" }))).showsCredits,
        ).toBe(true);
        expect((yield* load(articleVM({ author: "  " }))).showsCredits).toBe(
          false,
        );
      }),
  );

  describe("a match article", () => {
    it.effect(
      "reads the linked match, builds the hero, the goals roll-call and the domain card",
      () =>
        Effect.gen(function* () {
          const getMatchDetail = vi.fn(() => Effect.succeed(finishedMatch));
          const data = yield* load(articleVM(kcvvRecap), { getMatchDetail });

          expect(getMatchDetail).toHaveBeenCalledWith(12345);
          expect(data.heroMatch).toMatchObject({
            homeScore: 2,
            awayScore: 1,
            kcvvSide: "home",
          });
          expect(data.matchGoals).toMatchObject({
            homeTeamName: "KCVV Elewijt",
            awayTeamName: "FC Perk",
            kcvvSide: "home",
          });
          // The goals roll-call has no bottom spacing: the credits carry the gap.
          expect(data.creditsCarryTopGap).toBe(true);
          expect(data.relatedRowItems).toEqual([
            expect.objectContaining({
              badge: "WEDSTRIJD",
              href: "/wedstrijd/12345",
              artefact: expect.objectContaining({ name: "KCVV Elewijt" }),
            }),
          ]);
          expect(data.matchSportsEvent).toMatchObject({
            relation: "about",
            data: { name: "KCVV Elewijt vs FC Perk" },
          });
        }),
    );

    it.effect("takes the crest of the KCVV side on an away fixture", () =>
      Effect.gen(function* () {
        const away = createMatchDetail({
          status: "finished",
          home_team: { id: 42, name: "FC Perk", score: 0 },
          away_team: { id: 1235, name: "KCVV Elewijt", score: 3 },
        });
        const data = yield* load(articleVM(kcvvRecap), {
          getMatchDetail: () => Effect.succeed(away),
        });

        expect(data.relatedRowItems[0]?.artefact).toMatchObject({
          name: "KCVV Elewijt",
        });
      }),
    );

    it.effect(
      "mentions the match of a preview and shows no goals roll-call",
      () =>
        Effect.gen(function* () {
          const data = yield* load(
            articleVM({ ...kcvvRecap, articleType: "matchPreview" }),
            { getMatchDetail: () => Effect.succeed(finishedMatch) },
          );

          expect(data.matchSportsEvent?.relation).toBe("mentions");
          expect(data.matchGoals).toBeNull();
        }),
    );

    it.effect(
      "keeps the article up without the match chrome when the match is a 404",
      () =>
        Effect.gen(function* () {
          const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
          const data = yield* load(articleVM(kcvvRecap), {
            getMatchDetail: () =>
              Effect.fail(new HttpNotFound({ error: "Not found" })),
          });
          warn.mockRestore();

          expect(data.heroMatch).toBeNull();
          expect(data.matchGoals).toBeNull();
          expect(data.matchSportsEvent).toBeUndefined();
          expect(data.relatedRowItems).toEqual([]);
        }),
    );

    it.effect(
      "keeps the article up without the match chrome on an outage too",
      () =>
        Effect.gen(function* () {
          const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
          const data = yield* load(articleVM(kcvvRecap), {
            getMatchDetail: () =>
              Effect.fail(new BffError({ reason: "transient" })),
          });

          expect(warn).toHaveBeenCalledWith(
            expect.stringContaining("linked match read failed"),
            expect.anything(),
          );
          warn.mockRestore();
          expect(data.heroMatch).toBeNull();
        }),
    );

    it.effect("reads no match for a linked id that is not a PSD id", () =>
      Effect.gen(function* () {
        // `getMatchDetail` has no answer: a read of it would die.
        const data = yield* load(
          articleVM({ articleType: "matchRecap", linkedMatch: "12x" }),
        );

        expect(data.heroMatch).toBeNull();
        expect(data.relatedRowItems).toEqual([]);
      }),
    );

    // The SportsEvent gate reads `heroMatch`, so it holds only while
    // `toHeroMatchData` returns null for every reduced row: pinned here for a
    // tournament fixture with no result yet (#2696), then once it has one.
    it.effect(
      "publishes no sporting event for a tournament fixture with no result yet",
      () =>
        Effect.gen(function* () {
          const tournament = createMatchDetail({
            status: "scheduled",
            competitionType: "tournament",
            home_team: { id: 1235, name: "KCVV Elewijt" },
            away_team: { id: 42, name: "FC Perk" },
          });
          const data = yield* load(articleVM(kcvvRecap), {
            getMatchDetail: () => Effect.succeed(tournament),
          });

          expect(data.heroMatch).toBeNull();
          expect(data.matchSportsEvent).toBeUndefined();
        }),
    );

    it.effect(
      "publishes the sporting event of a played tournament fixture",
      () =>
        Effect.gen(function* () {
          const played = createMatchDetail({
            status: "finished",
            competitionType: "tournament",
            home_team: { id: 1235, name: "KCVV Elewijt", score: 2 },
            away_team: { id: 42, name: "FC Perk", score: 1 },
          });
          const data = yield* load(articleVM(kcvvRecap), {
            getMatchDetail: () => Effect.succeed(played),
          });

          expect(data.heroMatch).not.toBeNull();
          expect(data.matchSportsEvent).toBeDefined();
        }),
    );

    it.effect("publishes no sporting event for a pitch reservation", () =>
      Effect.gen(function* () {
        const reservation = createMatchDetail({
          home_team: { id: 1235, name: "KCVV Elewijt" },
          away_team: { id: 1235, name: "KCVV Elewijt" },
          is_placeholder: true,
        });
        const data = yield* load(articleVM(kcvvRecap), {
          getMatchDetail: () => Effect.succeed(reservation),
        });

        expect(data.heroMatch).toBeNull();
        expect(data.matchSportsEvent).toBeUndefined();
      }),
    );
  });

  it.effect(
    "keeps the article up without the auto related row when that read fails",
    () =>
      Effect.gen(function* () {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const data = yield* load(articleVM(), {
          getRelated: () => Effect.fail(new BffError({ reason: "permanent" })),
        });

        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining("related read failed"),
          expect.anything(),
        );
        warn.mockRestore();
        expect(data.relatedRowItems).toEqual([]);
      }),
  );

  it.effect("lists curated related content before the semantic items", () =>
    Effect.gen(function* () {
      const data = yield* load(
        articleVM({
          relatedContent: [
            {
              _type: "player",
              _id: "player-9",
              firstName: "Lukas",
              lastName: "Vermeulen",
              position: "Aanvaller",
              imageUrl: null,
              psdId: "9001",
            },
          ],
        }),
        { getRelated: () => Effect.succeed([related("r1")]) },
      );

      expect(data.relatedRowItems.map((i) => i.href)).toEqual([
        "/spelers/9001",
        "/nieuws/artikel-r1",
      ]);
    }),
  );

  it.effect("counts only the subjects the hero can resolve for analytics", () =>
    Effect.gen(function* () {
      const data = yield* load(
        articleVM({
          articleType: "interview",
          subjects: [
            {
              _key: "k1",
              kind: "custom",
              playerRef: null,
              staffRef: null,
              customName: "Jan Peeters",
              customRole: "Trainer",
              customPhotoUrl: null,
            },
            {
              _key: "k2",
              kind: "player",
              playerRef: null,
              staffRef: null,
              customName: null,
              customRole: null,
              customPhotoUrl: null,
            },
          ],
        }),
      );

      // The second subject has a broken player ref: neither hero nor analytics count it.
      expect(data.subjectCount).toBe(1);
      expect(data.subjectKind).toBe("custom");
      expect(data.hasSubject).toBe(true);
    }),
  );
});

describe("articleMetadata", () => {
  it("shares the article's own image, the OG image before the cover", () => {
    const og = articleMetadata(
      "a",
      articleVM({
        ogImageUrl: "https://cdn/og.jpg",
        coverImageUrl: "https://cdn/cover.jpg",
      }),
    );
    const cover = articleMetadata(
      "a",
      articleVM({ coverImageUrl: "https://cdn/cover.jpg" }),
    );

    expect(og.openGraph?.images).toEqual([
      { url: "https://cdn/og.jpg", alt: "Zege tegen Perk" },
    ]);
    expect(cover.openGraph?.images).toEqual([
      { url: "https://cdn/cover.jpg", alt: "Zege tegen Perk" },
    ]);
  });

  it("leaves the published time out for an article with no publish date", () => {
    const metadata = articleMetadata("a", articleVM({ publishedAt: null }));

    expect(metadata.openGraph).toHaveProperty("publishedTime", undefined);
  });
});
