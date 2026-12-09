/**
 * Article Detail Page as a plain view of its data (#3991, ADR 0003).
 *
 * The page is composed as:
 *
 *   <EditorialHero variant={articleType} placement="detail" />
 *   <StripedSeam />                           ← full-bleed hero→body seam (#2531)
 *   <ArticleMetadata />                       ← share + reading-time
 *   <ArticleBody body />                      ← the in-flow body, then the tail Q&A
 *   <EventDetailBlock isPast />               ← event variant only, when skip-condition passes
 *   <ArticleCredits />                        ← interview always; others when author/photographer
 *   <ArticleCtaBand />                        ← optional, editor-filled (article.callToAction); null when empty/incomplete (#2525)
 *   <RelatedRow items />                      ← slider of merged, mixed-type related content (#2443/#2581)
 *
 * The single `switch (article.articleType)` lives in `renderArticleHero`
 * so the data shape of `<EditorialHero>`'s per-variant prop unions stays
 * inside one function. Variant-specific post-body blocks
 * (EventDetailBlock for events; MatchGoalsBlock for the match variants)
 * live as straight conditional renders in the page body. The former
 * standalone "Bekijk de wedstrijd" CTA band (#2443 resolution) is retired —
 * on a match article it now folds into `<RelatedRow>` as one domain-tier
 * card instead of a separate section. `<ArticleCtaBand>` is a different band
 * entirely — an editor-authored ask (sign up, mail, buy a ticket), not a
 * derived destination — and always sits after `<ArticleCredits>` (or after
 * the body's `<EndMark>` when no credits render), before `<RelatedRow>`.
 */

import { SITE_CONFIG } from "@/lib/constants";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  buildNewsArticleJsonLd,
  buildBreadcrumbJsonLd,
  buildEventJsonLd,
} from "@/lib/seo/jsonld";
import { PageContainer, StripedSeam, UpLink } from "@/components/design-system";
import { RelatedRow } from "@/components/related";
import {
  ArticleBody,
  ArticleBodyMotion,
  ArticleCredits,
  ArticleCtaBand,
  ArticleMetadata,
  ArticleViewTracker,
  EditorialHero,
  EventDetailBlock,
  MatchGoalsBlock,
  QaTailSection,
  deriveIsPast,
} from "@/components/article/detail";
import { toPortableTextBlocks } from "@/lib/sanity/portable-text-bridge";
import type { ArticlePageData } from "./loader";

type RenderArticleHeroArgs = Pick<
  ArticlePageData,
  | "article"
  | "primaryCategory"
  | "firstTransferFact"
  | "firstEventFact"
  | "heroMatch"
>;

const renderArticleHero = ({
  article,
  primaryCategory,
  firstTransferFact,
  firstEventFact,
  heroMatch,
}: RenderArticleHeroArgs) => {
  // EditorialHero accepts string OR PortableTextBlock[] — prefer the
  // rich shape so editor-marked `accent` spans render italic +
  // jersey-deep on the H1. The Sanity typegen's PT shape is
  // structurally narrower than @portabletext/react's `PortableTextBlock`
  // (optional `children` + `markDefs: null`); `toPortableTextBlocks`
  // bridges the two at the consumption boundary so the library type
  // is satisfied without a wholesale typegen rewrite (#1830).
  const titleRich = toPortableTextBlocks(article.titleRich);
  const titleProp = titleRich.length > 0 ? titleRich : article.title;
  const lead = article.lead?.trim() || undefined;
  const author = article.author?.trim() || undefined;
  // Every variant uses the full 16:9 landscape cover (the aspect the
  // `coverImage` schema mandates). The old interview/transfer 4:5 portrait
  // crop center-zoomed wide group shots down to ~2 subjects. Empty URLs
  // become `undefined` so the hero skips the figure rather than rendering a
  // broken image.
  const landscape = article.coverImageUrl?.trim() || undefined;
  const landscapeCover = landscape ? { url: landscape } : undefined;
  // Every variant below sets `priority`: on a detail page the hero cover is
  // the page's first paint (the LCP element), so it must not lazy-load (#2524).

  switch (article.articleType) {
    case "interview":
      return (
        <EditorialHero
          variant="interview"
          placement="detail"
          slug={article.slug}
          title={titleProp}
          lead={lead}
          author={author}
          subjects={article.subjects ?? null}
          coverImage={landscapeCover}
          priority
        />
      );
    case "transfer":
      return (
        <EditorialHero
          variant="transfer"
          placement="detail"
          slug={article.slug}
          title={titleProp}
          lead={lead}
          author={author}
          feature={firstTransferFact ?? null}
          coverImage={landscapeCover}
          priority
        />
      );
    case "event":
      return (
        <EditorialHero
          variant="event"
          placement="detail"
          slug={article.slug}
          title={titleProp}
          lead={lead}
          author={author}
          feature={firstEventFact ?? null}
          coverImage={landscapeCover}
          priority
        />
      );
    case "matchPreview":
    case "matchRecap":
      // Score-forward H3 hero — the cover gains a crest·score·crest bar from
      // `heroMatch` (server-fetched via `article.linkedMatch`). Null heroMatch
      // (404 / unreachable) degrades to the kicker-only shell.
      return (
        <EditorialHero
          variant={article.articleType}
          placement="detail"
          slug={article.slug}
          title={titleProp}
          lead={lead}
          author={author}
          coverImage={landscapeCover}
          priority
          match={heroMatch}
        />
      );
    default:
      // Missing or unknown articleType falls through to announcement —
      // matches the PRD §3 legacy-article fallback rule.
      return (
        <EditorialHero
          variant="announcement"
          placement="detail"
          slug={article.slug}
          title={titleProp}
          lead={lead}
          author={author}
          category={primaryCategory}
          coverImage={landscapeCover}
          priority
        />
      );
  }
};

export type ArticlePageViewProps = ArticlePageData;

export const ArticlePageView = ({
  article,
  primaryCategory,
  shareConfig,
  readingTime,
  publishedDate,
  firstTransferFact,
  firstEventFact,
  heroMatch,
  matchGoals,
  bodyLayout,
  showsCredits,
  creditsCarryTopGap,
  relatedRowItems,
  about,
  eventJsonLd,
  matchSportsEvent,
  hasSubject,
  subjectKind,
  subjectCount,
}: ArticlePageViewProps) => (
  // Page-level `bg-cream` so inter-section margins between
  // <ArticleBody>, <RelatedRow>, and the footer composition resolve
  // to cream rather than the viewport's default white. Each section
  // layers its own bg-cream on top — no visible diff inside sections,
  // and the gaps no longer show as white bands.
  <div className="bg-cream">
    <JsonLd
      data={buildBreadcrumbJsonLd([
        { name: "Home", url: SITE_CONFIG.siteUrl },
        { name: "Nieuws", url: `${SITE_CONFIG.siteUrl}/nieuws` },
        { name: article.title, url: shareConfig.url },
      ])}
    />
    {article.publishedAt && (
      <JsonLd
        data={buildNewsArticleJsonLd({
          headline: article.title,
          datePublished: article.publishedAt,
          dateModified: article.updatedAt ?? undefined,
          author: "KCVV Elewijt",
          image: article.coverImageUrl ?? undefined,
          url: shareConfig.url,
          about,
          sportsEvent: matchSportsEvent,
        })}
      />
    )}
    {eventJsonLd && <JsonLd data={buildEventJsonLd(eventJsonLd)} />}
    <ArticleViewTracker
      articleId={article.id}
      articleType={article.articleType}
      hasSubject={hasSubject}
      subjectKind={subjectKind}
      subjectCount={subjectCount}
    />
    {/* Same width + gutters as `<EditorialHeroShell width="wide">` below it,
        so the chip lands at the container's left edge above the opening
        (#2428/#2442). The top air is `<UpLink>`'s own now (#2877) — this
        container supplies none, top or bottom: the hero's own `pt-12`
        immediately below already supplies the gap beneath it, the same
        way `<TeamHero>`'s own `py-8 sm:py-12` does for
        `/ploegen/[slug]` (#2876). */}
    <PageContainer width="default">
      <UpLink href="/nieuws" label="Nieuws" />
    </PageContainer>
    {renderArticleHero({
      article,
      primaryCategory,
      firstTransferFact,
      firstEventFact,
      heroMatch,
    })}

    {/* The hero ends here: one seam between two blocks says "the page
        continues, new subject", and explains the 1040 → 680 width step
        (#2531 item 8, decided on #3370). Full-bleed, never wrapped in a
        container. `loading.tsx` draws the same seam in the same spot, so
        nothing shifts when the page replaces the skeleton. */}
    <StripedSeam colorPair="ink-cream" height="md" />

    {/* Contained event-fact panel (ART-3 Variant B, #2237) — replaces the
        old full-bleed hero strip. Sits between the hero and the article
        body; the component self-skips when the eventFact has no content. */}
    {article.articleType === "event" && firstEventFact ? (
      <EventDetailBlock
        value={firstEventFact}
        isPast={deriveIsPast(firstEventFact)}
      />
    ) : null}

    <ArticleMetadata
      date={publishedDate}
      readingTime={readingTime}
      shareConfig={shareConfig}
      articleId={article.id}
      articleType={article.articleType}
    />

    {bodyLayout.rendersArticleBody || bodyLayout.hasTail ? (
      // Phase 5.C cream-shell composition: <ArticleBody> ships its own
      // `bg-cream w-full` outer wrapper that's meant to bleed edge-to-edge.
      // Wrapping it in a centered `max-w-… mx-auto px-…` (the legacy
      // <SanityArticleBody> width gate) would box the cream into a narrow
      // centered band. The prose container inside ArticleBody handles
      // centering; the page just gets out of the way of the cream bleed.
      // No bottom margin on this wrapper (#2531): the end of the article
      // has one gap, owned by one element — <EndMark>'s `mb-8`, or the
      // tail-Q&A section's own `pb-8` — never a stack of margins.
      <div className="w-full">
        <ArticleBodyMotion>
          {bodyLayout.rendersArticleBody ? (
            <ArticleBody
              className="article-body"
              endMarkOwnsTrailingGap
              content={bodyLayout.bodyInFlow}
              subjects={article.subjects ?? null}
              articleSlug={article.slug}
              articleType={article.articleType}
            />
          ) : null}
          {/* Phase 5.C: `groupAtTail` qaBlocks are hoisted out of the
              in-flow body and render after <EndMark> under an
              EditorialHeading-headed Q&A section per
              `tail-qa-header-locked.md`. Independent of whether the shell
              above renders. */}
          {bodyLayout.hasTail ? (
            <QaTailSection
              blocks={bodyLayout.tailBlocks}
              subjects={article.subjects ?? null}
            />
          ) : null}
        </ArticleBodyMotion>
      </div>
    ) : null}

    {/* Recap-only goalscorer roll-call (auto-hides on no goals). */}
    {matchGoals ? <MatchGoalsBlock {...matchGoals} /> : null}

    {/* The standalone "Bekijk de wedstrijd" CTA band (5.d-mat-refine Foot A)
        is retired (#2443 resolution) — on a match article the same
        destination now folds into <RelatedRow>'s domain tier below as one
        card among the rest, rather than a separate section. */}

    {showsCredits ? (
      <ArticleCredits
        author={article.author}
        photographer={article.photographer}
        subjects={article.subjects}
        // The credits add no top margin of their own: the gap above is
        // <EndMark>'s `mb-8` (or the tail Q&A's `pb-8`). Where neither sits
        // directly above — no body, or the goals roll-call in between —
        // the credits carry the one 32px gap themselves (#2531).
        className={creditsCarryTopGap ? "mt-8" : undefined}
      />
    ) : null}

    {/* Optional editor-filled closer (#2525) — full-bleed, between the
        credits and the related row. Renders nothing (band or analytics
        listener) when the field is empty or incomplete. */}
    <ArticleCtaBand
      articleId={article.id}
      articleType={article.articleType}
      callToAction={article.callToAction}
    />

    <RelatedRow
      items={relatedRowItems}
      pageType="article"
      pageSlug={article.slug}
      sourceArticleType={article.articleType}
    />
  </div>
);
