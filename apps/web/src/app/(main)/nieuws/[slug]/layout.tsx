import { layoutOr404 } from "@/lib/server/layout-or-404";
import { fetchArticleOrNull } from "./article-data";

interface ArticleLayoutProps {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}

/**
 * Same-segment layout — the existence check that gets a real `404` instead
 * of a soft one (#2968). See `(main)/spelers/[slug]/layout.tsx` for the full
 * mechanism doc — this route mirrors it exactly. No ancestor `loading.tsx`
 * sits above this segment: the list page lives at `(landing)/nieuws/`, a
 * different route-group branch.
 */
const ArticleLayout = async ({ children, params }: ArticleLayoutProps) =>
  layoutOr404(await fetchArticleOrNull((await params).slug), children);

export default ArticleLayout;
