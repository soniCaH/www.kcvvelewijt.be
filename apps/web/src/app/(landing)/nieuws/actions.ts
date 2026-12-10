"use server";

import { Effect } from "effect";
import { runPromise } from "@/lib/effect/runtime";
import type { ArticleVM } from "@/lib/repositories/article.repository";
import type { Paginated } from "@/lib/utils/pagination";
import { decodeArticlesWindow, readArticlesPage } from "./loader";

export const fetchArticlesAction = async (params: {
  offset: number;
  limit: number;
  category?: string;
}): Promise<Paginated<ArticleVM>> => {
  // `"use server"` makes this a public endpoint: decode, then clamp, before GROQ.
  const window = decodeArticlesWindow(params);

  return runPromise(
    readArticlesPage(window).pipe(
      // A failed read must reject, not degrade (#2863 review round 2).
      // `NewsListingClient` is this action's only caller (its "load more"
      // footer and its category-chip switch) and both `try/catch` a rejection
      // into the "Artikelen laden mislukt." notice with a working retry. A
      // degraded empty success would read as "no more articles" or "empty
      // category" on what is a Sanity blip, and a category switch would still
      // write the wrong category into the URL, since that write is gated on
      // the fetch resolving, not on its being correct.
      Effect.orDie,
    ),
  );
};
