/**
 * Homepage: runs the loader and renders the view (#3994, ADR 0003).
 * `loader.ts` holds the reads, `view.tsx` the markup.
 */
import type { Metadata } from "next";
import { runPromise } from "@/lib/effect/runtime";
import { DEFAULT_OG_IMAGE, SITE_CONFIG, MOTTO } from "@/lib/constants";
import { loadHomePage } from "./loader";
import { HomePageView } from "./view";

export const generateMetadata = async (): Promise<Metadata> => {
  const title = MOTTO;
  const description = "Startpagina van stamnummer 00055: KCVV Elewijt.";
  return {
    title,
    description,
    keywords:
      "KCVV, Voetbal, Elewijt, Crossing, KCVVE, Zemst, 00055, 55, 1982, 1980",
    alternates: { canonical: SITE_CONFIG.siteUrl },
    openGraph: {
      title,
      description,
      url: SITE_CONFIG.siteUrl,
      type: "website",
      images: [DEFAULT_OG_IMAGE],
    },
  };
};

const HomePage = async () => {
  // Every read is a section the loader degrades on its own: nothing it leaves
  // behind can fail the page.
  const data = await runPromise(loadHomePage());
  return <HomePageView {...data} />;
};

export default HomePage;

/**
 * Enable ISR with 15 minute revalidation — the homepage renders live PSD
 * match data (next match), so its cache is aligned to the BFF freshness window.
 */
export const revalidate = 900;
