/**
 * `/jeugd` as a plain view of its data (#3994, ADR 0003) — Phase 7 redesign
 * (PRD redesign-phase-7-jeugd). The route opens on the shared opening's dark
 * register — a page whose subject is a group of people opens with their
 * photograph (#2426) — then returns to the cream vocabulary:
 * `<PageHero register="band" tone="dark">` → `<StripedSeam>` → the
 * `<TeamSectionNav>` jump bar (#3435) → `<JeugdVisie>` (the `#visie`
 * filosofie block) → the `<JeugdEditorialGrid>` nav hub → the 6.C
 * `<YouthDirectory>` division grid → the full-bleed `<JeugdCtaBand>`. Empty
 * states: no youth teams → `<YouthDirectory>` drops the section (returns
 * null); no Jeugd articles → the nav hub collapses to its pinned nav cards.
 * Fires `jeugd_view` (page view) + `jeugd_card_click` (nav-hub card clicks,
 * via `<EditorialHubAnalytics>` delegation).
 */
import { SITE_CONFIG } from "@/lib/constants";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageContainer, StripedSeam } from "@/components/design-system";
import { PageViewTracker } from "@/components/analytics";
import { PageHero } from "@/components/layout";
import {
  JeugdCtaBand,
  JeugdEditorialGrid,
  JeugdVisie,
} from "@/components/jeugd";
import { EditorialHubAnalytics } from "@/components/editorial";
import { YouthDirectory, groupsWithTeams } from "@/components/team";
// The team pages' section nav, reused as-is (#3435: no new component).
import {
  TeamSectionNav,
  type TeamSectionNavItem,
} from "@/app/(main)/ploegen/[slug]/(detail)/TeamSectionNav";
import { YOUTH_PHOTO, JEUGD_KICKER, JEUGD_HEADLINE, JEUGD_LEAD } from "./copy";
import type { JeugdPageData } from "./loader";

export const JeugdPageView = ({
  youthByDivision,
  articles,
  editorialConfig,
}: JeugdPageData) => {
  // A chip only for a section that renders: `<YouthDirectory>` drops itself
  // when `groupsWithTeams` is empty, so its chip reads the same check. The nav
  // also carries the `#visie` webfont-swap landing correction
  // (`useSectionNav` composes `useHashLandingCorrection`).
  const showDirectory = groupsWithTeams(youthByDivision).length > 0;
  const navItems: TeamSectionNavItem[] = [
    { id: "visie", label: "Visie" },
    { id: "ontdek", label: "Nieuws & info" },
    ...(showDirectory ? [{ id: "ploegen", label: "Ploegen" }] : []),
  ];

  return (
    <>
      <PageViewTracker eventName="jeugd_view" />
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", url: SITE_CONFIG.siteUrl },
          { name: "Jeugd", url: `${SITE_CONFIG.siteUrl}/jeugd` },
        ])}
      />

      <PageHero
        register="band"
        tone="dark"
        width="index"
        kicker={JEUGD_KICKER}
        headline={JEUGD_HEADLINE}
        lead={JEUGD_LEAD}
        image={YOUTH_PHOTO}
      />

      {/* Full-bleed seam — a sibling of the container (not wrapped) so it spans
          the viewport like the seams elsewhere on the site. The dark band paints
          its own field down to the seam, so the seam carries no margin here. */}
      <StripedSeam colorPair="ink-cream" height="md" />

      <TeamSectionNav items={navItems} width="index" />

      <PageContainer width="index" className="py-12 sm:py-16">
        <JeugdVisie />

        <EditorialHubAnalytics eventName="jeugd_card_click" className="mt-16">
          <JeugdEditorialGrid
            articles={articles}
            editorialConfig={editorialConfig}
          />
        </EditorialHubAnalytics>

        <YouthDirectory
          id="ploegen"
          heading="Jeugdwerking"
          divisions={youthByDivision}
          className="mt-16"
        />
      </PageContainer>

      <JeugdCtaBand />
    </>
  );
};
