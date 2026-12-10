/**
 * The staff page's data (#3993, ADR 0003): the member (read by the page,
 * shared with the layout and `generateMetadata` through
 * `fetchStaffMemberOrNull`), their own team(s), the articles that mention them
 * and what the view needs to decide its sections. `page.tsx` runs it; a test
 * gives it `SanityService.layerTest`.
 */
import { Effect } from "effect";
import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import type { PortableTextBlock } from "@portabletext/react";
import { SITE_CONFIG, DEFAULT_OG_IMAGE } from "@/lib/constants";
import { degradeSection } from "@/lib/effect/degrade";
import { findRelatedArticlesByPerson } from "@/lib/repositories/article.repository";
import type { StaffDetailVM } from "@/lib/repositories/staff.repository";
import { findTeamsByMemberId } from "@/lib/repositories/team.repository";
import { mergeRelatedRow } from "@/components/related/mergeRelatedRow";
import { hasRenderableBioContent } from "@/lib/portable-text/findPullquoteText";
import { articleVMsToRelatedRowItems } from "@/lib/utils/article-related-items";
import type { RelatedRowItem } from "@/lib/utils/related-content.types";
import { teamHref } from "@/lib/utils/team-href";

export interface StaffPageData {
  readonly slug: string;
  readonly member: StaffDetailVM;
  readonly fullName: string;
  readonly bio: PortableTextBlock[];
  /** The member holds an organigram position or a responsibility. */
  readonly hasRoles: boolean;
  /** Something renders below the hero, so the seam above it has a purpose. */
  readonly hasContentBelowHero: boolean;
  readonly relatedRowItems: RelatedRowItem[];
}

export const loadStaffPage = Effect.fn("loadStaffPage")(function* (
  slug: string,
  member: StaffDetailVM,
) {
  // "Blijf nog even hangen." is a section, not the subject (#2433 rule 3),
  // and its absence asserts nothing — the visitor was never promised a
  // read-next row — so it auto-hides rather than announcing the failure
  // (rule 4). Two independent reads, run together (#2441): the staff
  // member's own team(s) (domain tier, #2443 rule 4) and articles that
  // mention them (reference tier).
  const [ownTeams, relatedArticles] = yield* Effect.all(
    [
      degradeSection(
        findTeamsByMemberId(member.id),
        [],
        "[staf/[slug]] own-team lookup failed; rendering without the RelatedRow team card.",
      ),
      degradeSection(
        findRelatedArticlesByPerson(member.id, member),
        [],
        "[staf/[slug]] related-articles lookup failed; rendering without the RelatedRow.",
      ),
    ],
    { concurrency: 2 },
  );

  // `TeamRelationVM.displayName` runs through the same `teamDisplayName`
  // fallthrough as the player page's `teamLabel` and can legitimately
  // resolve to "" (CodeRabbit finding on PR #2788, round 2) — filter those
  // out before mapping rather than emitting a titleless card that still
  // links to /ploegen/[slug].
  const domainItems: RelatedRowItem[] = ownTeams
    .filter((team) => team.displayName !== "")
    .map((team) => ({
      title: team.displayName,
      href: teamHref(team.slug),
      imageUrl: team.teamImageUrl ?? undefined,
      artefact: team.teamImageUrl ? undefined : { kind: "team" as const },
      badge: "PLOEG",
      analyticsId: team.id,
      analyticsSource: "domain",
      analyticsType: "team",
      analyticsTargetSlug: team.slug,
    }));

  const relatedRowItems = mergeRelatedRow({
    domain: domainItems,
    curated: [],
    reference: articleVMsToRelatedRowItems(relatedArticles),
    semantic: [],
    siblings: [],
  });

  const bio = (member.bio ?? []) as PortableTextBlock[];
  // Match the seam gate to the same predicate <BioBlock>/<QuotesBlock> use to
  // auto-hide, so a whitespace-only bio (with no roles/related) can't strand an
  // ink→cream seam above the footer with nothing rendered below it.
  const hasBio = hasRenderableBioContent(bio);
  const hasRoles =
    member.organigramPositions.length > 0 ||
    member.responsibilityPaths.length > 0;

  return {
    slug,
    member,
    fullName: `${member.firstName} ${member.lastName}`.trim() || "Staf",
    bio,
    hasRoles,
    hasContentBelowHero: hasBio || hasRoles || relatedRowItems.length > 0,
    relatedRowItems,
  } satisfies StaffPageData;
});

/**
 * The tab, the share and the canonical URL of `/staf/<slug>`. `member` is
 * `null` for a slug nobody has: that title carries `noindex`.
 */
export const staffMetadata = (
  slug: string,
  member: StaffDetailVM | null,
): Metadata => {
  if (!member)
    return {
      title: "Stafmedewerker niet gevonden",
      // #2963/#2968: belt-and-braces. The same-segment `layout.tsx` now
      // gets a real 404 here, but this noindex stays in case a future
      // `loading.tsx`/ancestor boundary ever reintroduces the soft 200.
      robots: { index: false, follow: false },
    };

  const fullName = `${member.firstName} ${member.lastName}`.trim() || "Staf";
  const description = "KCVV Elewijt stafmedewerker";

  return {
    title: fullName,
    description,
    alternates: { canonical: `${SITE_CONFIG.siteUrl}/staf/${slug}` },
    openGraph: {
      title: fullName,
      description,
      type: "profile",
      firstName: member.firstName,
      lastName: member.lastName,
      images: member.imageUrl
        ? [{ url: member.imageUrl, alt: fullName }]
        : [DEFAULT_OG_IMAGE],
    },
  };
};

/**
 * `staffMetadata` for the read `read` makes, or the metadata of a failed read
 * (Sanity/BFF outage, timeout, parse error). A failed read is deliberately NOT
 * `noindex`: that would ask Google to drop a live, indexed page during an
 * outage. Only the genuine not-found metadata carries it. Next's own control-flow
 * signals leave untouched.
 */
export const staffMetadataFromRead = async (
  slug: string,
  read: () => Promise<StaffDetailVM | null>,
): Promise<Metadata> => {
  try {
    return staffMetadata(slug, await read());
  } catch (error) {
    unstable_rethrow(error);
    return { title: "Stafmedewerker niet gevonden" };
  }
};
