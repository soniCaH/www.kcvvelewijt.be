import type { MetadataRoute } from "next";
import { unstable_rethrow } from "next/navigation";

import { runPromise } from "@/lib/effect/runtime";
import nextConfig from "../../next.config";
import {
  buildSitemap,
  EMPTY_SITEMAP_DATA,
  loadSitemapData,
} from "./sitemap-loader";

// Rendered per request, not prerendered (#3495). #3472 used `revalidate = 3600`
// and Next honours it (`x-nextjs-cache: STALE` on `next start`), but on Vercel
// the prerendered sitemap is served as a static file - same headers as
// robots.txt - and stayed frozen at the deploy (`age` > 4800 s, always HIT).
// A request-time route has no prerendered copy to freeze, so new, scheduled
// and expired articles show up on the next crawl. Never use `revalidate` here.
export const dynamic = "force-dynamic";

// The data and the entries are `./sitemap-loader.ts` (#3995): this file runs
// the loader, which degrades every read on its own, and builds the file.
const sitemap = async (): Promise<MetadataRoute.Sitemap> => {
  const now = new Date();
  // A broken `AppLayer` fails outside the effect, where the loader's own
  // degrading cannot see it: a sitemap of the static routes still beats a 500
  // that drops every URL for crawlers. A guarded old site, on the suppressions list.
  const data = await (async () => {
    try {
      return await runPromise(loadSitemapData(now));
    } catch (error) {
      unstable_rethrow(error);
      console.error("[sitemap] data load failed:", error);
      return EMPTY_SITEMAP_DATA;
    }
  })();
  const redirectedSources = new Set(
    (await nextConfig.redirects?.())?.map((r) => r.source),
  );
  return buildSitemap(data, redirectedSources, now);
};

export default sitemap;
