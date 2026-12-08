import { beforeEach, describe, expect, it, vi } from "vitest";
import { Effect } from "effect";
import type { SanityReadError } from "../sanity/fetch-groq";
import type {
  ARTICLES_QUERY_RESULT,
  ARTICLE_BY_SLUG_QUERY_RESULT,
} from "../sanity/sanity.types";

const { draftModeMock } = vi.hoisted(() => ({ draftModeMock: vi.fn() }));
vi.mock("next/headers", () => ({ draftMode: () => draftModeMock() }));
// The client module builds the clients when the app runs (#3981).
const { sanityClient, sanityPreviewClient } = vi.hoisted(() => ({
  sanityClient: {
    fetch: vi.fn(),
  },
  sanityPreviewClient: {
    fetch: vi.fn(),
  },
}));
vi.mock("../sanity/client", () => ({
  makeSanityClients: () => ({
    published: sanityClient,
    preview: sanityPreviewClient,
  }),
}));

import {
  ArticleRepository,
  ArticleRepositoryLive,
  pickHomepageArticles,
  type ArticleRepositoryInterface,
} from "./article.repository";

const mockFetch = sanityClient.fetch as unknown as ReturnType<typeof vi.fn>;
const mockPreviewFetch = sanityPreviewClient.fetch as unknown as ReturnType<
  typeof vi.fn
>;

beforeEach(() => {
  draftModeMock.mockReset();
  draftModeMock.mockResolvedValue({ isEnabled: false });
  mockPreviewFetch.mockReset();
});

const runWithRepo = <A>(
  effect: Effect.Effect<A, SanityReadError, ArticleRepository>,
) => {
  return Effect.runPromise(Effect.provide(effect, ArticleRepositoryLive));
};

const makeArticleListRow = (
  overrides: Partial<ARTICLES_QUERY_RESULT[number]> = {},
): ARTICLES_QUERY_RESULT[number] => {
  return {
    id: "article-1",
    title: "Test Article",
    lead: "",
    slug: "test-article",
    publishedAt: "2026-03-20T10:00:00Z",
    featured: false,
    tags: ["Eerste ploeg", "Wedstrijdverslag"],
    coverImageUrl: "https://cdn.sanity.io/cover.webp",
    coverImageLqip: null,
    articleType: null,
    subjects: null,
    firstTransferFact: null,
    firstEventFact: null,
    ...overrides,
  };
};

const makeArticleDetailRow = (
  overrides: Partial<NonNullable<ARTICLE_BY_SLUG_QUERY_RESULT>> = {},
): NonNullable<ARTICLE_BY_SLUG_QUERY_RESULT> => {
  return {
    id: "article-1",
    updatedAt: "2026-03-21T12:00:00Z",
    title: "Test Article Detail",
    titleRich: [
      {
        _type: "block",
        _key: "title-block",
        style: "normal",
        markDefs: null,
        children: [
          {
            _type: "span",
            _key: "title-span-1",
            text: "Test Article ",
            marks: [],
          },
          {
            _type: "span",
            _key: "title-span-2",
            text: "Detail",
            marks: ["accent"],
          },
        ],
      },
    ],
    lead: "Korte samenvatting voor de kaart-, hero- en social share-renderers.",
    slug: "test-article-detail",
    publishedAt: "2026-03-20T10:00:00Z",
    featured: true,
    tags: ["Eerste ploeg"],
    articleType: "announcement",
    linkedMatch: null,
    author: "",
    photographer: "",
    metaDescription: null,
    ogImageUrl: null,
    subjects: null,
    coverImageUrl: "https://cdn.sanity.io/cover.webp",
    coverImagePortraitUrl: "https://cdn.sanity.io/cover-portrait.webp",
    body: [
      {
        _key: "k1",
        _type: "block",
        children: [{ _type: "span", _key: "s1", text: "Hello" }],
        style: "normal",
        markDefs: null,
        fileUrl: null,
        fileSize: null,
        fileMimeType: null,
        fileOriginalFilename: null,
        asset: null,
        // videoBlock projections — null for non-videoBlock body entries.
        videoAsset: null,
        videoPosterUrl: null,
        // transferFact projections — null for non-transferFact blocks (the
        // GROQ `select(_type == "transferFact" => …, null)` produces these
        // on every body element of the projected union).
        otherClubLogoUrl: null,
        // pullQuote speaker dereference (#2517) — null for non-pullQuote
        // blocks, same `select(_type == "pullQuote" => …, null)` shape.
        speaker: null,
      },
    ],
    relatedContent: null,
    mentionedPlayers: [
      {
        _id: "player-1",
        firstName: "Jan",
        lastName: "Janssens",
        position: "Aanvaller",
        imageUrl: "https://cdn.sanity.io/player.webp",
        psdId: "123",
      },
    ],
    mentionedTeams: [
      {
        _id: "team-1",
        name: "Eerste ploeg",
        imageUrl: "https://cdn.sanity.io/team.webp",
        slug: "eerste-ploeg",
        tagline: null,
        archived: null,
      },
    ],
    mentionedStaffMembers: [
      {
        _id: "staff-1",
        firstName: "Piet",
        lastName: "Pieters",
        imageUrl: "https://cdn.sanity.io/staff.webp",
        psdImageUrl: null,
        role: null,
      },
    ],
    callToAction: null,
    ...overrides,
  };
};

describe("ArticleRepository", () => {
  describe("findAll", () => {
    it("maps all ArticleVM fields correctly from GROQ result", async () => {
      const row = makeArticleListRow();
      mockFetch.mockResolvedValueOnce([row]);

      const articles = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findAll();
        }),
      );

      expect(articles).toHaveLength(1);
      expect(articles[0]).toMatchObject({
        id: "article-1",
        title: "Test Article",
        slug: "test-article",
        publishedAt: "2026-03-20T10:00:00Z",
        featured: false,
        coverImageUrl: "https://cdn.sanity.io/cover.webp",
        tags: ["Eerste ploeg", "Wedstrijdverslag"],
      });
    });

    it("null coverImageUrl stays null (GROQ returns null for missing images)", async () => {
      mockFetch.mockResolvedValueOnce([
        makeArticleListRow({ coverImageUrl: null }),
      ]);

      const [a] = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findAll();
        }),
      );

      expect(a.coverImageUrl).toBeNull();
    });

    it("forwards coverImageLqip from the GROQ projection (#2401 item 3)", async () => {
      mockFetch.mockResolvedValueOnce([
        makeArticleListRow({
          coverImageLqip: "data:image/jpeg;base64,/9j...",
        }),
      ]);

      const [a] = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findAll();
        }),
      );

      expect(a.coverImageLqip).toBe("data:image/jpeg;base64,/9j...");
    });

    it("null coverImageLqip stays null (asset with no LQIP, or a misspelled GROQ field would silently do the same — #2401 item 3)", async () => {
      mockFetch.mockResolvedValueOnce([
        makeArticleListRow({ coverImageLqip: null }),
      ]);

      const [a] = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findAll();
        }),
      );

      expect(a.coverImageLqip).toBeNull();
    });

    it("GROQ coalesce handles tags — returns empty array from projection", async () => {
      mockFetch.mockResolvedValueOnce([makeArticleListRow({ tags: [] })]);

      const [a] = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findAll();
        }),
      );

      expect(a.tags).toEqual([]);
    });

    it("GROQ coalesce handles title — returns empty string from projection", async () => {
      mockFetch.mockResolvedValueOnce([makeArticleListRow({ title: "" })]);

      const [a] = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findAll();
        }),
      );

      expect(a.title).toBe("");
    });

    it("ARTICLES_QUERY orders by featured desc, publishedAt desc (Phase 4.C.2)", async () => {
      const { ARTICLES_QUERY } = await import("./article.repository");
      expect(ARTICLES_QUERY).toContain(
        "order(featured desc, publishedAt desc)",
      );
      expect(ARTICLES_QUERY).not.toContain("order(publishedAt desc)");
    });

    it("preserves the GROQ-imposed featured-first ordering (no client-side re-sort)", async () => {
      const newest = makeArticleListRow({
        id: "newest-unfeatured",
        publishedAt: "2026-03-25T10:00:00Z",
        featured: false,
      });
      const olderFeatured = makeArticleListRow({
        id: "older-featured",
        publishedAt: "2026-03-10T10:00:00Z",
        featured: true,
      });
      const oldestFeatured = makeArticleListRow({
        id: "oldest-featured",
        publishedAt: "2026-03-05T10:00:00Z",
        featured: true,
      });
      // Server returns featured-first, then recency within each tier.
      mockFetch.mockResolvedValueOnce([olderFeatured, oldestFeatured, newest]);

      const articles = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findAll();
        }),
      );

      expect(articles.map((a) => a.id)).toEqual([
        "older-featured",
        "oldest-featured",
        "newest-unfeatured",
      ]);
    });

    it("falls back to recency when fewer than 3 articles are flagged featured", async () => {
      const onlyFeatured = makeArticleListRow({
        id: "only-featured",
        publishedAt: "2026-03-20T10:00:00Z",
        featured: true,
      });
      const recentB = makeArticleListRow({
        id: "recent-b",
        publishedAt: "2026-03-18T10:00:00Z",
        featured: false,
      });
      const recentC = makeArticleListRow({
        id: "recent-c",
        publishedAt: "2026-03-12T10:00:00Z",
        featured: false,
      });
      mockFetch.mockResolvedValueOnce([onlyFeatured, recentB, recentC]);

      const articles = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findAll();
        }),
      );

      expect(articles.map((a) => a.id)).toEqual([
        "only-featured",
        "recent-b",
        "recent-c",
      ]);
    });
  });

  describe("pickHomepageArticles (#3696)", () => {
    const featuredRow = (id: string, publishedAt: string) =>
      makeArticleListRow({ id, publishedAt, featured: true });
    const regularRow = (id: string, publishedAt: string) =>
      makeArticleListRow({ id, publishedAt, featured: false });
    const pickedIds = async (rows: ARTICLES_QUERY_RESULT) => {
      mockFetch.mockResolvedValueOnce(rows);
      const all = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findAll();
        }),
      );
      return pickHomepageArticles(all).map((a) => a.id);
    };

    it("sorts a fifth featured article into the grid by date, not above newer regular articles", async () => {
      const ids = await pickedIds([
        featuredRow("hero", "2026-10-18T10:00:00Z"),
        featuredRow("row-1", "2026-10-01T10:00:00Z"),
        featuredRow("row-2", "2026-07-08T10:00:00Z"),
        featuredRow("row-3", "2026-04-27T10:00:00Z"),
        featuredRow("old-featured", "2026-04-17T10:00:00Z"),
        regularRow("new-regular", "2026-10-30T10:00:00Z"),
        regularRow("old-regular", "2026-04-25T10:00:00Z"),
      ]);

      expect(ids).toEqual([
        "hero",
        "row-1",
        "row-2",
        "row-3",
        "new-regular",
        "old-regular",
        "old-featured",
      ]);
    });

    it("keeps a new regular article on the homepage when 10 or more articles are featured", async () => {
      const featured = Array.from({ length: 11 }, (_, i) =>
        featuredRow(`featured-${i}`, `2026-01-${String(20 - i)}T10:00:00Z`),
      );

      const ids = await pickedIds([
        ...featured,
        regularRow("new-regular", "2026-10-30T10:00:00Z"),
      ]);

      expect(ids).toHaveLength(10);
      expect(ids[4]).toBe("new-regular");
    });

    it("fills the hero and row with regular articles when fewer than 4 are featured", async () => {
      const ids = await pickedIds([
        featuredRow("hero", "2026-01-01T10:00:00Z"),
        featuredRow("row-1", "2026-01-02T10:00:00Z"),
        regularRow("row-2", "2026-03-01T10:00:00Z"),
        regularRow("row-3", "2026-02-01T10:00:00Z"),
        regularRow("grid-1", "2026-01-15T10:00:00Z"),
      ]);

      expect(ids).toEqual(["hero", "row-1", "row-2", "row-3", "grid-1"]);
    });

    it("compares grid dates as instants, across time-zone offsets", async () => {
      const ids = await pickedIds([
        featuredRow("hero", "2026-10-18T10:00:00Z"),
        featuredRow("row-1", "2026-10-17T10:00:00Z"),
        featuredRow("row-2", "2026-10-16T10:00:00Z"),
        featuredRow("row-3", "2026-10-15T10:00:00Z"),
        regularRow("earlier-instant", "2026-04-27T21:00:00+02:00"),
        regularRow("later-instant", "2026-04-27T20:00:00.000Z"),
      ]);

      expect(ids.slice(4)).toEqual(["later-instant", "earlier-instant"]);
    });
  });

  describe("findForShare (#3540)", () => {
    it("passes the deep-linked slug, or an empty one when there is none", async () => {
      mockFetch
        .mockResolvedValueOnce({ list: [], picked: null })
        .mockResolvedValueOnce({ list: [], picked: null });
      const read = (slug: string | undefined) =>
        runWithRepo(
          Effect.gen(function* () {
            const repo = yield* ArticleRepository;
            return yield* repo.findForShare(slug);
          }),
        );

      await read("nieuwe-kantine");
      expect(mockFetch).toHaveBeenLastCalledWith(expect.any(String), {
        slug: "nieuwe-kantine",
      });
      await read(undefined);
      expect(mockFetch).toHaveBeenLastCalledWith(expect.any(String), {
        slug: "",
      });
    });
  });

  describe("toHomepageArticle", () => {
    it("maps fields correctly", async () => {
      mockFetch.mockResolvedValueOnce([makeArticleListRow()]);

      const articles = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findAll();
        }),
      );

      const { toHomepageArticle } = await import("./article.repository");
      const hp = toHomepageArticle(articles[0]);

      expect(hp.href).toBe("/nieuws/test-article");
      expect(hp.title).toBe("Test Article");
      // #2559: no derived alt. The card's own title names the cover, so the
      // repository has no alt to hand down and no `imageAlt` field to hand it in.
      expect("imageAlt" in hp).toBe(false);
      expect(hp.imageUrl).toBe("https://cdn.sanity.io/cover.webp");
      expect(hp.tags).toEqual([
        { name: "Eerste ploeg" },
        { name: "Wedstrijdverslag" },
      ]);
    });

    it("handles null coverImageUrl", async () => {
      mockFetch.mockResolvedValueOnce([
        makeArticleListRow({ coverImageUrl: null }),
      ]);

      const articles = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findAll();
        }),
      );

      const { toHomepageArticle } = await import("./article.repository");
      const hp = toHomepageArticle(articles[0]);

      expect(hp.imageUrl).toBeUndefined();
    });

    it("forwards imageLqip so <NewsCard> can render a blur placeholder (#2401 item 3)", async () => {
      mockFetch.mockResolvedValueOnce([
        makeArticleListRow({
          coverImageLqip: "data:image/jpeg;base64,/9j...",
        }),
      ]);

      const articles = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findAll();
        }),
      );

      const { toHomepageArticle } = await import("./article.repository");
      const hp = toHomepageArticle(articles[0]);

      expect(hp.imageLqip).toBe("data:image/jpeg;base64,/9j...");
    });

    it("handles null coverImageLqip (no placeholder, not a generic literal)", async () => {
      mockFetch.mockResolvedValueOnce([
        makeArticleListRow({ coverImageLqip: null }),
      ]);

      const articles = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findAll();
        }),
      );

      const { toHomepageArticle } = await import("./article.repository");
      const hp = toHomepageArticle(articles[0]);

      expect(hp.imageLqip).toBeUndefined();
    });

    it("handles empty tags", async () => {
      mockFetch.mockResolvedValueOnce([makeArticleListRow({ tags: [] })]);

      const articles = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findAll();
        }),
      );

      const { toHomepageArticle } = await import("./article.repository");
      const hp = toHomepageArticle(articles[0]);

      expect(hp.tags).toEqual([]);
    });

    it("forwards articleType so the homepage news grid can derive bg from BG_BY_TYPE", async () => {
      mockFetch.mockResolvedValueOnce([
        makeArticleListRow({ articleType: "transfer" }),
      ]);

      const articles = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findAll();
        }),
      );

      const { toHomepageArticle } = await import("./article.repository");
      const hp = toHomepageArticle(articles[0]);

      expect(hp.articleType).toBe("transfer");
    });

    it("preserves a null articleType (legacy untyped article)", async () => {
      mockFetch.mockResolvedValueOnce([
        makeArticleListRow({ articleType: null }),
      ]);

      const articles = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findAll();
        }),
      );

      const { toHomepageArticle } = await import("./article.repository");
      const hp = toHomepageArticle(articles[0]);

      expect(hp.articleType).toBeNull();
    });
  });

  describe("findBySlug", () => {
    it("sends preview=false outside preview mode (the publication window stays)", async () => {
      mockFetch.mockResolvedValueOnce(makeArticleDetailRow());

      await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findBySlug("test-article-detail");
        }),
      );

      expect(mockFetch).toHaveBeenLastCalledWith(
        expect.any(String),
        { slug: "test-article-detail", preview: false },
        expect.anything(),
      );
    });

    it("sends preview=true in preview mode (the window is skipped)", async () => {
      draftModeMock.mockResolvedValue({ isEnabled: true });
      mockPreviewFetch.mockResolvedValueOnce(makeArticleDetailRow());

      const result = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findBySlug("test-article-detail");
        }),
      );

      expect(result).not.toBeNull();
      expect(mockPreviewFetch).toHaveBeenCalledWith(expect.any(String), {
        slug: "test-article-detail",
        preview: true,
      });
    });

    it("maps all ArticleDetailVM fields correctly", async () => {
      const row = makeArticleDetailRow();
      mockFetch.mockResolvedValueOnce(row);

      const result = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findBySlug("test-article-detail");
        }),
      );

      expect(result).not.toBeNull();
      const a = result!;
      expect(a.id).toBe("article-1");
      expect(a.updatedAt).toBe("2026-03-21T12:00:00Z");
      expect(a.title).toBe("Test Article Detail");
      expect(a.titleRich).toEqual(row.titleRich);
      expect(a.lead).toBe(
        "Korte samenvatting voor de kaart-, hero- en social share-renderers.",
      );
      expect(a.slug).toBe("test-article-detail");
      expect(a.publishedAt).toBe("2026-03-20T10:00:00Z");
      expect(a.featured).toBe(true);
      expect(a.tags).toEqual(["Eerste ploeg"]);
      expect(a.articleType).toBe("announcement");
      expect(a.coverImageUrl).toBe("https://cdn.sanity.io/cover.webp");
      expect(a.coverImagePortraitUrl).toBe(
        "https://cdn.sanity.io/cover-portrait.webp",
      );
      expect(a.body).toEqual(row.body);
      // 5.B.int (#1795) — author + photographer are GROQ-coalesced to ""
      // on the row; the repository passes them through unchanged.
      expect(a.author).toBe("");
      expect(a.photographer).toBe("");
    });

    it("maps populated author + photographer fields through findBySlug", async () => {
      const row = makeArticleDetailRow({
        author: "Tom De Smet",
        photographer: "An Verheyden",
      });
      mockFetch.mockResolvedValueOnce(row);

      const result = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findBySlug("test-article-detail");
        }),
      );

      expect(result?.author).toBe("Tom De Smet");
      expect(result?.photographer).toBe("An Verheyden");
    });

    it("round-trips a populated player subject unchanged inside subjects[]", async () => {
      const populatedSubject = {
        _key: "maxim-key",
        kind: "player" as const,
        playerRef: {
          _id: "player-psd-1673",
          firstName: "Maxim",
          lastName: "Breugelmans",
          jerseyNumber: 9,
          position: "Aanvaller" as const,
          transparentImageUrl: null,
          psdImageUrl: "https://cdn.sanity.io/psd.webp",
          psdId: "1673",
        },
        staffRef: null,
        customName: null,
        customRole: null,
        customPhotoUrl: null,
      };
      const row = makeArticleDetailRow({ subjects: [populatedSubject] });
      mockFetch.mockResolvedValueOnce(row);
      const result = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findBySlug("test-article-detail");
        }),
      );
      expect(result!.subjects).toEqual([populatedSubject]);
    });

    it("passes through every articleType enum value and null without transformation", async () => {
      for (const value of [
        "interview",
        "announcement",
        "transfer",
        "event",
        "matchPreview",
        "matchRecap",
        null,
      ] as const) {
        const row = makeArticleDetailRow({ articleType: value });
        mockFetch.mockResolvedValueOnce(row);
        const result = await runWithRepo(
          Effect.gen(function* () {
            const repo = yield* ArticleRepository;
            return yield* repo.findBySlug("test-article-detail");
          }),
        );
        expect(result!.articleType).toBe(value);
      }
    });

    it("passes a non-null linkedMatch through findBySlug (match variants)", async () => {
      const row = makeArticleDetailRow({
        articleType: "matchRecap",
        linkedMatch: "67890",
      });
      mockFetch.mockResolvedValueOnce(row);
      const result = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findBySlug("test-article-detail");
        }),
      );
      expect(result!.linkedMatch).toBe("67890");
    });

    it("maps mentioned players, teams, and staff", async () => {
      const row = makeArticleDetailRow();
      mockFetch.mockResolvedValueOnce(row);

      const result = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findBySlug("test");
        }),
      );

      expect(result!.mentionedPlayers).toHaveLength(1);
      expect(result!.mentionedPlayers![0]).toEqual({
        _id: "player-1",
        firstName: "Jan",
        lastName: "Janssens",
        position: "Aanvaller",
        imageUrl: "https://cdn.sanity.io/player.webp",
        psdId: "123",
      });

      expect(result!.mentionedTeams).toHaveLength(1);
      expect(result!.mentionedTeams![0]).toEqual({
        _id: "team-1",
        archived: null,
        name: "Eerste ploeg",
        imageUrl: "https://cdn.sanity.io/team.webp",
        slug: "eerste-ploeg",
        tagline: null,
      });

      expect(result!.mentionedStaffMembers).toHaveLength(1);
      expect(result!.mentionedStaffMembers![0]).toEqual({
        _id: "staff-1",
        firstName: "Piet",
        lastName: "Pieters",
        imageUrl: "https://cdn.sanity.io/staff.webp",
        psdImageUrl: null,
        role: null,
      });
    });

    it("returns null for unknown slug", async () => {
      mockFetch.mockResolvedValueOnce(null);

      const result = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findBySlug("nonexistent");
        }),
      );

      expect(result).toBeNull();
    });

    it("drops a callToAction reference pointing at an article scheduled for the future", async () => {
      const futureDate = new Date(
        Date.now() + 24 * 60 * 60 * 1000,
      ).toISOString();
      mockFetch.mockResolvedValueOnce(
        makeArticleDetailRow({
          callToAction: {
            question: "Kom je?",
            emphasis: null,
            lead: "Een lijntje tekst.",
            buttonLabel: "Lees meer",
            href: null,
            reference: {
              _type: "article",
              slug: "toekomstig-artikel",
              psdId: null,
              archived: null,
              publishedAt: futureDate,
              unpublishAt: null,
            },
          },
        }),
      );

      const result = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findBySlug("test");
        }),
      );

      expect(result!.callToAction?.reference).toBeNull();
    });

    it("drops a callToAction reference pointing at an expired article", async () => {
      const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      mockFetch.mockResolvedValueOnce(
        makeArticleDetailRow({
          callToAction: {
            question: "Kom je?",
            emphasis: null,
            lead: "Een lijntje tekst.",
            buttonLabel: "Lees meer",
            href: null,
            reference: {
              _type: "article",
              slug: "verlopen-artikel",
              psdId: null,
              archived: null,
              publishedAt: "2026-01-01T10:00:00Z",
              unpublishAt: pastDate,
            },
          },
        }),
      );

      const result = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findBySlug("test");
        }),
      );

      expect(result!.callToAction?.reference).toBeNull();
    });

    it("keeps a callToAction reference to an article within its publish window", async () => {
      const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const futureDate = new Date(
        Date.now() + 24 * 60 * 60 * 1000,
      ).toISOString();
      mockFetch.mockResolvedValueOnce(
        makeArticleDetailRow({
          callToAction: {
            question: "Kom je?",
            emphasis: null,
            lead: "Een lijntje tekst.",
            buttonLabel: "Lees meer",
            href: null,
            reference: {
              _type: "article",
              slug: "geldig-artikel",
              psdId: null,
              archived: null,
              publishedAt: pastDate,
              unpublishAt: futureDate,
            },
          },
        }),
      );

      const result = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findBySlug("test");
        }),
      );

      expect(result!.callToAction?.reference).toEqual(
        expect.objectContaining({ _type: "article", slug: "geldig-artikel" }),
      );
    });

    it("leaves a callToAction referencing a non-article (e.g. team) untouched", async () => {
      mockFetch.mockResolvedValueOnce(
        makeArticleDetailRow({
          callToAction: {
            question: "Kom je?",
            emphasis: null,
            lead: "Een lijntje tekst.",
            buttonLabel: "Lees meer",
            href: null,
            reference: {
              _type: "team",
              slug: "eerste-ploeg",
              psdId: null,
              archived: false,
              publishedAt: null,
              unpublishAt: null,
            },
          },
        }),
      );

      const result = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findBySlug("test");
        }),
      );

      expect(result!.callToAction?.reference).toEqual(
        expect.objectContaining({ _type: "team", slug: "eerste-ploeg" }),
      );
    });

    it("filters out unpublished article entries inside relatedContent but keeps players", async () => {
      const futureDate = new Date(
        Date.now() + 24 * 60 * 60 * 1000,
      ).toISOString();
      mockFetch.mockResolvedValueOnce(
        makeArticleDetailRow({
          relatedContent: [
            {
              _type: "article",
              _id: "future-art",
              title: "Future curated",
              slug: "future-curated",
              publishedAt: futureDate,
              unpublishAt: null,
              coverImageUrl: null,
            },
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
      );

      const result = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findBySlug("test");
        }),
      );

      expect(result!.relatedContent).toEqual([
        expect.objectContaining({ _type: "player", _id: "player-9" }),
      ]);
    });

    it("keeps relatedContent null when the row has none", async () => {
      mockFetch.mockResolvedValueOnce(
        makeArticleDetailRow({ relatedContent: null }),
      );

      const result = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findBySlug("test");
        }),
      );

      expect(result!.relatedContent).toBeNull();
    });
  });

  describe("findPaginated", () => {
    it("passes offset, end, and category to GROQ query", async () => {
      mockFetch.mockResolvedValueOnce([makeArticleListRow()]);

      await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findPaginated({
            offset: 3,
            limit: 6,
            category: "Jeugd",
          });
        }),
      );

      expect(mockFetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          offset: 3,
          end: 9,
          category: "Jeugd",
        }),
      );
    });

    it("defaults category to empty string", async () => {
      mockFetch.mockResolvedValueOnce([]);

      await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findPaginated({ offset: 0, limit: 9 });
        }),
      );

      expect(mockFetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ category: "" }),
      );
    });
  });

  describe("findTags", () => {
    it("counts the published articles per tag, skipping null tags (#3432)", async () => {
      // One entry per (article, tag) pair — the query already de-duplicates
      // tags within one article.
      mockFetch.mockResolvedValueOnce(["Jeugd", "A-Ploeg", "Jeugd", null]);

      const tags = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findTags();
        }),
      );

      expect(tags).toEqual([
        { name: "Jeugd", count: 2 },
        { name: "A-Ploeg", count: 1 },
      ]);
    });
  });

  describe("findRelated", () => {
    it("returns related article VMs", async () => {
      mockFetch.mockResolvedValueOnce([makeArticleListRow()]);

      const articles = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findRelated("doc-123");
        }),
      );

      expect(articles).toHaveLength(1);
      expect(articles[0].id).toBe("article-1");
    });
  });

  describe("findRelatedByPerson", () => {
    const person = { firstName: "Jan", lastName: "Peeters" };

    // The person query's projection: the related-card fields plus `linked`
    // (the reference edge) and `bodyText` (null for linked rows — GROQ skips
    // flattening what it does not need to confirm).
    const makePersonRow = (
      id: string,
      overrides: { linked?: boolean; bodyText?: string | null } = {},
    ) => {
      return {
        id,
        title: `Article ${id}`,
        slug: `article-${id}`,
        publishedAt: "2026-03-20T10:00:00Z",
        featured: false,
        tags: [],
        coverImageUrl: null,
        linked: overrides.linked ?? false,
        bodyText: overrides.bodyText ?? null,
      };
    };

    const run = (p = person) => {
      return runWithRepo(
        Effect.gen(function* () {
          const repo = yield* ArticleRepository;
          return yield* repo.findRelatedByPerson("player-1", p);
        }),
      );
    };

    it("lists linked articles first, then name-matched ones, each keeping the query's newest-first order", async () => {
      mockFetch.mockResolvedValueOnce([
        makePersonRow("named-new", { bodyText: "Jan Peeters scoort." }),
        makePersonRow("linked-new", { linked: true }),
        makePersonRow("named-old", { bodyText: "Coach over Jan Peeters." }),
        makePersonRow("linked-old", { linked: true }),
      ]);

      const articles = await run();

      expect(articles.map((a) => a.id)).toEqual([
        "linked-new",
        "linked-old",
        "named-new",
        "named-old",
      ]);
    });

    it("returns an article that is both linked and name-matched once", async () => {
      // One OR-query yields one row per document, so dedupe is structural —
      // pin it so a future two-query rewrite cannot regress it.
      mockFetch.mockResolvedValueOnce([
        makePersonRow("both", { linked: true, bodyText: "Jan Peeters" }),
      ]);

      const articles = await run();

      expect(articles.map((a) => a.id)).toEqual(["both"]);
    });

    it("drops a candidate that only shares tokens with the full name", async () => {
      // GROQ `match` tokenizes: every body below contains the words but not
      // the phrase "Jan Peeters".
      mockFetch.mockResolvedValueOnce([
        makePersonRow("last-name-only", {
          bodyText: "Piet Peeters en Jan Dewit spelen samen.",
        }),
        makePersonRow("reversed", { bodyText: "Peeters Jan blijft thuis." }),
        makePersonRow("longer-word", { bodyText: "Jan Peetersen kwam langs." }),
        makePersonRow("real", { bodyText: "Trainer Jan Peeters tekent bij." }),
      ]);

      const articles = await run();

      expect(articles.map((a) => a.id)).toEqual(["real"]);
    });

    it("confirms the phrase across case, whitespace and apostrophe style", async () => {
      mockFetch.mockResolvedValueOnce([
        makePersonRow("curly", { bodyText: "Wim D’hondt vertrekt." }),
        makePersonRow("spaced", { bodyText: "WIM  D'HONDT\nblijft." }),
      ]);

      const articles = await run({ firstName: "Wim", lastName: "D'hondt" });

      expect(articles.map((a) => a.id)).toEqual(["curly", "spaced"]);
    });

    it("sends the full name as the match phrase", async () => {
      mockFetch.mockResolvedValueOnce([]);

      await run();

      expect(mockFetch.mock.calls.at(-1)?.[1]).toEqual({
        documentId: "player-1",
        phrase: "Jan Peeters",
      });
    });

    it("never matches on the last name alone: a missing first name falls back to the reference edge", async () => {
      mockFetch.mockResolvedValueOnce([makeArticleListRow({ id: "linked" })]);

      const articles = await run({ firstName: " ", lastName: "Peeters" });

      expect(articles.map((a) => a.id)).toEqual(["linked"]);
      expect(mockFetch.mock.calls.at(-1)?.[1]).toEqual({
        documentId: "player-1",
      });
    });
  });

  // Scheduled publish/unpublish is not a document save, so the
  // `/api/revalidate` webhook never fires for it: the fetch entry's own
  // lifetime is the only thing that bounds how long a scheduled change hides.
  describe("publish-window cache", () => {
    const person = { firstName: "Jan", lastName: "Peeters" };
    const cases = [
      [
        "findAll",
        (r: ArticleRepositoryInterface) => r.findAll(),
        ["articles", "players", "staff"],
      ],
      [
        "findBySlug",
        (r: ArticleRepositoryInterface) => r.findBySlug("slug"),
        ["articles", "players", "staff"],
      ],
      [
        "findRelated",
        (r: ArticleRepositoryInterface) => r.findRelated("doc-1"),
        ["articles"],
      ],
      [
        "findRelatedByPerson",
        (r: ArticleRepositoryInterface) =>
          r.findRelatedByPerson("doc-1", person),
        ["articles"],
      ],
      [
        "findByLinkedMatch",
        (r: ArticleRepositoryInterface) => r.findByLinkedMatch("123"),
        ["articles"],
      ],
    ] as const;

    it.each(cases)(
      "%s revalidates every 15 min with %j",
      async (_n, read, tags) => {
        mockFetch.mockResolvedValueOnce(_n === "findBySlug" ? null : []);

        await runWithRepo(
          Effect.gen(function* () {
            return yield* read(yield* ArticleRepository);
          }),
        );

        expect(mockFetch).toHaveBeenLastCalledWith(
          expect.any(String),
          expect.any(Object),
          { next: { revalidate: 900, tags } },
        );
      },
    );
  });
});
