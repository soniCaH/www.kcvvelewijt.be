import type { ArticleDetailVM } from "@/lib/repositories/article.repository";

/**
 * A minimal published article, overridable per case. Shared by the
 * `/nieuws/[slug]` suites (`loader`, `view`, `article-data`) so they build the
 * same base fixture instead of hand-copies of the same literal shape.
 */
export const articleVM = (
  overrides: Partial<ArticleDetailVM> = {},
): ArticleDetailVM => ({
  id: "article-1",
  updatedAt: "2026-03-21T12:00:00Z",
  title: "Zege tegen Perk",
  titleRich: null,
  lead: "KCVV wint met 2-1.",
  slug: "zege-tegen-perk",
  publishedAt: "2026-03-20T10:00:00Z",
  featured: false,
  tags: ["A-Ploeg"],
  articleType: "announcement",
  linkedMatch: null,
  author: "",
  photographer: "",
  metaDescription: null,
  ogImageUrl: null,
  subjects: null,
  coverImageUrl: null,
  coverImagePortraitUrl: null,
  body: null,
  relatedContent: null,
  mentionedPlayers: null,
  mentionedTeams: null,
  mentionedStaffMembers: null,
  callToAction: null,
  ...overrides,
});

/** One plain paragraph of a portable-text body, in the shape the GROQ projection returns. */
export const paragraph = (key: string, text: string) =>
  ({
    _key: key,
    _type: "block",
    style: "normal",
    markDefs: null,
    children: [{ _type: "span", _key: `${key}-s`, text }],
    fileUrl: null,
    fileSize: null,
    fileMimeType: null,
    fileOriginalFilename: null,
    asset: null,
    videoAsset: null,
    videoPosterUrl: null,
    otherClubLogoUrl: null,
    speaker: null,
  }) satisfies NonNullable<ArticleDetailVM["body"]>[number];
