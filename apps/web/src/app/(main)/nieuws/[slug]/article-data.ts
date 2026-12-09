import { cache } from "react";
import { Effect } from "effect";
import { runPromise } from "@/lib/effect/runtime";
import { findArticleBySlug } from "@/lib/repositories/article.repository";

/**
 * Subject read shared by `layout.tsx` (the existence check, #2968),
 * `generateMetadata` and the page of `/nieuws/[slug]`: the article is this
 * page's entire content, so a failed read takes it down with it via
 * `Effect.orDie` (#2864); `null` (genuinely no such article) is the only value
 * that gives a 404.
 *
 * Wrapped in React `cache()` so the three share one read per request instead of
 * three (#2441).
 */
export const fetchArticleOrNull = cache(async function fetchArticleOrNull(
  slug: string,
) {
  return runPromise(
    // Subject read: the article is the whole page, so a failed read takes it
    // down with it; `null` (no such article) is the only value that 404s.
    findArticleBySlug(slug).pipe(Effect.orDie),
  );
});
