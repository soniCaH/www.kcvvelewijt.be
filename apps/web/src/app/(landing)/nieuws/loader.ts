/**
 * The /nieuws listing's data (#3991, ADR 0003): the filter chips and the first
 * batch of articles, reduced to plain props. `page.tsx` runs it; a test gives
 * it `SanityService.layerTest`.
 *
 * Both reads are sections: the tag list is a filter facet and the grid has its
 * own retry UI in `NewsListingClient`, so a failed read degrades to an empty
 * list, logged, and keeps the page up (#2863).
 */
import { Effect, Schema as S } from "effect";
import { LISTING_INITIAL_TOTAL } from "@/lib/constants";
import { degradeSection } from "@/lib/effect/degrade";
import {
  findArticlesPaginated,
  findArticleTags,
  type ArticleVM,
  type TagCount,
} from "@/lib/repositories/article.repository";
import {
  clampListingWindow,
  paginateResults,
  type Paginated,
} from "@/lib/utils/pagination";
import { toCategoryChips } from "./categories";

/**
 * The window and category of one archive read. `?categorie=` is visitor input
 * as much as the server action's argument is, so both decode it with this
 * schema before it reaches GROQ (#3875).
 */
export const ArticlesParams = S.Struct({
  offset: S.Number,
  limit: S.Number,
  // Tags carry no length limit in the Studio schema; 100 is a generous bound.
  category: S.optional(S.String.pipe(S.check(S.isMaxLength(100)))),
});

const decodeArticlesParams = S.decodeUnknownSync(ArticlesParams);

/**
 * The window and category a client asked for, decoded and clamped before they
 * reach GROQ. `fetchArticlesAction` is a public POST endpoint, so its argument
 * is untrusted: a bad shape throws, an oversized or negative window is clamped
 * (#3875, #2569).
 */
export const decodeArticlesWindow = (params: unknown) => {
  const decoded = decodeArticlesParams(params);
  const { offset, limit } = clampListingWindow(decoded);
  return { offset, limit, category: decoded.category };
};

/**
 * One window of the archive, newest first. It reads one row past `limit`, so
 * `hasMore` needs no count query. The loader and `fetchArticlesAction` share
 * it; the typed `SanityReadError` stays in the channel for each to resolve.
 */
export const readArticlesPage = Effect.fn("readArticlesPage")(
  function* (params: { offset: number; limit: number; category?: string }) {
    const articles = yield* findArticlesPaginated({
      offset: params.offset,
      limit: params.limit + 1,
      category: params.category,
    });
    return paginateResults(articles, params.limit);
  },
);

export const loadNewsPage = Effect.fn("loadNewsPage")(function* (
  category: string | undefined,
) {
  const [allTags, initialBatch] = yield* Effect.all(
    [
      degradeSection(
        findArticleTags(),
        [] as TagCount[],
        "[NewsPage] tags read failed; falling back to an empty category list.",
      ),
      degradeSection(
        // A `?categorie=` that fails the schema reads nothing and degrades to
        // the empty grid, as the action's decode did when the page called it.
        S.decodeUnknownEffect(ArticlesParams)({
          offset: 0,
          limit: LISTING_INITIAL_TOTAL,
          category,
        }).pipe(Effect.flatMap(readArticlesPage)),
        { items: [], hasMore: false } as Paginated<ArticleVM>,
        "[NewsPage] initial articles read failed; falling back to an empty grid.",
      ),
    ],
    { concurrency: "unbounded" },
  );

  return {
    initialArticles: initialBatch.items,
    hasMore: initialBatch.hasMore,
    categories: toCategoryChips(allTags),
    // Every tag filters through `?categorie=`, also those with no chip (#3432).
    filterSlugs: allTags.map((t) => t.name),
    initialCategory: category,
  };
});

export type NewsPageData = Effect.Success<ReturnType<typeof loadNewsPage>>;
