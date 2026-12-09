/**
 * Homepage as a plain view of its data (#3994, ADR 0003): the main landing page
 * for the KCVV Elewijt website.
 *
 * Spine order (#2387): hero → Eerste ploegen → Uitgelicht → …, so a supporter
 * reaches the first-team result inside the second screen on a phone instead
 * of the fourth.
 *
 * Phase 4.5.C.1 (#1754) — R4.B spine reorder + R1.B static-hero
 * retirement of `<HomepageHeroCarousel>`. The hero is now a single
 * static `<EditorialHero placement="homepage">` rendering the top
 * featured article; positions 2..4 of the featured-ordered query fill
 * the new `<FeaturedUitgelichtRow>`; `<ClubshopBanner>` slides to the
 * bottom of the spine (after `<SponsorsSection>`), with `<BannerSlot c>`
 * promoted to sit between Youth and Sponsors.
 *
 * Per-section components own their own backgrounds and editorial
 * chrome, so every `<SectionStack>` entry uses `bg: "transparent"` and
 * the page cream shows through. The news grid and the three banner
 * strips used to sit on `gray-100`, the one cool grey left over from
 * before the redesign; #2342 retired it in favour of no distinct
 * surface at all, so the whole spine now reads as one sheet of paper
 * with the jersey-deep youth band as its only interruption.
 */
import { TrackInView } from "@/components/analytics";
import {
  BannerSlot,
  HomepageAnalytics,
  FeaturedEventBand,
  FeaturedUitgelichtRow,
  NewsGrid,
  SponsorsSection,
  UpcomingMatches,
  FirstTeamsBlock,
  MatchbalBand,
  ClubshopBanner,
  IdentityBand,
  YouthBackdrop,
  YouthSection,
} from "@/components/home";
import { EditorialHero } from "@/components/article/editorial-hero";
import {
  PageContainer,
  SectionStack,
  StripedSeam,
} from "@/components/design-system";
import type { SectionConfig } from "@/components/design-system";
import { SITE_CONFIG } from "@/lib/constants";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildSportsClubJsonLd, buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import type { BannerSlotVM } from "@/lib/repositories/homepage.repository";
import type { HomePageData } from "./loader";

/**
 * One homepage banner slot, instrumented (#2400). The three slots differ only
 * in their content and scroll depth, so they share a builder rather than three
 * near-identical literals — `position` is what tells them apart in GA4.
 */
const toBannerSection = (
  slot: "a" | "b" | "c",
  banner: BannerSlotVM | null,
): SectionConfig | null => {
  if (!banner) return null;
  return {
    key: `banner-${slot}`,
    bg: "transparent",
    content: (
      // `destination` matches what `banner_click` sends, so impressions and
      // clicks join on it. The slot alone can't identify the creative — the
      // three slots are fixed but their campaigns rotate.
      <TrackInView
        eventName="banner_impression"
        params={{ position: slot, destination: banner.href ?? "" }}
      >
        <BannerSlot
          image={banner.imageUrl}
          width={banner.imageWidth}
          height={banner.imageHeight}
          alt={banner.alt}
          href={banner.href}
          slot={slot}
        />
      </TrackInView>
    ),
    paddingTop: "pt-0",
    paddingBottom: "pb-0",
  };
};

export const HomePageView = ({
  isEmpty,
  heroProps,
  uitgelichtArticles,
  newsGridArticles,
  upcomingMatches,
  upcomingMatchesReadFailed,
  firstTeams,
  firstTeamsReadFailed,
  now,
  placeholder,
  matchbalBand,
  featuredEvent,
  featuredEventReadFailed,
  banners,
  youthStats,
  sponsors,
}: HomePageData) => {
  if (isEmpty) {
    return (
      <PageContainer width="index" className="py-16 text-center">
        <h1 className="text-jersey-deep text-display-md mb-4 font-bold">
          Welkom bij KCVV Elewijt
        </h1>
        <p className="text-ink-muted text-body-lg">
          Inhoud kan momenteel niet worden geladen. Probeer het later opnieuw.
        </p>
      </PageContainer>
    );
  }

  // For self-contained sections (their own <section className="bg-..."> + py-*)
  // we set pt-0/pb-0 on the SectionStack wrapper so its default pt-20/pb-20
  // doesn't paint a transparent strip (= body bg = white) above and below
  // the component's own coloured surface.
  const heroSection: SectionConfig | null = heroProps
    ? {
        key: "hero",
        bg: "transparent",
        // HP-3: no outer container — <EditorialHero>'s shell now owns the
        // index-width container (px-4 md:px-8) so the hero aligns flush with the
        // Uitgelicht grid below. The wrapper keeps only the vertical rhythm.
        content: (
          <div className="pt-10 pb-4 md:pt-14 md:pb-6">
            <EditorialHero {...heroProps} />
          </div>
        ),
        paddingTop: "pt-0",
        paddingBottom: "pb-0",
      }
    : null;

  // Uitgelicht sits on `bg-cream-soft` so the warm paper backdrop carries
  // the retro-terrace-fanzine register into the featured-row band; the
  // cards' own cream bg reads as raised on the slightly darker soft-cream
  // surface. The wrapper handles its own top/bottom padding so the
  // SectionStack `pt-0 pb-0` keeps the band flush with the hero above.
  const uitgelichtSection: SectionConfig | null =
    uitgelichtArticles.length > 0
      ? {
          key: "uitgelicht",
          bg: "transparent",
          content: (
            <div className="bg-cream-soft py-12 md:py-16">
              <FeaturedUitgelichtRow articles={uitgelichtArticles} />
            </div>
          ),
          paddingTop: "pt-0",
          paddingBottom: "pb-0",
        }
      : null;

  // "Eerste ploegen" — A/B last result + next fixture, carrying the
  // result→next-fixture transition. Self-contained dark band (own StripedSeam
  // top/bottom + padding), so the SectionStack wrapper stays flush (#2211).
  // The heading is the neutral constant "Eerste ploegen." on every day, with
  // or without fixtures — `<FirstTeamsBlock>` owns that literal (#3236; used
  // to be a computed "Dit weekend." / "Volgende wedstrijd." per #2392, which
  // went half-true whenever one team's rows fell outside that weekend).
  // #2399: unconditional. The band holds its shape open and names the reason
  // when there is nothing to show — dropping it shortened the spine to 7
  // bands and read as "the club never posted the result". A band that
  // acknowledges a remote match feed holds its shape and names the reason on
  // a failed read; `<UpcomingMatches>` below follows the same rule
  // (#2505/#2844) — this band is no longer the only one that does.
  const firstTeamsSection: SectionConfig = {
    key: "first-teams",
    bg: "transparent",
    content: (
      <>
        <FirstTeamsBlock
          teams={firstTeams}
          unavailable={firstTeamsReadFailed}
          placeholder={placeholder}
          now={now}
        />
        {/* #3918: right under "Eerste ploegen", before the identity band. */}
        {matchbalBand && (
          <MatchbalBand
            sponsor={matchbalBand.sponsor}
            fixture={matchbalBand.fixture}
          />
        )}
      </>
    ),
    paddingTop: "pt-0",
    paddingBottom: "pb-0",
  };

  // "Er is maar 1 plezante compagnie." over the youth huddle (#3417).
  // Self-contained dark band with no seam of its own — `firstTeamsSection`
  // already closes with one — so the SectionStack wrapper stays flush.
  const identityBandSection: SectionConfig = {
    key: "identity-band",
    bg: "transparent",
    // Uitgelicht's cream-soft field is the band's lower edge. Without it the
    // dark band would run straight into the next band's `bg-jersey-deep`
    // (the featured event) with no edge, so close it with a seam — the
    // mirror of the flipped one `<FirstTeamsBlock>` ends on.
    content: (
      <>
        <IdentityBand />
        {uitgelichtSection ? null : (
          <StripedSeam colorPair="cream-jersey-deep" height="md" />
        )}
      </>
    ),
    paddingTop: "pt-0",
    paddingBottom: "pb-0",
  };

  // Unconditional (#2505/#2844/#2944), same as `upcomingMatchesSection`
  // below: `<FeaturedEventBand>` itself decides null-vs-notice from `event`
  // + `unavailable`, so the section config here never nulls out — one rule,
  // one guard. `NEXT_FEATURED_EVENT_QUERY` (`event.repository.ts`) falls
  // back to the next upcoming event whenever none is `featuredOnHome`, so
  // this band is normally populated the same way `<UpcomingMatches>` is, not
  // gated on an editorial opt-in — see `<EmptyState>`'s docblock for the
  // rule this band now follows. `featuredEventReadFailed` (derived in the
  // loader from `degradeSectionFlagged`'s `READ_FAILED` sentinel, not from
  // `featuredEvent` being null) is what tells a failed read apart from a
  // genuinely event-less calendar.
  const featuredEventSection: SectionConfig = {
    key: "featured-event",
    bg: "transparent",
    content: (
      <FeaturedEventBand
        event={featuredEvent}
        unavailable={featuredEventReadFailed}
      />
    ),
    paddingTop: "pt-0",
    paddingBottom: "pb-0",
  };

  const bannerSlotASection = toBannerSection("a", banners.bannerSlotA);

  const latestNewsSection: SectionConfig | null =
    newsGridArticles.length > 0
      ? {
          key: "latest-news",
          bg: "transparent",
          content: (
            <NewsGrid
              articles={newsGridArticles}
              title="Laatste nieuws"
              emphasis={{ text: "nieuws" }}
              showViewAll
              viewAllHref="/nieuws"
            />
          ),
        }
      : null;

  // Unconditional (#2505/#2844) — `<UpcomingMatches>` itself decides
  // null-vs-notice internally from `matches.length` + `unavailable`, so the
  // section config here never nulls out. `featuredEventSection` above is the
  // same shape (#2944): one rule, one guard, in the band, not the page.
  const upcomingMatchesSection: SectionConfig = {
    key: "upcoming-matches",
    bg: "transparent",
    content: (
      <UpcomingMatches
        matches={upcomingMatches}
        unavailable={upcomingMatchesReadFailed}
      />
    ),
    paddingTop: "pt-0",
    paddingBottom: "pb-0",
  };

  const bannerSlotBSection = toBannerSection("b", banners.bannerSlotB);

  const youthSection: SectionConfig = {
    key: "youth",
    bg: "jersey-deep",
    content: <YouthSection stats={youthStats} />,
    backdrop: <YouthBackdrop />,
    // R5.B `<StripedSeam>` lock — the seam is the first child of
    // `<YouthSection>` and is meant to sit AT the section's top edge,
    // butting against the previous section directly. With the default
    // `pt-20` wrapper, 80px of jersey-deep paints above the seam and
    // it reads as "sandwiched" (visible green band → seam → content).
    // `pt-0` lets the seam land flush; the section's pb-20 stays so
    // the dual-CTA row keeps its bottom breathing room.
    paddingTop: "pt-0",
  };

  const bannerSlotCSection = toBannerSection("c", banners.bannerSlotC);

  const sponsorsSection: SectionConfig = {
    key: "sponsors",
    bg: "transparent",
    content: (
      <>
        {/* Homepage air is #2402's call, still open — keep the pre-#2571
            value here rather than following <SponsorsBlock>'s own literal
            down to py-12 sm:py-16. `sm:py-16` is repeated even though it
            already equals the new py-16 base (harmless either way) so a
            future change to <SponsorsBlock>'s base value can't silently
            widen the gap this override pins. */}
        <SponsorsSection
          source="homepage"
          sponsors={sponsors}
          className="py-16 sm:py-16 md:py-20"
        />
      </>
    ),
    paddingTop: "pt-0",
    paddingBottom: "pb-0",
  };

  const clubshopSection: SectionConfig = {
    key: "clubshop",
    bg: "transparent",
    content: <ClubshopBanner />,
    paddingTop: "pt-0",
    paddingBottom: "pb-0",
  };

  return (
    <>
      {/* The static `<EditorialHero>` renders the page-level <h1> for the
          featured article when present. Only emit the sr-only "KCVV
          Elewijt" fallback when no hero is rendered (zero featured
          articles), so the document always has exactly one <h1>. */}
      {heroSection ? null : <h1 className="sr-only">KCVV Elewijt</h1>}
      <JsonLd data={buildSportsClubJsonLd()} />
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", url: SITE_CONFIG.siteUrl },
        ])}
      />
      <HomepageAnalytics>
        <SectionStack
          sections={[
            heroSection,
            // #2387: "Eerste ploegen." sits directly under the hero, ahead of
            // the editorial rows. The result used to land ~2,200px down on a phone,
            // behind the hero and three Uitgelicht cards, which contradicted
            // product principle 1 ("the result is the headline").
            firstTeamsSection,
            // #3417: who the club is, once. Directly after "Eerste ploegen."
            // (whose closing seam is the band's top edge), before
            // "Uitgelicht." — never above the hero (#2387).
            identityBandSection,
            uitgelichtSection,
            featuredEventSection,
            bannerSlotASection,
            latestNewsSection,
            upcomingMatchesSection,
            bannerSlotBSection,
            youthSection,
            bannerSlotCSection,
            sponsorsSection,
            clubshopSection,
          ]}
        />
      </HomepageAnalytics>
    </>
  );
};
