import type { MetadataRoute } from "next";

import { SITE_CONFIG } from "@/lib/constants";
import { readOptionalServerEnv } from "@/lib/env/server";

// The signal half of #3949; the block is the deny route in `vercel.json`, and
// `robots.test.ts` keeps both on the same agents and prefixes. Never add
// `facebookexternalhit`: it builds the link-preview card.
const META_CRAWLERS = ["meta-externalagent", "meta-webindexer"];
const META_DISALLOW = ["/wedstrijd/", "/tegenstander/", "/ploegen/"];

const robots = (): MetadataRoute.Robots => {
  const isProduction = readOptionalServerEnv().VERCEL_ENV === "production";

  return {
    rules: isProduction
      ? [
          {
            userAgent: "*",
            allow: ["/", "/llms.txt"],
            // Opponent pages are noindex and not in the sitemap; this stops crawlers spending PSD calls there (#3622).
            disallow: ["/tegenstander/"],
          },
          ...META_CRAWLERS.map((userAgent) => ({
            userAgent,
            disallow: META_DISALLOW,
          })),
        ]
      : { userAgent: "*", disallow: "/" },
    sitemap: `${SITE_CONFIG.siteUrl}/sitemap.xml`,
  };
};

export default robots;
