/**
 * A club CMS page's data (#3994, ADR 0003): the `page` document stored under a
 * slug, mapped to what the view renders. `read.ts` runs it for the layout, the
 * page and `generateMetadata`; a test gives it `SanityService.layerTest`.
 *
 * The page is this route's subject: a failed read is left in the error
 * channel, and `null` (genuinely no such page) is the only case that 404s.
 */
import { Effect } from "effect";
import type { PortableTextBlock } from "@portabletext/react";
import {
  findPageBySlug,
  type PageVM,
} from "@/lib/repositories/page.repository";

/**
 * Slug of the CMS "Praktische Informatie" page — gets a closing CTA to the
 * membership form. ponytail: a single stable, load-bearing slug (also driving
 * the nav link + /club/register redirect); promote to a CMS field if a second
 * page ever needs a form CTA.
 */
const MEMBERSHIP_INFO_SLUG = "praktische-informatie";

export interface ClubPageClosingCta {
  readonly heading: string;
  readonly emphasis: string | undefined;
  readonly lead: string;
  readonly buttonLabel: string;
  readonly href: string;
}

export interface ClubPageData {
  /** The route's own slug: `cashless/voorwaarden` for the two-segment page. */
  readonly slug: string;
  readonly page: PageVM;
  readonly body: PortableTextBlock[];
  /** A page of document cards or file rows: no drop cap, no closer (#3911). */
  readonly isDocumentIndex: boolean;
  readonly closingCta: ClubPageClosingCta | null;
  /** The hard-coded membership band, only when no closing band of its own. */
  readonly showMembershipBand: boolean;
}

export const loadClubPage = Effect.fn("loadClubPage")(function* (slug: string) {
  const page = yield* findPageBySlug(slug);
  if (!page) return null;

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

  return {
    slug,
    page,
    body,
    isDocumentIndex,
    closingCta,
    showMembershipBand,
  } satisfies ClubPageData;
});
