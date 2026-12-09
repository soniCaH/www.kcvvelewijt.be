/**
 * Photo gallery detail page (`/galerij/[slug]`) as a plain view (#3994, ADR
 * 0003).
 *
 * Renders the gallery's thumbnail grid + `yet-another-react-lightbox` viewer
 * (`<GalleryLightbox>`), with an optional intro paragraph. `gallery_open`
 * fires client-side on mount via `<GalleryOpenTracker>`; the lightbox fires
 * `gallery_image_view` per navigation. Ends on `<RelatedRow>`, which
 * auto-hides at zero.
 */
import type { ReactNode } from "react";
import { PortableText, type PortableTextComponents } from "@portabletext/react";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import { SITE_CONFIG } from "@/lib/constants";
import { MonoLabel, PageContainer } from "@/components/design-system";
import { PageHero } from "@/components/layout";
import { formatArticleDate } from "@/lib/utils/dates";
import {
  GalleryLightbox,
  GalleryOpenTracker,
} from "@/components/gallery/gallery-viewer";
import { RelatedRow } from "@/components/related";
import type { GalleryPageData } from "./loader";

/** Minimal serializers for the gallery intro — paragraphs + links only. */
const descriptionComponents: PortableTextComponents = {
  marks: {
    link: ({
      children,
      value,
    }: {
      children?: ReactNode;
      value?: { href?: string };
    }) => {
      const href =
        typeof value?.href === "string" && value.href.length > 0
          ? value.href
          : "#";
      const external = href.startsWith("http");
      return (
        <a
          href={href}
          className="text-jersey-deep underline underline-offset-2"
          {...(external
            ? { target: "_blank", rel: "noopener noreferrer" }
            : {})}
        >
          {children}
        </a>
      );
    },
  },
};

export const GalleryPageView = ({
  gallery,
  relatedRowItems,
}: GalleryPageData) => {
  const images = gallery.images ?? [];
  const canonicalUrl = `${SITE_CONFIG.siteUrl}/galerij/${gallery.slug}`;

  return (
    <div className="bg-cream">
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", url: SITE_CONFIG.siteUrl },
          { name: "Fotogalerij", url: `${SITE_CONFIG.siteUrl}/galerij` },
          { name: gallery.title, url: canonicalUrl },
        ])}
      />

      <GalleryOpenTracker
        gallerySlug={gallery.slug}
        imageCount={images.length}
      />

      <PageContainer as="main" className="pb-12 lg:pb-16">
        <PageHero
          register="minimal"
          kicker="KCVV Elewijt · Beelden"
          headline={gallery.title}
          upLink={{ href: "/galerij", label: "Fotogalerij" }}
        >
          {gallery.publishedAt && (
            <p className="mt-3">
              <MonoLabel tone="ink">
                <time>{formatArticleDate(gallery.publishedAt)}</time>
              </MonoLabel>
            </p>
          )}
          {gallery.descriptionRich && gallery.descriptionRich.length > 0 && (
            <div className="text-body-md text-ink mt-6 max-w-prose space-y-3">
              <PortableText
                value={gallery.descriptionRich}
                components={descriptionComponents}
              />
            </div>
          )}
        </PageHero>

        <GalleryLightbox gallerySlug={gallery.slug} images={images} />
      </PageContainer>

      {/* This route was the one true dead end on the site (#2443
          resolution) — auto-hides when the gallery has no linked event. */}
      <RelatedRow
        items={relatedRowItems}
        pageType="gallery"
        pageSlug={gallery.slug}
      />
    </div>
  );
};
