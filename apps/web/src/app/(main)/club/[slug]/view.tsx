/**
 * A club CMS page as a plain view of its data (#3994, ADR 0003): the hero, the
 * Portable Text body and an optional closing band.
 */
import { cn } from "@/lib/utils/cn";
import { SITE_CONFIG } from "@/lib/constants";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageHero } from "@/components/layout";
import { ArticleBody } from "@/components/article/article-body";
import {
  CtaBand,
  PageContainer,
  StripedSeam,
} from "@/components/design-system";
import type { ClubPageData } from "./loader";

export const ClubPageView = ({
  slug,
  page,
  body,
  isDocumentIndex,
  closingCta,
  showMembershipBand,
}: ClubPageData) => (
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
