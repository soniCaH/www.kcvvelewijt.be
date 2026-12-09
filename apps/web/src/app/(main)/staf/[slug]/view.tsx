/**
 * Staff Member Detail Page as a plain view of its data (#3993, ADR 0003).
 *
 * Rebuilt on the retro-terrace-fanzine system (#2124, lock `10f2`) and aligned
 * with `/spelers/[slug]`: bare fragment on the near-white body, a person-profile
 * hero (figure left) → a single full-bleed <StripedSeam> → bio (<BioBlock>
 * cream band, shared with players) → merged "Rol & verantwoordelijkheden." →
 * related.
 */

import { SITE_CONFIG } from "@/lib/constants";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbJsonLd, buildPersonJsonLd } from "@/lib/seo/jsonld";
import { RelatedRow } from "@/components/related";
import { BioBlock, QuotesBlock } from "@/components/player";
import { StaffHero, StaffRoles } from "@/components/staff";
import { PageContainer, StripedSeam, UpLink } from "@/components/design-system";
import type { StaffPageData } from "./loader";

export const StaffPageView = ({
  slug,
  member,
  fullName,
  bio,
  hasRoles,
  hasContentBelowHero,
  relatedRowItems,
}: StaffPageData) => {
  return (
    // Bare fragment on the near-white page background, mirroring
    // `/spelers/[slug]`: the hero + role/related sections sit on the body bg
    // while the bio renders as a cream band (<ArticleBody>). No page-level
    // `min-h-screen` wrapper, so a short profile doesn't stretch a void before
    // the footer (which lives in the root layout).
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", url: SITE_CONFIG.siteUrl },
          { name: "Hulp", url: `${SITE_CONFIG.siteUrl}/hulp` },
          { name: fullName, url: `${SITE_CONFIG.siteUrl}/staf/${slug}` },
        ])}
      />
      <JsonLd
        data={buildPersonJsonLd({
          name: fullName,
          url: `${SITE_CONFIG.siteUrl}/staf/${slug}`,
          image: member.imageUrl ?? undefined,
          jobTitle: member.organigramPositions[0]?.title,
        })}
      />

      {/* Hero — person-profile (B). Container width matches the
          `/spelers/[slug]` hero section; the bottom padding reserves the
          rhythm before the full-bleed seam. */}
      <PageContainer as="section" className="pb-12 lg:pb-16">
        <UpLink href="/hulp" label="Hulp" className="mb-6" />
        <StaffHero
          id={member.id}
          firstName={member.firstName}
          lastName={member.lastName}
          imageUrl={member.imageUrl}
          roles={member.organigramPositions.map((p) => p.title)}
          email={member.email}
          phone={member.phone}
        />
      </PageContainer>

      {/* A single full-bleed seam after the hero, matching `/spelers/[slug]`
          (one seam, then sections flow — no per-section dividers). */}
      {hasContentBelowHero ? (
        <StripedSeam colorPair="ink-cream" height="md" />
      ) : null}

      {/* Bio — parity with `/spelers/[slug]` (STAFF-1/2): the shared
          <BioBlock> (cream band, pullquote decorator) + <QuotesBlock> for a
          second marked pull-quote. Both auto-hide when there's nothing to
          render, so the old default-H2 "act divider" no longer appears on
          staff/club profiles. `playerName` is just the pull-quote attribution
          slot — here it carries the staff member's name. */}
      <BioBlock bio={bio} playerName={fullName} />
      <QuotesBlock bio={bio} playerName={fullName} />

      {/* Rol & verantwoordelijkheden — merged org positions + hulp links. */}
      {hasRoles ? (
        <StaffRoles
          positions={member.organigramPositions.map((p) => ({
            id: p._id,
            title: p.title,
            ...(p.roleCode ? { roleCode: p.roleCode } : {}),
            ...(p.department ? { department: p.department } : {}),
          }))}
          responsibilities={member.responsibilityPaths}
        />
      ) : null}

      {/* Full-bleed cream "Blijf nog even hangen." slider — auto-hides when
          empty (#2443/#2581). */}
      <RelatedRow items={relatedRowItems} pageType="staff" pageSlug={slug} />
    </>
  );
};
