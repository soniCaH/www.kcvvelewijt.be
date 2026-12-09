/**
 * Player Detail Page as a plain view of its data (#3993, ADR 0003) — Phase 6.A
 * composition.
 *
 * Composition (per `docs/design/mockups/phase-6-player-profile/quotesblock-locked.md`,
 * with two owner-directed deviations vs the locked spec):
 *
 *   SiteHeader (from layout)
 *   MatchStripSlot              ← top only, from ./layout.tsx; bottom strip dropped vs 6.d8 lock
 *   PlayerHero
 *   StripedSeam
 *   BioBlock                    ← auto-hides on empty bio
 *   QuotesBlock                 ← auto-hides on < 2 pullquote-marked spans
 *   RelatedRow                  ← full-bleed "Blijf nog even hangen." slider; auto-hides on empty (#2581)
 *
 * Deviations vs the issue AC, owner-approved at branch start:
 *  - `<PlayerShare>` removed entirely (component file deleted — never
 *    designed, never reused).
 *  - `<MatchStripSlot/>` mounted once at the top. The 6.d8
 *    composition shows it top + bottom; the Phase 3.C lock declares the
 *    strip a landing-only chrome. Both contradict; owner picked top-only
 *    as the compromise. The Phase 3.C `(main)` layout still does NOT
 *    mount the slot — this route opts in because the player profile
 *    benefits from immediate next-fixture context, from its own segment
 *    layout so the strip outlives `loading.tsx` (#3027).
 *
 * PRD §7 open questions resolved tentatively (flag at PR review):
 *  - Q3 (JSON-LD for minors) — `<Person>` JSON-LD emits for adults only.
 *  - Q5 (PlayerShare/RelatedArticles deferral) — moot for PlayerShare
 *    (deleted); RelatedArticles ships unchanged.
 */

import { SITE_CONFIG } from "@/lib/constants";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbJsonLd, buildPersonJsonLd } from "@/lib/seo/jsonld";
import { BioBlock, PlayerHero, QuotesBlock } from "@/components/player";
import { RelatedRow } from "@/components/related";
import { PageContainer, StripedSeam, UpLink } from "@/components/design-system";
import { PageViewTracker, TrackInView } from "@/components/analytics";
import type { PlayerPageData } from "./loader";

export const PlayerPageView = ({
  slug,
  player,
  fullName,
  personJsonLdEnabled,
  bio,
  hasBioPullquote,
  hasQuotesBlock,
  relatedRowItems,
}: PlayerPageData) => {
  const analyticsParams = { player_slug: slug };

  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", url: SITE_CONFIG.siteUrl },
          { name: "Ploegen", url: `${SITE_CONFIG.siteUrl}/ploegen` },
          { name: fullName, url: `${SITE_CONFIG.siteUrl}/spelers/${slug}` },
        ])}
      />
      {personJsonLdEnabled ? (
        <JsonLd
          data={buildPersonJsonLd({
            name: fullName,
            url: `${SITE_CONFIG.siteUrl}/spelers/${slug}`,
            image: player.imageUrl ?? undefined,
            jobTitle: player.position ?? undefined,
          })}
        />
      ) : null}
      <PageViewTracker
        eventName="player_profile_view"
        params={analyticsParams}
      />
      <PageContainer as="section" className="pb-12 lg:pb-16">
        <UpLink href="/ploegen" label="Ploegen" className="mb-6" />
        <PlayerHero
          id={player.id}
          firstName={player.firstName}
          lastName={player.lastName}
          position={player.position}
          photoUrl={player.imageUrl}
          birthDate={player.birthDate}
          jerseyNumber={player.number}
          teamLabel={player.teamLabel}
          slug={slug}
        />
      </PageContainer>
      <StripedSeam colorPair="ink-cream" height="md" />
      {hasBioPullquote ? (
        // High threshold so the event approximates "the right-column
        // pullquote card has reached the viewport" rather than "the bio
        // section has started to enter". A more accurate observer would
        // live inside <BioBlock> targeting the `<aside>` element — punted
        // to keep BioBlock free of analytics knowledge.
        <TrackInView
          eventName="player_bio_pullquote_in_view"
          params={analyticsParams}
          threshold={0.7}
        >
          <BioBlock bio={bio} playerName={fullName} />
        </TrackInView>
      ) : (
        <BioBlock bio={bio} playerName={fullName} />
      )}
      {hasQuotesBlock ? (
        <TrackInView
          eventName="player_quotes_block_in_view"
          params={analyticsParams}
        >
          <QuotesBlock bio={bio} playerName={fullName} />
        </TrackInView>
      ) : null}
      {/* Full-bleed cream "Blijf nog even hangen." slider — auto-hides when
          empty (#2443/#2581). */}
      <RelatedRow items={relatedRowItems} pageType="player" pageSlug={slug} />
    </>
  );
};
