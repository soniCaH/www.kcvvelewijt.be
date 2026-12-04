import { cache } from "react";
import type { Metadata } from "next";
import { SITE_CONFIG } from "@/lib/constants";
import { cn } from "@/lib/utils/cn";
import { notFound } from "next/navigation";
import { Effect } from "effect";
import type { PortableTextBlock } from "@portabletext/react";
import { runPromise } from "@/lib/effect/runtime";
import { PageRepository } from "@/lib/repositories/page.repository";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import { buildPageMetadata } from "@/lib/seo/page-metadata";
import { PageHero } from "@/components/layout/PageHero";
import { ArticleBody } from "@/components/article/ArticleBody";
import {
  CtaBand,
  PageContainer,
  StripedSeam,
} from "@/components/design-system";

/**
 * Slug of the CMS "Praktische Informatie" page — gets a closing CTA to the
 * membership form. ponytail: a single stable, load-bearing slug (also driving
 * the nav link + /club/register redirect); promote to a CMS field if a second
 * page ever needs a form CTA.
 */
const MEMBERSHIP_INFO_SLUG = "praktische-informatie";

interface Props {
  params: Promise<{ slug: string }>;
}

// Subject read: this route renders exactly the CMS page it fetches, so a
// failed read takes the page down with it — `null` (genuinely no such page)
// is the only case that resolves to `notFound()` (#2864). Wrapped in React
// `cache()` so the same-segment `layout.tsx` (existence check, #2968),
// `generateMetadata`, and the page component share one read per request
// instead of three (#2441).
export const fetchPage = cache(async function fetchPage(slug: string) {
  return runPromise(
    Effect.gen(function* () {
      const repo = yield* PageRepository;
      return yield* repo.findBySlug(slug);
    }).pipe(Effect.orDie),
  );
});

// Deliberately empty — CMS pages are not enumerated at build time, so a new
// page goes live without a redeploy. Required all the same: without this export
// the segment never enters the ISR cache and `revalidate` is inert (#2391).
export const generateStaticParams = async () => {
  return [];
};

export const generateMetadata = async ({
  params,
}: Props): Promise<Metadata> => {
  const { slug } = await params;
  const page = await fetchPage(slug);
  if (!page)
    return {
      title: "Pagina niet gevonden",
      // #2963/#2968: belt-and-braces. The same-segment `layout.tsx` now
      // gets a real 404 here, but this noindex stays in case a future
      // `loading.tsx`/ancestor boundary ever reintroduces the soft 200.
      robots: { index: false, follow: false },
    };

  const description =
    page.metaDescription?.trim() || `${page.title} — KCVV Elewijt`;
  const ogImageUrl = page.ogImageUrl || page.heroImageUrl;
  const ogImage = ogImageUrl ? { url: ogImageUrl, alt: page.title } : undefined;

  return buildPageMetadata({
    title: page.title,
    description,
    path: `/club/${slug}`,
    ogTitle: `${page.title} - KCVV Elewijt`,
    ogImage,
  });
};

export const revalidate = 3600;

const DynamicClubPage = async ({ params }: Props) => {
  const { slug } = await params;
  const page = await fetchPage(slug);

  if (!page) return notFound();

  const body = (page.body ?? []) as PortableTextBlock[];
  // A page of document cards or file rows is an index, not an article: no drop
  // cap (it would swell the first letter of a one-line link) and no "EINDE
  // ARTIKEL" closer (#3911).
  const isDocumentIndex = body.some(
    (block) =>
      block._type === "documentGroup" || block._type === "fileAttachment",
  );
  const cta = page.closingCta;
  // Only a complete band renders. Its emphasis is trimmed because the Studio
  // validation trims both sides before checking it is part of the heading.
  const closingCta =
    cta?.heading && cta.lead && cta.buttonLabel && cta.href
      ? {
          heading: cta.heading,
          emphasis: cta.emphasis?.trim() || undefined,
          lead: cta.lead,
          buttonLabel: cta.buttonLabel,
          href: cta.href,
        }
      : null;
  // One closing band per page: a page's own `closingCta` wins over the
  // hard-coded membership band.
  const showMembershipBand = !closingCta && slug === MEMBERSHIP_INFO_SLUG;

  return (
    <div className="bg-cream min-h-screen">
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", url: SITE_CONFIG.siteUrl },
          { name: "De club", url: `${SITE_CONFIG.siteUrl}/club` },
          { name: page.title, url: `${SITE_CONFIG.siteUrl}/club/${slug}` },
        ])}
      />
      {/* Hero — headline = page.title, optional heroImage (typographic state
          when absent). No kicker: the up-link `<PageHero>` renders above
          itself already names the parent ("‹ De club"), so a "Club" kicker
          would say it twice (#2442 rule 6). `pb-12` reserves the rhythm
          before the full-bleed seam (StripedSeam carries no margin of its
          own). */}
      <PageContainer className="pb-12">
        <PageHero
          headline={page.title}
          image={page.heroImageUrl ?? undefined}
          upLink={{ href: "/club", label: "De club" }}
        />
      </PageContainer>

      <StripedSeam colorPair="ink-cream" height="md" />

      {/* Body — the Phase-5 editorial column (same vocabulary as
          /nieuws/[slug]). <ArticleBody> ships its own `bg-cream w-full`
          edge-to-edge shell + prose container + top/bottom padding, so it
          renders bare here (no max-w wrapper would box the cream into a band). */}
      {body.length > 0 ? (
        <ArticleBody
          className={cn(
            "article-body",
            // A body that sits above a `<CtaBand>` seam gives its bottom side
            // back a step (#3306): the membership page's hard-coded band and a
            // page's own `closingCta` (#3911). Its top is under the hero seam,
            // an opening, and keeps `<ArticleBody>`'s own air.
            (showMembershipBand || closingCta) && "pb-10 sm:pb-14",
          )}
          content={body}
          dropCap={!isDocumentIndex}
          endMark={!isDocumentIndex}
        />
      ) : null}

      {closingCta ? (
        <CtaBand
          ariaLabel={closingCta.heading}
          heading={closingCta.heading}
          emphasis={
            closingCta.emphasis
              ? { text: closingCta.emphasis, tone: "warm" }
              : undefined
          }
          lead={closingCta.lead}
          buttonLabel={
            <>
              {closingCta.buttonLabel} <span aria-hidden="true">+</span>
            </>
          }
          href={closingCta.href}
        />
      ) : null}

      {showMembershipBand ? (
        <CtaBand
          ariaLabel="Interesse doorgeven"
          heading="Klaar om lid te worden?"
          emphasis={{ text: "lid te worden", tone: "warm" }}
          lead="Laat je interesse weten via ons formulier — we nemen daarna contact met je op."
          buttonLabel={
            <>
              Naar het formulier <span aria-hidden="true">+</span>
            </>
          }
          href="/club/word-lid"
        />
      ) : null}
    </div>
  );
};

export default DynamicClubPage;
