/**
 * Photo gallery detail page (`/galerij/[slug]`): runs the loader and renders
 * the view (#3994, ADR 0003). `read.ts` holds the gallery read the layout and
 * the metadata share, `loader.ts` the related row, `view.tsx` the markup.
 * 15 min ISR: the semantic tier reads the BFF, so a degraded render may not
 * outlive 900s (#2563 rule 5 in `cross-page-consistency.test.ts`).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { runPromise } from "@/lib/effect/runtime";
import { SITE_CONFIG, DEFAULT_OG_IMAGE } from "@/lib/constants";
import { loadGalleryPage } from "./loader";
import { readGallery } from "./read";
import { GalleryPageView } from "./view";

interface GalleryPageProps {
  params: Promise<{ slug: string }>;
}

export const revalidate = 900;

/** First gallery image at 1200×630 for the social share card. */
const ogImageUrl = (url: string | null | undefined): string | null => {
  return url ? `${url}?w=1200&h=630&fit=crop&auto=format` : null;
};

// Deliberately empty (#3135, flake class H): an enumerated slug is rendered at
// build, so its own subject read runs against live Sanity and one 503 there
// killed the whole build. Each slug renders on its first request instead and
// ISR caches it; a failed first request is a 500 that is never cached.
// Required all the same: without this export `revalidate` is inert (#2391).
export const generateStaticParams = async () => {
  return [];
};

export const generateMetadata = async ({
  params,
}: GalleryPageProps): Promise<Metadata> => {
  const { slug } = await params;
  // Subject read: this route's metadata is entirely about this one gallery,
  // so a failed read takes it down with it — `null` (genuinely no such
  // gallery) is the only case that degrades to the "niet gevonden" fallback
  // (#2864).
  const gallery = await readGallery(slug);
  if (!gallery)
    return {
      title: "Galerij niet gevonden",
      // #2963/#2968: belt-and-braces. The same-segment `layout.tsx` now
      // gets a real 404 here, but this noindex stays in case a future
      // `loading.tsx`/ancestor boundary ever reintroduces the soft 200.
      robots: { index: false, follow: false },
    };

  const description =
    gallery.descriptionText || `Foto's van ${gallery.title} — KCVV Elewijt`;
  const og = ogImageUrl(gallery.images?.[0]?.url);

  return {
    title: gallery.title,
    description,
    alternates: { canonical: `${SITE_CONFIG.siteUrl}/galerij/${slug}` },
    openGraph: {
      title: gallery.title,
      description,
      type: "website",
      images: og
        ? [{ url: og, alt: gallery.images?.[0]?.alt || gallery.title }]
        : [DEFAULT_OG_IMAGE],
    },
  };
};

const GalleryDetailPage = async ({ params }: GalleryPageProps) => {
  const { slug } = await params;
  // Subject read: `null` (genuinely no such gallery) is the only case that
  // resolves to `notFound()` (#2864). The same-segment `layout.tsx` already ran
  // this exact check before the shell flushed (#2968); `cache()` means this
  // call reuses that read.
  const gallery = await readGallery(slug);
  if (!gallery) notFound();

  const data = await runPromise(loadGalleryPage(gallery));
  return <GalleryPageView {...data} />;
};

export default GalleryDetailPage;
