/**
 * The article reads over `SanityService.layerTest` (#3990, #3991, ADR 0002):
 * the rows are typed by Sanity typegen, a handler checks what each query sends
 * (params and cache options), and the real query function maps the rows.
 */
import { describe, expect, it } from "@effect/vitest";
import { vi } from "vitest";
import { Effect } from "effect";
import {
  ARTICLE_BY_SLUG_QUERY,
  ARTICLE_TAGS_QUERY,
  ARTICLES_PAGINATED_QUERY,
  ARTICLES_QUERY,
  findArticleBySlug,
  findArticlesForShare,
  findArticlesPaginated,
  findArticles,
  findArticleTags,
  findRelatedArticles,
  findRelatedArticlesByPerson,
  pickHomepageArticles,
  RELATED_ARTICLES_BY_PERSON_QUERY,
  RELATED_ARTICLES_QUERY,
  SHARE_ARTICLES_QUERY,
  toHomepageArticle,
} from "../article.repository";
import {
  SanityReadError,
  SanityService,
  type GroqCacheOptions,
} from "../../sanity/sanity-service";
import type {
  ARTICLE_BY_SLUG_QUERY_RESULT,
  ARTICLES_PAGINATED_QUERY_RESULT,
  ARTICLES_QUERY_RESULT,
  RELATED_ARTICLES_BY_PERSON_QUERY_RESULT,
  RELATED_ARTICLES_QUERY_RESULT,
} from "../../sanity/sanity.types";

// The edge: the editor's draft-mode cookie. `tests/setup.ts` defaults it to off.
const { draftMode } = vi.hoisted(() => ({
  draftMode: vi.fn(async () => ({ isEnabled: false })),
}));
vi.mock("next/headers", () => ({ draftMode }));

type Sent = Array<[Record<string, unknown>, GroqCacheOptions | undefined]>;

const listRow = (
  overrides: Partial<ARTICLES_QUERY_RESULT[number]> = {},
): ARTICLES_QUERY_RESULT[number] => ({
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
});

const detailRow = (
  overrides: Partial<NonNullable<ARTICLE_BY_SLUG_QUERY_RESULT>> = {},
): NonNullable<ARTICLE_BY_SLUG_QUERY_RESULT> => ({
  id: "article-1",
  updatedAt: "2026-03-21T12:00:00Z",
  title: "Test Article Detail",
  titleRich: null,
  lead: "Korte samenvatting.",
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
  body: null,
  relatedContent: null,
  mentionedPlayers: null,
  mentionedTeams: null,
  mentionedStaffMembers: null,
  callToAction: null,
  ...overrides,
});

const DAY = 24 * 60 * 60 * 1000;
const inDays = (days: number) =>
  new Date(Date.now() + days * DAY).toISOString();

const ctaTo = (
  reference: NonNullable<
    NonNullable<ARTICLE_BY_SLUG_QUERY_RESULT>["callToAction"]
  >["reference"],
) => ({
  question: "Kom je?",
  emphasis: null,
  lead: "Een lijntje tekst.",
  buttonLabel: "Lees meer",
  href: null,
  reference,
});

/** `findArticleBySlug` with the article-by-slug query answered by `row`. */
const bySlug = (row: ARTICLE_BY_SLUG_QUERY_RESULT, sent: Sent = []) =>
  findArticleBySlug("test-article-detail").pipe(
    Effect.provide(
      SanityService.layerTest({
        [ARTICLE_BY_SLUG_QUERY]: (params, cache) => {
          sent.push([params, cache]);
          return Effect.succeed(row);
        },
      }),
    ),
  );

describe("findArticles", () => {
  it.effect(
    "reads the featured-first list, tagged for the publish window",
    () =>
      Effect.gen(function* () {
        const sent: Sent = [];
        const rows = [
          listRow({ id: "older-featured", featured: true }),
          listRow({ id: "newest-unfeatured" }),
        ];
        const articles = yield* findArticles().pipe(
          Effect.provide(
            SanityService.layerTest({
              [ARTICLES_QUERY]: (params, cache) => {
                sent.push([params, cache]);
                return Effect.succeed(rows);
              },
            }),
          ),
        );

        // The order is the query's: nothing re-sorts it.
        expect(articles.map((a) => a.id)).toEqual([
          "older-featured",
          "newest-unfeatured",
        ]);
        expect(sent).toEqual([
          [{}, { revalidate: 900, tags: ["articles", "players", "staff"] }],
        ]);
        expect(ARTICLES_QUERY).toContain(
          "order(featured desc, publishedAt desc)",
        );
      }),
  );
});

describe("pickHomepageArticles (#3696)", () => {
  const featured = (id: string, publishedAt: string) =>
    listRow({ id, publishedAt, featured: true });
  const regular = (id: string, publishedAt: string) =>
    listRow({ id, publishedAt, featured: false });
  const picked = (rows: ARTICLES_QUERY_RESULT) =>
    pickHomepageArticles(rows.map((r) => ({ ...r, tags: [...r.tags] }))).map(
      (a) => a.id,
    );

  it("sorts a fifth featured article into the grid by date, not above newer regular articles", () => {
    expect(
      picked([
        featured("hero", "2026-10-18T10:00:00Z"),
        featured("row-1", "2026-10-01T10:00:00Z"),
        featured("row-2", "2026-07-08T10:00:00Z"),
        featured("row-3", "2026-04-27T10:00:00Z"),
        featured("old-featured", "2026-04-17T10:00:00Z"),
        regular("new-regular", "2026-10-30T10:00:00Z"),
        regular("old-regular", "2026-04-25T10:00:00Z"),
      ]),
    ).toEqual([
      "hero",
      "row-1",
      "row-2",
      "row-3",
      "new-regular",
      "old-regular",
      "old-featured",
    ]);
  });

  it("keeps a new regular article on the homepage when 10 or more articles are featured", () => {
    const ids = picked([
      ...Array.from({ length: 11 }, (_, i) =>
        featured(`featured-${i}`, `2026-01-${String(20 - i)}T10:00:00Z`),
      ),
      regular("new-regular", "2026-10-30T10:00:00Z"),
    ]);

    expect(ids).toHaveLength(10);
    expect(ids[4]).toBe("new-regular");
  });

  it("fills the hero and row with regular articles when fewer than 4 are featured", () => {
    expect(
      picked([
        featured("hero", "2026-01-01T10:00:00Z"),
        featured("row-1", "2026-01-02T10:00:00Z"),
        regular("row-2", "2026-03-01T10:00:00Z"),
        regular("row-3", "2026-02-01T10:00:00Z"),
        regular("grid-1", "2026-01-15T10:00:00Z"),
      ]),
    ).toEqual(["hero", "row-1", "row-2", "row-3", "grid-1"]);
  });

  it("compares grid dates as instants, across time-zone offsets", () => {
    const ids = picked([
      featured("hero", "2026-10-18T10:00:00Z"),
      featured("row-1", "2026-10-17T10:00:00Z"),
      featured("row-2", "2026-10-16T10:00:00Z"),
      featured("row-3", "2026-10-15T10:00:00Z"),
      regular("earlier-instant", "2026-04-27T21:00:00+02:00"),
      regular("later-instant", "2026-04-27T20:00:00.000Z"),
    ]);

    expect(ids.slice(4)).toEqual(["later-instant", "earlier-instant"]);
  });
});

describe("toHomepageArticle", () => {
  const vm = (overrides: Partial<ARTICLES_QUERY_RESULT[number]> = {}) => {
    const row = listRow(overrides);
    return { ...row, tags: [...row.tags] };
  };

  it("maps the card fields; no derived alt (#2559)", () => {
    const hp = toHomepageArticle(vm());

    expect(hp.href).toBe("/nieuws/test-article");
    expect(hp.title).toBe("Test Article");
    expect("imageAlt" in hp).toBe(false);
    expect(hp.imageUrl).toBe("https://cdn.sanity.io/cover.webp");
    expect(hp.tags).toEqual([
      { name: "Eerste ploeg" },
      { name: "Wedstrijdverslag" },
    ]);
  });

  it("leaves a missing cover and a missing LQIP undefined, never a generic literal (#2401)", () => {
    const hp = toHomepageArticle(vm({ coverImageUrl: null }));

    expect(hp.imageUrl).toBeUndefined();
    expect(hp.imageLqip).toBeUndefined();
  });

  it("forwards imageLqip so <NewsCard> can render a blur placeholder (#2401)", () => {
    expect(
      toHomepageArticle(vm({ coverImageLqip: "data:image/jpeg;base64,/9j..." }))
        .imageLqip,
    ).toBe("data:image/jpeg;base64,/9j...");
  });

  it("forwards articleType, and keeps a legacy untyped article null", () => {
    expect(toHomepageArticle(vm({ articleType: "transfer" })).articleType).toBe(
      "transfer",
    );
    expect(toHomepageArticle(vm({ articleType: null })).articleType).toBeNull();
  });
});

describe("findArticlesPaginated", () => {
  const read = (
    params: { offset: number; limit: number; category?: string },
    sent: Sent,
    rows: ARTICLES_PAGINATED_QUERY_RESULT = [],
  ) =>
    findArticlesPaginated(params).pipe(
      Effect.provide(
        SanityService.layerTest({
          [ARTICLES_PAGINATED_QUERY]: (p, cache) => {
            sent.push([p, cache]);
            return Effect.succeed(rows);
          },
        }),
      ),
    );

  it.effect("sends offset, end and category", () =>
    Effect.gen(function* () {
      const sent: Sent = [];
      yield* read({ offset: 3, limit: 6, category: "Jeugd" }, sent);

      expect(sent).toEqual([
        [{ offset: 3, end: 9, category: "Jeugd" }, undefined],
      ]);
    }),
  );

  it.effect("defaults the category to the empty string", () =>
    Effect.gen(function* () {
      const sent: Sent = [];
      yield* read({ offset: 0, limit: 9 }, sent);

      expect(sent[0]?.[0]).toMatchObject({ category: "" });
    }),
  );

  it.effect(
    "widens a row to an article VM: lead and type kept, the rest null",
    () =>
      Effect.gen(function* () {
        const articles = yield* read(
          { offset: 0, limit: 1 },
          [],
          [
            {
              id: "a",
              title: "A",
              lead: "Dek",
              slug: "a",
              publishedAt: "2026-03-20T10:00:00Z",
              featured: false,
              tags: [],
              articleType: "interview",
              coverImageUrl: null,
            },
          ],
        );

        expect(articles).toEqual([
          expect.objectContaining({
            lead: "Dek",
            articleType: "interview",
            subjects: null,
            firstTransferFact: null,
            firstEventFact: null,
            coverImageLqip: null,
          }),
        ]);
      }),
  );
});

describe("findArticleBySlug", () => {
  it.effect(
    "sends preview=false outside preview mode, tagged for the publish window",
    () =>
      Effect.gen(function* () {
        const sent: Sent = [];
        yield* bySlug(detailRow(), sent);

        expect(sent).toEqual([
          [
            { slug: "test-article-detail", preview: false },
            { revalidate: 900, tags: ["articles", "players", "staff"] },
          ],
        ]);
      }),
  );

  it.effect("sends preview=true in preview mode (the window is skipped)", () =>
    Effect.gen(function* () {
      draftMode.mockResolvedValueOnce({ isEnabled: true });
      const sent: Sent = [];
      const result = yield* bySlug(detailRow(), sent);

      expect(result).not.toBeNull();
      expect(sent[0]?.[0]).toEqual({
        slug: "test-article-detail",
        preview: true,
      });
    }),
  );

  it.effect("returns the row unchanged when nothing in it is unpublished", () =>
    Effect.gen(function* () {
      const row = detailRow({
        articleType: "matchRecap",
        linkedMatch: "67890",
        author: "Tom De Smet",
        photographer: "An Verheyden",
      });

      expect(yield* bySlug(row)).toEqual(row);
    }),
  );

  it.effect("returns null for an unknown slug", () =>
    Effect.gen(function* () {
      expect(yield* bySlug(null)).toBeNull();
    }),
  );

  // A subject read: only `null` is a 404, a failed read takes the page down.
  it.effect(
    "leaves a failed read in the error channel, never reads it as no such article",
    () =>
      Effect.gen(function* () {
        const error = yield* findArticleBySlug("test-article-detail").pipe(
          Effect.provide(
            SanityService.layerTest({
              [ARTICLE_BY_SLUG_QUERY]: () =>
                Effect.fail(
                  new SanityReadError({
                    cause: new Error("Sanity is unreachable"),
                  }),
                ),
            }),
          ),
          Effect.flip,
        );

        expect(error._tag).toBe("SanityReadError");
      }),
  );

  it.effect(
    "drops a callToAction reference to an article scheduled for later",
    () =>
      Effect.gen(function* () {
        const result = yield* bySlug(
          detailRow({
            callToAction: ctaTo({
              _type: "article",
              slug: "toekomstig-artikel",
              psdId: null,
              archived: null,
              publishedAt: inDays(1),
              unpublishAt: null,
            }),
          }),
        );

        expect(result?.callToAction?.reference).toBeNull();
      }),
  );

  it.effect("drops a callToAction reference to an expired article", () =>
    Effect.gen(function* () {
      const result = yield* bySlug(
        detailRow({
          callToAction: ctaTo({
            _type: "article",
            slug: "verlopen-artikel",
            psdId: null,
            archived: null,
            publishedAt: "2026-01-01T10:00:00Z",
            unpublishAt: inDays(-1),
          }),
        }),
      );

      expect(result?.callToAction?.reference).toBeNull();
    }),
  );

  it.effect(
    "keeps a callToAction reference to an article within its publish window",
    () =>
      Effect.gen(function* () {
        const result = yield* bySlug(
          detailRow({
            callToAction: ctaTo({
              _type: "article",
              slug: "geldig-artikel",
              psdId: null,
              archived: null,
              publishedAt: inDays(-1),
              unpublishAt: inDays(1),
            }),
          }),
        );

        expect(result?.callToAction?.reference).toEqual(
          expect.objectContaining({ _type: "article", slug: "geldig-artikel" }),
        );
      }),
  );

  it.effect("leaves a callToAction reference to a non-article untouched", () =>
    Effect.gen(function* () {
      const result = yield* bySlug(
        detailRow({
          callToAction: ctaTo({
            _type: "team",
            slug: "eerste-ploeg",
            psdId: null,
            archived: false,
            publishedAt: null,
            unpublishAt: null,
          }),
        }),
      );

      expect(result?.callToAction?.reference).toEqual(
        expect.objectContaining({ _type: "team", slug: "eerste-ploeg" }),
      );
    }),
  );

  it.effect(
    "filters unpublished article entries out of relatedContent but keeps players",
    () =>
      Effect.gen(function* () {
        const result = yield* bySlug(
          detailRow({
            relatedContent: [
              {
                _type: "article",
                _id: "future-art",
                title: "Future curated",
                slug: "future-curated",
                publishedAt: inDays(1),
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

        expect(result?.relatedContent).toEqual([
          expect.objectContaining({ _type: "player", _id: "player-9" }),
        ]);
      }),
  );

  it.effect("keeps relatedContent null when the row has none", () =>
    Effect.gen(function* () {
      const result = yield* bySlug(detailRow({ relatedContent: null }));

      expect(result?.relatedContent).toBeNull();
    }),
  );
});

describe("findArticleTags", () => {
  it.effect(
    "counts the published articles per tag, skipping null tags (#3432), with no cache options",
    () =>
      Effect.gen(function* () {
        const sent: Sent = [];
        // One entry per (article, tag) pair.
        const tags = yield* findArticleTags().pipe(
          Effect.provide(
            SanityService.layerTest({
              [ARTICLE_TAGS_QUERY]: (params, cache) => {
                sent.push([params, cache]);
                return Effect.succeed(["Jeugd", "A-Ploeg", "Jeugd", null]);
              },
            }),
          ),
        );

        expect(tags).toEqual([
          { name: "Jeugd", count: 2 },
          { name: "A-Ploeg", count: 1 },
        ]);
        // The read carried no tags or window before the move either.
        expect(sent).toEqual([[{}, undefined]]);
      }),
  );
});

describe("findArticlesForShare (#3540)", () => {
  it.effect(
    "passes the deep-linked slug, or an empty one when there is none",
    () =>
      Effect.gen(function* () {
        const sent: Sent = [];
        const layer = SanityService.layerTest({
          [SHARE_ARTICLES_QUERY]: (params, cache) => {
            sent.push([params, cache]);
            return Effect.succeed({ list: [], picked: null });
          },
        });

        yield* findArticlesForShare("nieuwe-kantine").pipe(
          Effect.provide(layer),
        );
        yield* findArticlesForShare(undefined).pipe(Effect.provide(layer));

        expect(sent).toEqual([
          [{ slug: "nieuwe-kantine" }, undefined],
          [{ slug: "" }, undefined],
        ]);
      }),
  );
});

describe("findRelatedArticles", () => {
  const row: RELATED_ARTICLES_QUERY_RESULT[number] = {
    id: "article-1",
    title: "Zege tegen Perk",
    slug: "zege-tegen-perk",
    publishedAt: "2026-09-01T10:00:00Z",
    featured: false,
    tags: ["A-Ploeg"],
    coverImageUrl: null,
  };

  it.effect(
    "returns the rows as article VMs, tagged articles, for the given document",
    () =>
      Effect.gen(function* () {
        const sent: Sent = [];
        const articles = yield* findRelatedArticles("doc-123").pipe(
          Effect.provide(
            SanityService.layerTest({
              [RELATED_ARTICLES_QUERY]: (params, cache) => {
                sent.push([params, cache]);
                return Effect.succeed([row]);
              },
            }),
          ),
        );

        expect(articles.map((a) => a.id)).toEqual(["article-1"]);
        expect(sent).toEqual([
          [{ documentId: "doc-123" }, { revalidate: 900, tags: ["articles"] }],
        ]);
      }),
  );
});

describe("findRelatedArticlesByPerson", () => {
  const person = { firstName: "Jan", lastName: "Peeters" };

  // The person query's projection: the related-card fields plus `linked` (the
  // reference edge) and `bodyText` (null for linked rows).
  const personRow = (
    id: string,
    overrides: { linked?: boolean; bodyText?: string | null } = {},
  ): RELATED_ARTICLES_BY_PERSON_QUERY_RESULT[number] => ({
    id,
    title: `Article ${id}`,
    slug: `article-${id}`,
    publishedAt: "2026-03-20T10:00:00Z",
    featured: false,
    tags: [],
    coverImageUrl: null,
    linked: overrides.linked ?? false,
    bodyText: overrides.bodyText ?? null,
  });

  const run = (
    rows: RELATED_ARTICLES_BY_PERSON_QUERY_RESULT,
    p = person,
    sent: Sent = [],
    related: RELATED_ARTICLES_QUERY_RESULT = [],
  ) =>
    findRelatedArticlesByPerson("player-1", p).pipe(
      Effect.provide(
        SanityService.layerTest({
          [RELATED_ARTICLES_BY_PERSON_QUERY]: (params, cache) => {
            sent.push([params, cache]);
            return Effect.succeed(rows);
          },
          [RELATED_ARTICLES_QUERY]: (params, cache) => {
            sent.push([params, cache]);
            return Effect.succeed(related);
          },
        }),
      ),
    );

  it.effect(
    "lists linked articles first, then name-matched ones, each in the query's newest-first order",
    () =>
      Effect.gen(function* () {
        const articles = yield* run([
          personRow("named-new", { bodyText: "Jan Peeters scoort." }),
          personRow("linked-new", { linked: true }),
          personRow("named-old", { bodyText: "Coach over Jan Peeters." }),
          personRow("linked-old", { linked: true }),
        ]);

        expect(articles.map((a) => a.id)).toEqual([
          "linked-new",
          "linked-old",
          "named-new",
          "named-old",
        ]);
      }),
  );

  it.effect(
    "returns an article that is both linked and name-matched once",
    () =>
      Effect.gen(function* () {
        const articles = yield* run([
          personRow("both", { linked: true, bodyText: "Jan Peeters" }),
        ]);

        expect(articles.map((a) => a.id)).toEqual(["both"]);
      }),
  );

  it.effect(
    "drops a candidate that only shares tokens with the full name",
    () =>
      Effect.gen(function* () {
        // GROQ `match` tokenizes: every body below holds the words, not the phrase.
        const articles = yield* run([
          personRow("last-name-only", {
            bodyText: "Piet Peeters en Jan Dewit spelen samen.",
          }),
          personRow("reversed", { bodyText: "Peeters Jan blijft thuis." }),
          personRow("longer-word", { bodyText: "Jan Peetersen kwam langs." }),
          personRow("real", { bodyText: "Trainer Jan Peeters tekent bij." }),
        ]);

        expect(articles.map((a) => a.id)).toEqual(["real"]);
      }),
  );

  it.effect(
    "confirms the phrase across case, whitespace and apostrophe style",
    () =>
      Effect.gen(function* () {
        const articles = yield* run(
          [
            personRow("curly", { bodyText: "Wim D’hondt vertrekt." }),
            personRow("spaced", { bodyText: "WIM  D'HONDT\nblijft." }),
          ],
          { firstName: "Wim", lastName: "D'hondt" },
        );

        expect(articles.map((a) => a.id)).toEqual(["curly", "spaced"]);
      }),
  );

  it.effect("sends the full name as the match phrase, tagged articles", () =>
    Effect.gen(function* () {
      const sent: Sent = [];
      yield* run([], person, sent);

      expect(sent).toEqual([
        [
          { documentId: "player-1", phrase: "Jan Peeters" },
          { revalidate: 900, tags: ["articles"] },
        ],
      ]);
    }),
  );

  it.effect(
    "never matches on the last name alone: a missing first name falls back to the reference edge",
    () =>
      Effect.gen(function* () {
        const sent: Sent = [];
        const articles = yield* run(
          [],
          { firstName: " ", lastName: "Peeters" },
          sent,
          [
            {
              id: "linked",
              title: "Linked",
              slug: "linked",
              publishedAt: "2026-03-20T10:00:00Z",
              featured: false,
              tags: [],
              coverImageUrl: null,
            },
          ],
        );

        expect(articles.map((a) => a.id)).toEqual(["linked"]);
        expect(sent[0]?.[0]).toEqual({ documentId: "player-1" });
      }),
  );
});
