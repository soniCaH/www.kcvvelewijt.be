/**
 * Team listing as a plain view of its data (#3990, ADR 0003) — Phase 6.C
 * rebuild.
 *
 * Editorial page-header → A-ploeg flagship (jersey-deep) → B-ploeg flagship
 * (cream, mirrored) → the directory of everything those two leave out
 * (Reserven / Onderbouw / Middenbouw / Bovenbouw) → footer. Replaces the legacy
 * InteriorPageHero + TeamFeaturedCard + YouthTeamsDirectory composition (those
 * components retire in #1947).
 */

import { SITE_CONFIG } from "@/lib/constants";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import { PageViewTracker } from "@/components/analytics";
import { PageContainer } from "@/components/design-system";
import { PageHero } from "@/components/layout";
import { TeamFlagship, YouthDirectory } from "@/components/team";
import { PLOEGEN_TITLE, PLOEGEN_KICKER, PLOEGEN_LEAD } from "./copy";
import type { TeamsPageData } from "./loader";

export const TeamsPageView = ({
  aTeam,
  bTeam,
  youthByDivision,
}: TeamsPageData) => {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", url: SITE_CONFIG.siteUrl },
          { name: "Ploegen", url: `${SITE_CONFIG.siteUrl}/ploegen` },
        ])}
      />
      <PageViewTracker eventName="team_list_view" />

      <PageContainer width="index" className="py-12 sm:py-16">
        <PageHero
          register="minimal"
          kicker={PLOEGEN_KICKER}
          headline={PLOEGEN_TITLE}
          lead={PLOEGEN_LEAD}
        />

        {/* A + B paired flagships (larger gap between the siblings) */}
        <div className="flex flex-col gap-10 sm:gap-16">
          {aTeam ? (
            <TeamFlagship
              variant="a"
              kicker="Eerste elftal"
              category={aTeam.displayName}
              division={aTeam.divisionFull ?? aTeam.division}
              teamImageUrl={aTeam.teamImageUrl}
              href={`/ploegen/${aTeam.slug}`}
            />
          ) : null}

          {bTeam ? (
            <TeamFlagship
              variant="b"
              kicker="Tweede elftal"
              category={bTeam.displayName}
              division={bTeam.divisionFull ?? bTeam.division}
              teamImageUrl={bTeam.teamImageUrl}
              href={`/ploegen/${bTeam.slug}`}
            />
          ) : null}
        </div>

        <YouthDirectory
          heading="Andere"
          divisions={youthByDivision}
          className="mt-16"
        />
      </PageContainer>
    </>
  );
};
