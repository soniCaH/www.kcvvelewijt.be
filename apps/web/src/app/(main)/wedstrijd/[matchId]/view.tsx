/**
 * Match Detail Page as a plain view of its data (#3995, ADR 0003) — Phase 6.B
 * composition (6.B.d1 lock).
 *
 * Page shape (Variant A "shared shell, per-section auto-hide"):
 *
 *   MatchStripSlot                 ← top only, mounted by ./layout.tsx (#3027)
 *   <MatchHero>                    ← state-aware; never auto-hides
 *   <MatchdaySponsor>              ← only when a Matchbal names this Match (#3917)
 *   <StripedSeam>                  ← only when a body section will render
 *   <MatchLineupSection>           ← auto-hides on empty (typically upcoming)
 *   <StripedSeam>                  ← only when both Lineup + Events render
 *   <MatchEventsSection>           ← auto-hides on empty
 *   <StripedSeam>                  ← only before standings when a body section rendered
 *   <MatchStandingsSection>        ← league matches only; auto-hides on a
 *                                     genuinely empty ranking, renders a
 *                                     failure notice on a permanently-failed
 *                                     read instead (#2576)
 *   <StripedSeam>                  ← only before the row when a body section rendered
 *   <RelatedRow>                   ← one mixed, cross-type onward slot (#2443/#2581)
 *
 * Note: the legacy `backUrl` back-link feature (a MatchDetailView-only
 * affordance) has no slot in the new chrome and is intentionally not
 * carried over. Users navigate via browser back or the breadcrumb
 * (rendered as JSON-LD only — visual breadcrumb would be a separate
 * deliberate add).
 *
 * #2443 resolution retires `<MatchArticleLinkCard>` + `<GallerySection>`
 * (both deleted) and `selectMatchArticle`'s recap-vs-preview truth table:
 * the linked article(s), the KCVV team, the opponent (a new
 * `/tegenstander/[clubId]` link), and any linked galleries now all enter
 * `<RelatedRow>`'s domain tier as separate cards in one merged, ordered,
 * capped list instead of one hero card plus a secondary inline link.
 */
import { Fragment } from "react";
import { SITE_CONFIG, KCVV_CLUB_ID } from "@/lib/constants";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  buildBreadcrumbJsonLd,
  buildSportsEventJsonLd,
} from "@/lib/seo/jsonld";
import {
  MatchEventsSection,
  MatchHero,
  MatchLineupSection,
  MatchPracticalAnalytics,
  MatchStandingsSection,
  MatchdaySponsor,
} from "@/components/match";
import {
  EditorialLink,
  PageContainer,
  StripedSeam,
  UpLink,
} from "@/components/design-system";
import { RelatedRow } from "@/components/related";
import { PageViewTracker, TrackInView } from "@/components/analytics";
import type { MatchPageData } from "./loader";

export const MatchPageView = ({
  matchId,
  numericId,
  match,
  heroRow,
  isReduced,
  matchLabel,
  homeLineup,
  awayLineup,
  events,
  standings,
  matchbalSponsor,
  relatedRowItems,
  body,
}: MatchPageData) => {
  const analyticsParams = {
    match_id: numericId,
    status: match.status,
  };

  return (
    <>
      <PageViewTracker eventName="match_detail_view" params={analyticsParams} />
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", url: SITE_CONFIG.siteUrl },
          { name: "Kalender", url: `${SITE_CONFIG.siteUrl}/kalender` },
          {
            name: matchLabel,
            url: `${SITE_CONFIG.siteUrl}/wedstrijd/${matchId}`,
          },
        ])}
      />
      {/* No SportsEvent JSON-LD for a pitch-reservation placeholder or a
          tournament fixture with no result yet (#2606/#2696/#2802 review) —
          a self-match is a pitch booking, not a sporting event between two
          competitors, and an unconfirmed tournament opponent is the same
          class of unconfirmed claim, so publishing either here would assert
          a real fixture to search engines that the page's own <h1> and
          <title> deliberately don't. The breadcrumb above still applies —
          it names this page, not a match. */}
      {!isReduced && (
        <JsonLd
          data={buildSportsEventJsonLd({
            name: `${match.home_team.name} vs ${match.away_team.name}`,
            kickoff: match.date,
            homeTeamName: match.home_team.name,
            awayTeamName: match.away_team.name,
            status: match.status,
            url: `${SITE_CONFIG.siteUrl}/wedstrijd/${matchId}`,
            venue: match.venue,
            homeTeamLogo: match.home_team.logo,
            awayTeamLogo: match.away_team.logo,
            competition: match.competition,
          })}
        />
      )}

      <PageContainer className="pb-12 lg:pb-16">
        <UpLink href="/kalender" label="Kalender" className="mb-6" />
        <MatchHero match={heroRow} />
        {/* A venue means a real home Match (#3634): the BFF decides, not the web app. */}
        {match.venue && (
          <MatchPracticalAnalytics
            matchId={numericId}
            status={match.status}
            className="mt-6"
          >
            <EditorialLink href="/club/contact" data-match-practical>
              Parking · inkom · kantine
            </EditorialLink>
          </MatchPracticalAnalytics>
        )}
        {matchbalSponsor && (
          <MatchdaySponsor sponsor={matchbalSponsor} className="mt-8" />
        )}
      </PageContainer>

      {body.seamUnderHero && <StripedSeam colorPair="ink-cream" height="md" />}

      {body.sections.map(({ key, spacing }, index) => (
        <Fragment key={key}>
          {index > 0 && <StripedSeam colorPair="ink-cream" height="md" />}
          {key === "lineup" && (
            <TrackInView
              eventName="match_lineup_section_in_view"
              params={analyticsParams}
            >
              <MatchLineupSection
                className={spacing}
                homeTeamName={match.home_team.name}
                awayTeamName={match.away_team.name}
                homeLineup={homeLineup}
                awayLineup={awayLineup}
              />
            </TrackInView>
          )}
          {key === "events" && (
            <TrackInView
              eventName="match_events_section_in_view"
              params={analyticsParams}
            >
              <MatchEventsSection
                className={spacing}
                homeTeamName={match.home_team.name}
                awayTeamName={match.away_team.name}
                homeTeamLogo={match.home_team.logo}
                awayTeamLogo={match.away_team.logo}
                events={events}
              />
            </TrackInView>
          )}
          {/* Match-day standings (#2162) — league matches only.
              `<TrackInView>` wraps only the table-rendered branch:
              `match_standings_in_view` means "a standings table was shown",
              so it must not fire on the auto-hide (cup/friendly/off-season)
              branch NOR on the failure-notice branch, which mounts the
              section but never a table (#2576 review finding 3). */}
          {key === "standings" &&
            (standings === null ? (
              <MatchStandingsSection
                unavailable
                className={spacing}
                homeClubId={match.home_team.id}
                awayClubId={match.away_team.id}
                highlightClubId={KCVV_CLUB_ID}
              />
            ) : (
              <TrackInView
                eventName="match_standings_in_view"
                params={analyticsParams}
              >
                <MatchStandingsSection
                  className={spacing}
                  entries={standings}
                  homeClubId={match.home_team.id}
                  awayClubId={match.away_team.id}
                  highlightClubId={KCVV_CLUB_ID}
                />
              </TrackInView>
            ))}
        </Fragment>
      ))}

      {/* Seam before the row when a body section preceded it, so it isn't
          flush against the lineup/events/standings block. */}
      {body.seamBeforeRelated && (
        <StripedSeam colorPair="ink-cream" height="md" />
      )}

      {/* One mixed, cross-type onward-navigation slot (#2443/#2581) —
          replaces <MatchArticleLinkCard> + <GallerySection>. Domain tier:
          the linked article(s), the KCVV team, the opponent, and any linked
          galleries. Auto-hides on empty. */}
      <RelatedRow items={relatedRowItems} pageType="match" pageSlug={matchId} />
    </>
  );
};
