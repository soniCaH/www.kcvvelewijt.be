/**
 * The /nieuws listing's data (#3991, ADR 0003): the filter chips and the first
 * batch of articles, reduced to plain props. `page.tsx` runs it; a test gives
 * it `SanityService.layerTest`.
 *
 * Both reads are sections: the tag list is a filter facet and the grid has its
 * own retry UI in `NewsListingClient`, so a failed read degrades to an empty
 * list, logged, and keeps the page up (#2863).
 */
import { Effect } from "effect";
import { LISTING_INITIAL_TOTAL } from "@/lib/constants";
import { degradeSection } from "@/lib/effect/degrade";
import {
  findArticlesPaginated,
  findArticleTags,
  type ArticleVM,
  type TagCount,
} from "@/lib/repositories/article.repository";
import { paginateResults, type Paginated } from "@/lib/utils/pagination";
import { toCategoryChips } from "./categories";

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
        readArticlesPage({
          offset: 0,
          limit: LISTING_INITIAL_TOTAL,
          category,
        }),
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
