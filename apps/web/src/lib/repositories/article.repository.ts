import { Context, Effect, Layer } from "effect";
import { defineQuery } from "groq";
import {
  fetchGroq,
  readPreviewMode,
  type SanityReadError,
} from "../sanity/fetch-groq";
import { SanityService } from "../sanity/sanity-service";
import {
  SANITY_PUBLISH_WINDOW_REVALIDATE,
  SANITY_TAGS,
} from "../sanity/cache-tags";
import { SanityService } from "../sanity/sanity-service";
import type {
  ARTICLES_QUERY_RESULT,
  ARTICLES_PAGINATED_QUERY_RESULT,
  ARTICLE_TAGS_QUERY_RESULT,
  ARTICLE_BY_SLUG_QUERY_RESULT,
  RELATED_ARTICLES_QUERY_RESULT,
  MATCH_ARTICLES_QUERY_RESULT,
  RELATED_ARTICLES_BY_PERSON_QUERY_RESULT,
  SHARE_ARTICLES_QUERY_RESULT,
} from "../sanity/sanity.types";
import { formatArticleDate } from "../utils/dates";

// ─── GROQ Queries ────────────────────────────────────────────────────────────

// `pullQuote.speaker` dereference (#2517) — mirrors the `subjects[]`
// player/staffMember projections below: separate optional photo fields, no
// GROQ-side coalesce (the web-side `resolvePullQuoteSpeaker` applies the
// photo fallback order), discriminated at render time by the dereferenced
// `_type`. `ARTICLE_BY_SLUG_QUERY` only (#2517 review) — `ARTICLES_QUERY`
// powers `findAll()`, whose `ArticleVM` carries no `body` and whose query
// selects none (#3472: only the first transfer/event fact), so dereferencing a
// speaker there is pure unread payload on every homepage/listing fetch.
const PULL_QUOTE_SPEAKER_PROJECTION = `"speaker": select(_type == "pullQuote" => speaker->{ _type, firstName, lastName, position, "transparentImageUrl": transparentImage.asset->url + "?w=600&q=80&fm=webp&fit=max", "psdImageUrl": psdImage.asset->url + "?w=600&q=80&fm=webp&fit=max", "photoUrl": photo.asset->url + "?w=600&q=80&fm=webp&fit=max", functionTitle }, null)`;

// Featured articles come first, then recency, so the homepage hero and
// Uitgelicht row fill from the featured pool and regular articles fill what is
// left. The NewsGrid does not inherit this order: `pickHomepageArticles`.
export const ARTICLES_QUERY =
  defineQuery(`*[_type == "article" && publishedAt <= now() && (!defined(unpublishAt) || unpublishAt > now())] | order(featured desc, publishedAt desc) {
  "id": _id, "title": coalesce(pt::text(title), title, ""), "lead": coalesce(lead, ""), "slug": coalesce(slug.current, ""), publishedAt, "featured": coalesce(featured, false), "tags": coalesce(tags, []),
  "coverImageUrl": coverImage.asset->url + "?w=1200&h=675&q=80&fm=webp&fit=crop&crop=focalpoint&fp-x=" + string(coalesce(coverImage.hotspot.x, 0.5)) + "&fp-y=" + string(coalesce(coverImage.hotspot.y, 0.5)),
  "coverImageLqip": coverImage.asset->metadata.lqip,
  articleType,
  subjects[]{
    _key, kind,
    playerRef->{
      _id, firstName, lastName, jerseyNumber, position,
      "transparentImageUrl": transparentImage.asset->url + "?w=600&q=80&fm=webp&fit=max",
      "psdImageUrl": psdImage.asset->url + "?w=600&q=80&fm=webp&fit=max",
      psdId
    },
    staffRef->{
      _id, firstName, lastName, functionTitle,
      "photoUrl": photo.asset->url + "?w=600&q=80&fm=webp&fit=max",
      "psdImageUrl": psdImage.asset->url + "?w=600&q=80&fm=webp&fit=max"
    },
    customName, customRole,
    "customPhotoUrl": customPhoto.asset->url + "?w=600&q=80&fm=webp&fit=max"
  },
  "firstTransferFact": body[_type == "transferFact"][0]{
    direction, playerName, position, age,
    otherClubName, until, note, noteAttribution, kcvvContext
  },
  "firstEventFact": body[_type == "eventFact"][0]{
    title, date, endDate, startTime, endTime,
    location, address, ageGroup, competitionTag,
    ticketUrl, ticketLabel
  }
}`);

// One entry per (published article, tag) pair — `findTags` counts them.
const ARTICLE_TAGS_QUERY = defineQuery(
  `*[_type == "article" && publishedAt <= now() && (!defined(unpublishAt) || unpublishAt > now())]{ "tags": array::unique(tags) }.tags[]`,
);

// Intentionally pure chronological order — paginated listings power the
// /nieuws archive (`app/(landing)/nieuws/actions.ts`) and the youth-news
// section on /jeugd (`app/(landing)/jeugd/(index)/page.tsx`). Archive UX assumes
// strict date ordering so readers can scan by publication date; the
// featured-first rule applies only to the homepage feed (ARTICLES_QUERY).
export const ARTICLES_PAGINATED_QUERY =
  defineQuery(`*[_type == "article" && publishedAt <= now() && (!defined(unpublishAt) || unpublishAt > now()) && select($category == "" => true, $category in tags)] | order(publishedAt desc) [$offset...$end] {
  "id": _id, "title": coalesce(pt::text(title), title, ""), "lead": coalesce(lead, ""), "slug": coalesce(slug.current, ""), publishedAt, "featured": coalesce(featured, false), "tags": coalesce(tags, []), articleType,
  "coverImageUrl": coverImage.asset->url + "?w=1200&h=675&q=80&fm=webp&fit=crop&crop=focalpoint&fp-x=" + string(coalesce(coverImage.hotspot.x, 0.5)) + "&fp-y=" + string(coalesce(coverImage.hotspot.y, 0.5))
}`);

const RELATED_ARTICLE_PROJECTION = `"id": _id, "title": coalesce(pt::text(title), title, ""), "slug": coalesce(slug.current, ""), publishedAt, "featured": coalesce(featured, false), "tags": coalesce(tags, []),
  "coverImageUrl": coverImage.asset->url + "?w=800&h=450&q=80&fm=webp&fit=crop&crop=focalpoint&fp-x=" + string(coalesce(coverImage.hotspot.x, 0.5)) + "&fp-y=" + string(coalesce(coverImage.hotspot.y, 0.5))`;

export const RELATED_ARTICLES_QUERY =
  defineQuery(`*[_type == "article" && references($documentId) && publishedAt <= now() && (!defined(unpublishAt) || unpublishAt > now())] | order(publishedAt desc) {
  ${RELATED_ARTICLE_PROJECTION}
}`);

// Player / staff pages (#3339): the reference edge OR the person's full name
// in the body. GROQ `match` TOKENIZES — "Jan Peeters" matches any body holding
// both words anywhere, in any order, as prefixes — so it only narrows the
// candidates; `findRelatedByPerson` confirms the phrase in TypeScript on
// `bodyText`. `bodyText` is null for linked rows (nothing to confirm), so the
// flattened text only travels for the handful of match candidates. One OR
// query yields one row per document: an article both linked and named is
// already deduplicated.
const RELATED_ARTICLES_BY_PERSON_QUERY =
  defineQuery(`*[_type == "article" && (references($documentId) || pt::text(body) match $phrase) && publishedAt <= now() && (!defined(unpublishAt) || unpublishAt > now())] | order(publishedAt desc) {
  ${RELATED_ARTICLE_PROJECTION},
  "linked": references($documentId),
  "bodyText": select(references($documentId) => null, pt::text(body))
}`);

// Match preview/recap articles linked to a PSD match (#1470 + #1914). Matches
// are BFF/PSD-native (not Sanity documents), so the link is the article's
// `linkedMatch` string field holding the PSD match id — not a Sanity
// `references()` edge. Returns 0–2 rows (at most one `matchPreview` + one
// `matchRecap` per match); both simply become two cards in `<RelatedRow>`'s
// domain tier (#2443/#2581 — `matchArticlesToRelatedRow`), replacing the
// retired `<MatchArticleLinkCard>`'s recap-vs-preview truth table. Ordered
// newest-first so a same-type duplicate (data anomaly) keeps the most
// recent. `pt::text(title)` flattens the constrained-PT title to a plain
// string — the hero heading renders verbatim, no accent decorator.
export const MATCH_ARTICLES_QUERY =
  defineQuery(`*[_type == "article" && linkedMatch == $matchId && articleType in ["matchPreview", "matchRecap"] && publishedAt <= now() && (!defined(unpublishAt) || unpublishAt > now())] | order(publishedAt desc) {
  "id": _id,
  "title": coalesce(pt::text(title), title, ""),
  "lead": coalesce(lead, ""),
  "slug": coalesce(slug.current, ""),
  publishedAt,
  articleType,
  "coverImageUrl": coverImage.asset->url + "?w=1200&h=675&q=80&fm=webp&fit=crop&crop=focalpoint&fp-x=" + string(coalesce(coverImage.hotspot.x, 0.5)) + "&fp-y=" + string(coalesce(coverImage.hotspot.y, 0.5))
}`);

// Title is constrained Portable Text (single block, accent decorator).
// `pt::text(title)` flattens to plain string for non-display contexts
// (cards, OG, JSON-LD, sitemap, search, RSS); `titleRich` keeps the
// PT shape for the EditorialHero accent rendering.
export const ARTICLE_BY_SLUG_QUERY =
  defineQuery(`*[_type == "article" && slug.current == $slug && ($preview || (publishedAt <= now() && (!defined(unpublishAt) || unpublishAt > now())))][0] {
  "id": _id, "updatedAt": _updatedAt,
  "title": coalesce(pt::text(title), title, ""),
  "titleRich": title,
  "lead": coalesce(lead, ""),
  "slug": coalesce(slug.current, ""), publishedAt, "featured": coalesce(featured, false), "tags": coalesce(tags, []), articleType,
  // PSD match id for matchPreview/matchRecap variants (#1470). String, not a
  // Sanity reference — matches are BFF/PSD-native. The page fetches the match
  // via BffService.getMatchDetail to feed the hero score bar + Doelpunten.
  linkedMatch,
  // 5.B.int (#1795) — author + photographer drive <EditorialByline>'s
  // "Door {author}" line (empty = no byline, #2531) and the
  // <ArticleCredits> Door / Beeld rows. Both fields are optional on
  // the schema; coalesce to empty string so downstream consumers can
  // trim-and-check without nullable guards.
  "author": coalesce(author, ""),
  "photographer": coalesce(photographer, ""),
  metaDescription,
  "ogImageUrl": ogImage.asset->url + "?w=1200&h=630&q=80&fm=webp&fit=crop&crop=focalpoint&fp-x=" + string(coalesce(ogImage.hotspot.x, 0.5)) + "&fp-y=" + string(coalesce(ogImage.hotspot.y, 0.5)),
  "coverImageUrl": coverImage.asset->url + "?w=1200&h=675&q=80&fm=webp&fit=crop&crop=focalpoint&fp-x=" + string(coalesce(coverImage.hotspot.x, 0.5)) + "&fp-y=" + string(coalesce(coverImage.hotspot.y, 0.5)),
  // Hotspot-aware 4:5 portrait crop for the interview hero (#1329). The
  // Sanity CDN requires explicit fp-x / fp-y alongside crop=focalpoint;
  // passing crop=focalpoint alone silently falls back to centre crop.
  // Coalesce to 0.5 so images without a set hotspot degrade to centre.
  "coverImagePortraitUrl": coverImage.asset->url + "?w=800&h=1000&q=80&fm=webp&fit=crop&crop=focalpoint&fp-x=" + string(coalesce(coverImage.hotspot.x, 0.5)) + "&fp-y=" + string(coalesce(coverImage.hotspot.y, 0.5)),
  // Multi-subject interviews (#1358): subjects[] replaces the single
  // subject object. Array items carry _key so qaPair.respondentKey can
  // match against them client-side in SanityArticleBody. Projection
  // shape per-item matches the former subject projection exactly.
  subjects[]{
    _key,
    kind,
    playerRef->{
      _id, firstName, lastName, jerseyNumber,
      // position + psdId are reserved for Phase 3 (#1329): interview hero
      // kicker + byline link. Unused by Phase 2 attribution components.
      position,
      "transparentImageUrl": transparentImage.asset->url + "?w=600&q=80&fm=webp&fit=max",
      "psdImageUrl": psdImage.asset->url + "?w=600&q=80&fm=webp&fit=max",
      psdId
    },
    staffRef->{
      _id, firstName, lastName, functionTitle,
      "photoUrl": photo.asset->url + "?w=600&q=80&fm=webp&fit=max",
      "psdImageUrl": psdImage.asset->url + "?w=600&q=80&fm=webp&fit=max"
    },
    customName,
    customRole,
    "customPhotoUrl": customPhoto.asset->url + "?w=600&q=80&fm=webp&fit=max"
  },
  body[]{ ..., "fileUrl": file.asset->url, "fileSize": file.asset->size, "fileMimeType": file.asset->mimeType, "fileOriginalFilename": file.asset->originalFilename, "asset": select(_type == "image" => asset->{ "url": url + "?w=800&q=80&fm=webp&fit=max", title, description, creditLine, metadata{dimensions, lqip} }, _type == "articleImage" => image.asset->{ "url": url + "?w=800&q=80&fm=webp&fit=max", title, description, creditLine, metadata{dimensions, lqip} }), "videoAsset": select(_type == "videoBlock" => uploadedFile.asset->{ url, size, mimeType, originalFilename }, null), "videoPosterUrl": select(_type == "videoBlock" => poster.asset->url + "?w=1200&q=80&fm=webp&fit=max", null), "otherClubLogoUrl": select(_type == "transferFact" => otherClubLogo.asset->url + "?w=200&q=80&fm=webp&fit=max", null), ${PULL_QUOTE_SPEAKER_PROJECTION}, markDefs[]{ ..., _type == "internalLink" => { ..., "reference": reference->{ _type, "slug": slug.current, psdId, archived } } } },
  relatedContent[]->{
    _type,
    _id,
    ...select(_type == "article" => {
      "title": coalesce(pt::text(title), title, ""),
      "slug": coalesce(slug.current, ""),
      publishedAt,
      unpublishAt,
      "coverImageUrl": coverImage.asset->url + "?w=800&h=450&q=80&fm=webp&fit=crop&crop=focalpoint&fp-x=" + string(coalesce(coverImage.hotspot.x, 0.5)) + "&fp-y=" + string(coalesce(coverImage.hotspot.y, 0.5))
    }),
    ...select(_type == "player" => {
      firstName,
      lastName,
      position,
      "imageUrl": psdImage.asset->url + "?w=400&q=80&fm=webp&fit=max",
      psdId
    }),
    ...select(_type == "team" => {
      name,
      archived,
      "slug": slug.current,
      "imageUrl": teamImage.asset->url + "?w=400&q=80&fm=webp&fit=max",
      tagline
    }),
    ...select(_type == "staffMember" => {
      firstName,
      lastName,
      "imageUrl": photo.asset->url + "?w=400&q=80&fm=webp&fit=max",
      "psdImageUrl": psdImage.asset->url + "?w=400&q=80&fm=webp&fit=max",
      "role": functionTitle
    }),
    ...select(_type == "event" => {
      "title": coalesce(pt::text(title), title, ""),
      "slug": coalesce(slug.current, ""),
      "dateStart": coalesce(dateStart, ""),
      dateEnd,
      "coverImageUrl": coverImage.asset->url + "?w=800&h=450&q=80&fm=webp&fit=crop&crop=focalpoint&fp-x=" + string(coalesce(coverImage.hotspot.x, 0.5)) + "&fp-y=" + string(coalesce(coverImage.hotspot.y, 0.5))
    })
  },
  "mentionedPlayers": body[].markDefs[_type == "internalLink" && reference->_type == "player"].reference-> {
    _id, firstName, lastName, position,
    "imageUrl": psdImage.asset->url + "?w=400&q=80&fm=webp&fit=max",
    psdId
  },
  "mentionedTeams": body[].markDefs[_type == "internalLink" && reference->_type == "team"].reference-> {
    _id, name, tagline, archived,
    "imageUrl": teamImage.asset->url + "?w=400&q=80&fm=webp&fit=max",
    "slug": slug.current
  },
  "mentionedStaffMembers": body[].markDefs[_type == "internalLink" && reference->_type == "staffMember"].reference-> {
    _id, firstName, lastName,
    "imageUrl": photo.asset->url + "?w=400&q=80&fm=webp&fit=max",
    "psdImageUrl": psdImage.asset->url + "?w=400&q=80&fm=webp&fit=max",
    "role": functionTitle
  },
  // Optional closing band (#2525) — GROQ returns null for the whole object
  // when an editor never touched it; the schema guarantees it's otherwise
  // complete. Same reference shape the body's internalLink mark already
  // projects, plus the referenced article's own publish window so a stale
  // reference (scheduled or expired) can be dropped below rather than
  // linking to a 404 — <ArticleCtaBand> resolves the rest through the same
  // resolveInternalLinkHref.
  callToAction{
    question, emphasis, lead, buttonLabel, href,
    "reference": reference->{ _type, "slug": slug.current, psdId, archived, publishedAt, unpublishAt }
  }
}`);

/**
 * `/share` (#3540): the 20 newest published articles for the story picker,
 * plus one deep-linked article by `$slug` (`""` = none) so a link to an older
 * article still opens it. The cover stays the raw asset URL with the editor's
 * crop, dimensions and hotspot: the route applies the crop (`rect=`) and each
 * story look fits it to its own slot around the hotspot, so a pre-cropped
 * 16:9 URL would lose the top and bottom of a portrait slot.
 * `spans` are the title's text runs with the `accent` decorator flag.
 */
const SHARE_ARTICLE_PROJECTION = `{
  "slug": coalesce(slug.current, ""), articleType, publishedAt,
  "title": coalesce(pt::text(title), title, ""),
  "spans": title[0].children[]{ "text": coalesce(text, ""), "accent": "accent" in coalesce(marks, []) },
  "coverUrl": coverImage.asset->url, "hotspot": coverImage.hotspot{ x, y },
  "crop": coverImage.crop{ top, bottom, left, right },
  "dimensions": coverImage.asset->metadata.dimensions{ width, height },
  "eventFact": body[_type == "eventFact"][0]{ date, endDate, startTime, location }
}`;

export const SHARE_ARTICLES_QUERY = defineQuery(`{
  "list": *[_type == "article" && defined(slug.current) && publishedAt <= now() && (!defined(unpublishAt) || unpublishAt > now())] | order(publishedAt desc) [0...20] ${SHARE_ARTICLE_PROJECTION},
  "picked": *[_type == "article" && slug.current == $slug && publishedAt <= now() && (!defined(unpublishAt) || unpublishAt > now())][0] ${SHARE_ARTICLE_PROJECTION}
}`);

// ─── View Models ─────────────────────────────────────────────────────────────

/** GROQ projection now returns the final shape — ArticleVM is a type alias.
 *  Omit + re-declare normalises the `coalesce()` unions typegen emits
 *  (e.g. `Array<string> | Array<never>` → `string[]`). */
export type ArticleVM = Omit<
  Pick<
    ARTICLES_QUERY_RESULT[number],
    | "id"
    | "title"
    | "slug"
    | "publishedAt"
    | "featured"
    | "tags"
    | "coverImageUrl"
    | "articleType"
    | "subjects"
    | "firstTransferFact"
    | "firstEventFact"
  >,
  "title" | "slug" | "featured" | "tags"
> & {
  title: string;
  slug: string;
  featured: boolean;
  tags: string[];
  /** Article lead/dek. Surfaced by `ARTICLES_QUERY` + the paginated
   *  projection (coalesced to ""); the related projection omits it, so
   *  `widenToArticleVM` defaults it. Optional here so hand-built test
   *  fixtures need not set it. Consumed by the /nieuws featured row (#2027). */
  lead?: string;
  /**
   * Sanity `metadata.lqip` for the cover image, scoped to `ARTICLES_QUERY`
   * only (#2401 item 3 — the homepage's source query). The paginated and
   * related projections don't select it, and `widenToArticleVM` defaults
   * those rows to `null`. Optional here (not `Pick`-ed, like `lead` above)
   * so hand-built fixtures elsewhere in the codebase need not set it.
   */
  coverImageLqip?: string | null;
};

type ARTICLE_BY_SLUG_DETAIL = NonNullable<ARTICLE_BY_SLUG_QUERY_RESULT>;

export type ArticleDetailVM = ARTICLE_BY_SLUG_DETAIL;

/** A `matchPreview` / `matchRecap` article linked to a PSD match (#1914).
 *  `articleType` is narrowed to the two match variants — the GROQ filter
 *  guarantees the row is one of them at runtime, so consumers
 *  (`matchArticlesToRelatedRow`, `lib/utils/article-related-items.ts`,
 *  #2443/#2581 — the retired `selectMatchArticle`'s successor) can switch
 *  on it without a wider-union guard. */
export type MatchArticleVM = Omit<
  MATCH_ARTICLES_QUERY_RESULT[number],
  "title" | "slug" | "articleType"
> & {
  title: string;
  slug: string;
  articleType: "matchPreview" | "matchRecap";
};

/** One `/share` picker row (#3540) — see `SHARE_ARTICLES_QUERY`. */
export type ShareArticleRow = SHARE_ARTICLES_QUERY_RESULT["list"][number];

export interface HomepageArticle {
  href: string;
  title: string;
  description?: string;
  imageUrl?: string;
  /**
   * Sanity `metadata.lqip` data-URI for `<NewsCard>`'s `next/image` blur
   * placeholder (#2401 item 3). `undefined` → no placeholder, same as a
   * cover with no LQIP asset — never a generic literal.
   */
  imageLqip?: string | null;
  date: string;
  dateIso: string;
  tags: Array<{ name: string }>;
  /** Forwarded so the homepage news grid can derive its per-card
   *  background from the R3.B `BG_BY_TYPE` lookup
   *  (`card-semantics-locked.md`). Null / undefined for legacy
   *  untyped articles — they fall back to cream. */
  articleType?: ArticleVM["articleType"];
}

// ─── Transforms ──────────────────────────────────────────────────────────────

const filterUnpublishedRefs = (
  row: ARTICLE_BY_SLUG_DETAIL,
): ArticleDetailVM => {
  const now = new Date().toISOString();
  // Mirrors the ARTICLE_BY_SLUG_QUERY publish gate: a related ref without a
  // `publishedAt` is treated as unpublished (it would not appear on the news
  // index either).
  const isPublished = (a: {
    publishedAt: string | null;
    unpublishAt: string | null;
  }) => {
    if (!a.publishedAt || a.publishedAt > now) return false;
    if (a.unpublishAt && a.unpublishAt <= now) return false;
    return true;
  };
  return {
    ...row,
    // Only article entries carry a publish window; non-article curated
    // refs (player, future team/staff/event) pass through unconditionally.
    relatedContent:
      row.relatedContent?.filter(
        (item) => item._type !== "article" || isPublished(item),
      ) ?? null,
    callToAction: dropUnpublishedArticleReference(
      row.callToAction,
      isPublished,
    ),
  };
};

/**
 * A `callToAction.reference` pointing at an article inherits that article's
 * own publish window — a reference scheduled for later or already expired
 * would otherwise send the button to a 404. Drops the reference (never the
 * whole `callToAction`) so `<ArticleCtaBand>`'s existing "neither a
 * reference nor an href" incomplete-object check renders nothing, the same
 * path a never-filled-in field takes.
 */
const dropUnpublishedArticleReference = (
  cta: ARTICLE_BY_SLUG_DETAIL["callToAction"],
  isPublished: (a: {
    publishedAt: string | null;
    unpublishAt: string | null;
  }) => boolean,
): ArticleDetailVM["callToAction"] => {
  if (!cta) return null;
  const ref = cta.reference;
  if (ref && ref._type === "article" && !isPublished(ref)) {
    return { ...cta, reference: null };
  }
  return cta;
};

// `findPaginated` and `findRelated` use narrower GROQ projections that omit
// the Phase 4.5 per-articleType fields (`articleType`, `subjects`,
// `firstTransferFact`, `firstEventFact`). Widening them to `ArticleVM` keeps
// the locked repository interface single-typed; consumers that need the new
// fields call `findAll`.
const widenToArticleVM = (
  row:
    | ARTICLES_PAGINATED_QUERY_RESULT[number]
    | RELATED_ARTICLES_QUERY_RESULT[number],
): ArticleVM => {
  return {
    ...row,
    // The paginated projection carries `articleType` (so /nieuws cards can
    // show a match type label) and `lead` (featured-row dek); the related
    // projection carries neither.
    articleType: "articleType" in row ? row.articleType : null,
    lead: "lead" in row ? row.lead : "",
    subjects: null,
    firstTransferFact: null,
    firstEventFact: null,
    // Neither the paginated nor the related projection selects the LQIP
    // (#2401 item 3 scoped `metadata.lqip` to `ARTICLES_QUERY`, the
    // homepage's source query, only) — `null` degrades to no placeholder,
    // same as a cover with no LQIP asset.
    coverImageLqip: null,
  };
};

// Lower-case, apostrophes dropped, whitespace collapsed — so "Wim D’hondt",
// "WIM  D'hondt" and "wim d'hondt" are one name.
const normalizeName = (text: string) =>
  text
    .toLowerCase()
    .replace(/[\u2018\u2019'`]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** True when `fullName` appears in `text` as a whole phrase — not as a
 *  longer word ("Peetersen") and not as scattered tokens. */
const namesPhrase = (text: string, fullName: string): boolean => {
  const phrase = normalizeName(fullName).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${phrase}(?![\\p{L}\\p{N}])`, "u").test(
    normalizeName(text),
  );
};

export const toHomepageArticle = (article: ArticleVM): HomepageArticle => {
  return {
    href: `/nieuws/${article.slug}`,
    title: article.title,
    imageUrl: article.coverImageUrl ?? undefined,
    imageLqip: article.coverImageLqip ?? undefined,
    date: article.publishedAt ? formatArticleDate(article.publishedAt) : "",
    dateIso: article.publishedAt ?? "",
    tags: article.tags.map((t) => ({ name: t })),
    articleType: article.articleType,
  };
};

export const toHomepageArticles = (
  articles: readonly ArticleVM[],
): HomepageArticle[] => {
  return articles.map((a) => toHomepageArticle(a));
};

/**
 * The homepage's 10 articles, from the featured-first `findAll()` list.
 * Index 0 feeds the hero, 1..3 the Uitgelicht row, and 4..9 the NewsGrid: the
 * newest of all other articles, `featured` or not (#3696).
 */
export const pickHomepageArticles = (
  all: readonly ArticleVM[],
): ArticleVM[] => [
  ...all.slice(0, 4),
  ...all
    .slice(4)
    .sort(
      (a, b) =>
        new Date(b.publishedAt ?? 0).getTime() -
        new Date(a.publishedAt ?? 0).getTime(),
    )
    .slice(0, 6),
];

/** A tag and how many published articles carry it. */
export interface TagCount {
  name: string;
  count: number;
}

const countTags = (tags: ARTICLE_TAGS_QUERY_RESULT): TagCount[] => {
  const counts = new Map<string, number>();
  for (const tag of tags) {
    if (tag != null) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => ({ name, count }));
};

// ─── Queries ─────────────────────────────────────────────────────────────────

const ARTICLE_LIST_CACHE = {
  revalidate: SANITY_PUBLISH_WINDOW_REVALIDATE,
  tags: [SANITY_TAGS.articles, SANITY_TAGS.players, SANITY_TAGS.staff],
};

/**
 * The plain query functions of #3995 (ADR 0002): they require `SanityService`.
 * The rest of this file is still the old tag, until the article repository
 * moves (#3991); its methods read through these.
 */

/** Every published article, featured first. */
export const findArticles = Effect.fn("findArticles")(function* () {
  const sanity = yield* SanityService;
  return yield* sanity.query(ARTICLES_QUERY, {}, ARTICLE_LIST_CACHE);
});

/** One page of published articles, newest first, optionally of one tag. */
export const findArticlesPaginated = Effect.fn("findArticlesPaginated")(
  function* (params: { offset: number; limit: number; category?: string }) {
    const sanity = yield* SanityService;
    const rows = yield* sanity.query(ARTICLES_PAGINATED_QUERY, {
      offset: params.offset,
      end: params.offset + params.limit,
      category: params.category ?? "",
    });
    return rows.map(widenToArticleVM);
  },
);

/**
 * The match preview/recap articles linked to a PSD match by its string id
 * (#1914). The GROQ filter already constrains `articleType` to the two match
 * variants, but typegen widens it to the full article union. Narrow back to
 * `MatchArticleVM` with a type-guard `filter` rather than a bare cast: it
 * drops any anomalous row (a null `articleType`) instead of mislabeling it.
 */
export const findArticlesByLinkedMatch = Effect.fn("findArticlesByLinkedMatch")(
  function* (matchId: string) {
    const sanity = yield* SanityService;
    const rows = yield* sanity.query(
      MATCH_ARTICLES_QUERY,
      { matchId },
      {
        revalidate: SANITY_PUBLISH_WINDOW_REVALIDATE,
        tags: [SANITY_TAGS.articles],
      },
    );
    return rows.filter(
      (row): row is MatchArticleVM =>
        row.articleType === "matchPreview" || row.articleType === "matchRecap",
    );
  },
);

/**
 * The `/share` story picker's read (#3540): the 20 newest published articles
 * plus the deep-linked one by slug. Untagged on purpose: `/share` is
 * `force-dynamic`, an internal tool that must see an article the moment it is
 * published.
 */
export const findArticlesForShare = Effect.fn("findArticlesForShare")(
  function* (slug: string | undefined) {
    const sanity = yield* SanityService;
    return yield* sanity.query(SHARE_ARTICLES_QUERY, { slug: slug ?? "" });
  },
);

// ─── Service ─────────────────────────────────────────────────────────────────

export interface ArticleRepositoryInterface {
  readonly findAll: () => Effect.Effect<ArticleVM[], SanityReadError>;
  readonly findBySlug: (
    slug: string,
  ) => Effect.Effect<ArticleDetailVM | null, SanityReadError>;
  readonly findPaginated: (params: {
    offset: number;
    limit: number;
    category?: string;
  }) => Effect.Effect<ArticleVM[], SanityReadError>;
  readonly findTags: () => Effect.Effect<TagCount[], SanityReadError>;
  /** Player / staff pages (#3339): articles that reference the person, then
   *  articles that name them in full (first + last, as a phrase — never the
   *  last name alone), each group newest-first, one row per article. A blank
   *  first or last name degrades to the reference edge alone. */
  readonly findRelatedByPerson: (
    documentId: string,
    person: { firstName: string; lastName: string },
  ) => Effect.Effect<ArticleVM[], SanityReadError>;
}

export class ArticleRepository extends Context.Service<
  ArticleRepository,
  ArticleRepositoryInterface
>()("ArticleRepository") {}

/**
 * The articles related to one document (#3990): a plain query function that
 * requires `SanityService` (ADR 0002). The rest of this file is still the old
 * tag, until the article repository moves (#3991); `findRelatedByPerson` falls
 * back to it for a person with no full name.
 */
export const findRelatedArticles = Effect.fn("findRelatedArticles")(function* (
  documentId: string,
) {
  const sanity = yield* SanityService;
  const rows = yield* sanity.query(
    RELATED_ARTICLES_QUERY,
    { documentId },
    {
      revalidate: SANITY_PUBLISH_WINDOW_REVALIDATE,
      tags: [SANITY_TAGS.articles],
    },
  );
  return rows.map(widenToArticleVM);
});

const findRelated = (documentId: string) =>
  findRelatedArticles(documentId).pipe(Effect.provide(SanityService.layer));

export const ArticleRepositoryLive = Layer.succeed(ArticleRepository, {
  findAll: () => findArticles().pipe(Effect.provide(SanityService.layer)),
  // Tagged like `findAll` above rather than left to inherit the route segment's
  // window (#2563): an inherited Data-Cache entry would have taken every Sanity
  // read on the prebuilt news corpus down with the segment's 900 s window. The
  // 900 s here is the publish-window bound (#3472), the same figure by design.
  // Saves still bust it on demand, `/api/revalidate` already fires
  // `revalidateTag('articles')`.
  // `$preview` drops the publication window for the one detail page an editor
  // previews (#3619): a never-published or future-scheduled article has no
  // passing `publishedAt` yet. Lists keep the window.
  findBySlug: (slug) =>
    readPreviewMode.pipe(
      Effect.flatMap((preview) =>
        fetchGroq<ARTICLE_BY_SLUG_QUERY_RESULT>(
          ARTICLE_BY_SLUG_QUERY,
          { slug, preview },
          {
            revalidate: SANITY_PUBLISH_WINDOW_REVALIDATE,
            tags: [
              SANITY_TAGS.articles,
              SANITY_TAGS.players,
              SANITY_TAGS.staff,
            ],
          },
        ),
      ),
      Effect.map((row) => (row ? filterUnpublishedRefs(row) : null)),
    ),
  findPaginated: (params) =>
    findArticlesPaginated(params).pipe(Effect.provide(SanityService.layer)),
  findTags: () =>
    fetchGroq<ARTICLE_TAGS_QUERY_RESULT>(ARTICLE_TAGS_QUERY).pipe(
      Effect.map(countTags),
    ),
  findRelatedByPerson: (documentId, { firstName, lastName }) => {
    // Never the last name alone (#3339): without both names there is no
    // phrase to match, so only the reference edge applies.
    const fullName = `${firstName.trim()} ${lastName.trim()}`;
    if (!firstName.trim() || !lastName.trim()) return findRelated(documentId);
    return fetchGroq<RELATED_ARTICLES_BY_PERSON_QUERY_RESULT>(
      RELATED_ARTICLES_BY_PERSON_QUERY,
      { documentId, phrase: fullName },
      {
        revalidate: SANITY_PUBLISH_WINDOW_REVALIDATE,
        tags: [SANITY_TAGS.articles],
      },
    ).pipe(
      Effect.map((rows) => {
        const kept = rows.filter(
          (row) => row.linked || namesPhrase(row.bodyText ?? "", fullName),
        );
        // Stable sort of a newest-first list: linked group, then named group.
        return [
          ...kept.filter((r) => r.linked),
          ...kept.filter((r) => !r.linked),
        ]
          .map(({ linked: _linked, bodyText: _bodyText, ...row }) => row)
          .map(widenToArticleVM);
      }),
    );
  },
});
