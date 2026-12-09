/**
 * News Listing Page: runs the loader and renders the view (#3991, ADR 0003).
 * `loader.ts` holds the reads, `view.tsx` the markup.
 *
 * No route-segment `revalidate`: the page awaits `searchParams` for
 * `?categorie=`, so the segment is dynamic and a window would be inert (#2391).
 */

import type { Metadata } from "next";
import { runPromise } from "@/lib/effect/runtime";
import { buildPageMetadata } from "@/lib/seo/page-metadata";
import { firstParam } from "@/hooks/filterParam";
import { fetchArticlesAction } from "./actions";
import { loadNewsPage } from "./loader";
import { NewsPageView } from "./view";

interface NewsPageProps {
  searchParams: Promise<{ categorie?: string | string[] }>;
}

// `?categorie=` is deliberately not read: echoing a visitor-supplied value into
// the title or description would make any string indexable page copy (#3483).
// Every ?categorie view canonicalizes to the unfiltered /nieuws listing so the
// filtered permutations don't compete as duplicate URLs (SEO-3).
export const metadata: Metadata = buildPageMetadata({
  title: "Nieuwsarchief",
  description:
    "Bekijk al het nieuws van KCVV Elewijt. Filter op categorie of zoek naar specifieke artikelen.",
  path: "/nieuws",
});

const NewsPage = async ({ searchParams }: NewsPageProps) => {
  const params = await searchParams;
  const data = await runPromise(loadNewsPage(firstParam(params.categorie)));

  return <NewsPageView {...data} fetchArticles={fetchArticlesAction} />;
};

export default NewsPage;
