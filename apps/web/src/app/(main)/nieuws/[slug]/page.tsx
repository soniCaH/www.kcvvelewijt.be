/**
 * Article Detail Page: runs the loader and renders the view (#3991, ADR 0003).
 * `article-data.ts` holds the subject read the layout and the metadata share,
 * `loader.ts` the reads around it, `view.tsx` the markup.
 */

import { notFound } from "next/navigation";
import { runPromise } from "@/lib/effect/runtime";
import { SITE_CONFIG, DEFAULT_OG_IMAGE } from "@/lib/constants";
import { fetchArticleOrNull } from "./article-data";
import { loadArticlePage } from "./loader";
import { ArticlePageView } from "./view";

interface ArticlePageProps {
  params: Promise<{ slug: string }>;
}

// Deliberately empty (#3135, flake class H): an enumerated slug is rendered at
// build, so its own subject read runs against live Sanity and one 503 there
// killed the whole build. Each slug renders on its first request instead and
// ISR caches it; a failed first request is a 500 that is never cached.
// Required all the same: without this export `revalidate` is inert (#2391).
export const generateStaticParams = async () => {
  return [];
};

/**
 * Produce page and Open Graph metadata for the article identified by the route params.
 *
 * @param params - Route parameters (resolve to obtain the article slug) used to locate the article
 * @returns A metadata object with `title`, `description`, and an `openGraph` object containing `title`, `description`, `type`, optional `publishedTime`, `authors`, and `images`. If the article cannot be found, returns a title indicating the article was not found.
 */
export const generateMetadata = async ({ params }: ArticlePageProps) => {
  const { slug } = await params;
  // Subject read: this route's metadata is entirely about this one article,
  // so a failed read takes it down with it — `null` (genuinely no such
  // article) is the only case that degrades to the "niet gevonden" fallback
  // (#2864).
  const article = await fetchArticleOrNull(slug);
  if (!article)
    return {
      title: "Artikel niet gevonden",
      // #2963/#2968: belt-and-braces. The same-segment `layout.tsx` now
      // gets a real 404 here, but this noindex stays in case a future
      // `loading.tsx`/ancestor boundary ever reintroduces the soft 200.
      robots: { index: false, follow: false },
    };

  const description =
    article.metaDescription?.trim() ||
    `${article.title} — Nieuws van KCVV Elewijt`;
  const ogImageUrl = article.ogImageUrl || article.coverImageUrl;
  const ogImage = ogImageUrl
    ? { url: ogImageUrl, alt: article.title }
    : DEFAULT_OG_IMAGE;

  return {
    title: article.title,
    description,
    alternates: { canonical: `${SITE_CONFIG.siteUrl}/nieuws/${slug}` },
    openGraph: {
      title: article.title,
      description,
      type: "article" as const,
      publishedTime: article.publishedAt ?? undefined,
      authors: ["KCVV Elewijt"],
      images: [ogImage],
    },
  };
};

/**
 * Render the article detail page for the provided route slug (or a 404 when the
 * article is missing). Single-column layout with no sidebar.
 */
const ArticlePage = async ({ params }: ArticlePageProps) => {
  const { slug } = await params;

  // Subject read: the article is this page's entire content, so a failed
  // read takes it down with it — `null` (genuinely no such article) is the
  // only case that resolves to `notFound()` (#2864). The same-segment
  // `layout.tsx` already ran this exact check before the shell flushed
  // (#2968); `cache()` means this call reuses that read.
  const article = await fetchArticleOrNull(slug);

  if (!article) notFound();

  // The loader degrades both BFF reads itself: nothing is left in its error
  // channel.
  const data = await runPromise(loadArticlePage(article));

  return <ArticlePageView {...data} />;
};

export default ArticlePage;

// 15m ISR — article publishes invalidate on demand via /api/revalidate
// (revalidatePath '/nieuws/<slug>' + revalidateTag 'articles'), so the window
// is not what keeps the editorial content fresh.
//
// It is what bounds a failure. Two BFF-fed sections render here — the linked
// match card and the auto related row — and both degrade to nothing rather than
// throwing (#2433 rule 3/4). A degraded render *succeeds*, so it is written into
// the cache and repeated for the whole window: at 24h a one-second blip cost a
// day of missing match chrome. #2433 rule 5 caps any route carrying a BFF-fed
// section at 900s, which is the window the section reads' own freshness
// (`/ploegen/[slug]`, `<MatchStrip>`) already runs at.
//
// This overturns the #2330 cache-freshness audit, which kept 24h on the grounds
// that Sanity is webhook-fresh and the PSD chrome is post-hoc enhancement. Both
// remain true; what the audit did not weigh is that a *failed* enhancement is
// cached exactly as long as a successful one.
export const revalidate = 900;
