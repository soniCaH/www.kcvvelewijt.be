/**
 * Photo gallery list page (`/galerij`): runs the loader and renders the view
 * (#3994, ADR 0003). `loader.ts` holds the read, `view.tsx` the markup.
 */

import { Effect } from "effect";
import { LISTING_INITIAL_TOTAL } from "@/lib/constants";
import { runPromise } from "@/lib/effect/runtime";
import { buildPageMetadata } from "@/lib/seo/page-metadata";
import { fetchGalleriesAction } from "./actions";
import { loadGalleriesWindow } from "./loader";
import { GalleriesPageView } from "./view";

export const metadata = buildPageMetadata({
  title: "Fotogalerij",
  description:
    "Foto's van wedstrijden, evenementen en clubmomenten van KCVV Elewijt.",
  path: "/galerij",
  ogTitle: "Fotogalerij - KCVV Elewijt",
  ogDescription: "Foto's van wedstrijden, evenementen en clubmomenten",
  keywords: ["foto's", "galerij", "fotogalerij", "beelden", "KCVV Elewijt"],
});

// Galleries change rarely — 24h ISR (align with #1921).
export const revalidate = 86400;

const GalerijPage = async () => {
  const initial = await runPromise(
    loadGalleriesWindow({ offset: 0, limit: LISTING_INITIAL_TOTAL }).pipe(
      // The list is this page's subject: under ISR a caught failure would
      // cache an empty list for the whole window, a throw keeps the last good page.
      Effect.orDie,
    ),
  );
  return (
    <GalleriesPageView
      initial={initial}
      fetchGalleries={fetchGalleriesAction}
    />
  );
};

export default GalerijPage;
