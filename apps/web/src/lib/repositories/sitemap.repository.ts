import { Effect } from "effect";
import { defineQuery } from "groq";
import { SanityService } from "../sanity/sanity-service";

// ─── GROQ Queries ────────────────────────────────────────────────────────────
//
// The reads behind `/sitemap.xml` (#3995). Plain query functions that require
// `SanityService` (ADR 0002), so the sitemap reads through the one service
// instead of building its own client. The page list is the contents page's own
// (`findPages`, #3483): the sitemap lists exactly the pages `/inhoud` lists.

export const ARTICLE_SITEMAP_QUERY =
  defineQuery(`*[_type == "article" && defined(slug.current) && publishedAt <= now() && (!defined(unpublishAt) || unpublishAt > now())] | order(publishedAt desc) {
  "slug": slug.current,
  "updatedAt": _updatedAt
}`);

// Events surface in the sitemap until their end-of-life is in the past.
// `coalesce(dateEnd, dateStart) > $cutoff` with a 24h grace window keeps
// same-day events (which often omit `dateEnd`) listed throughout the day
// they're happening — the cutoff is computed in JS because GROQ has no
// portable subtract-duration helper across Sanity API versions.
export const EVENT_SITEMAP_QUERY =
  defineQuery(`*[_type == "event" && defined(slug.current) && coalesce(dateEnd, dateStart) > $cutoff] | order(dateStart asc) {
  "slug": slug.current,
  "updatedAt": _updatedAt,
  "image": coalesce(ogImage.asset->url, coverImage.asset->url) + "?w=1200&h=630&fit=crop&fm=webp&q=80"
}`);

export const GALLERY_SITEMAP_QUERY =
  defineQuery(`*[_type == "photoGallery" && defined(slug.current)] | order(publishedAt desc) {
  "slug": slug.current,
  "publishedAt": publishedAt,
  "image": images[0].asset->url + "?w=1200&h=630&fit=crop&fm=webp&q=80"
}`);

export const PLAYER_SITEMAP_QUERY =
  defineQuery(`*[_type == "player" && archived != true && defined(psdId) && psdId != ""] {
  "slug": psdId
}`);

export const STAFF_SITEMAP_QUERY =
  defineQuery(`*[_type == "staffMember" && archived != true && defined(psdId) && psdId != ""] {
  "slug": psdId
}`);

export const TEAM_SITEMAP_QUERY =
  defineQuery(`*[_type == "team" && archived != true && showInNavigation != false && defined(slug.current)] {
  "slug": slug.current,
  psdId
}`);

// ─── Reads ───────────────────────────────────────────────────────────────────

export const findArticleSitemapRows = Effect.fn("findArticleSitemapRows")(
  function* () {
    const sanity = yield* SanityService;
    return yield* sanity.query(ARTICLE_SITEMAP_QUERY);
  },
);

/** The events still listed: those whose end is after `cutoff`. */
export const findEventSitemapRows = Effect.fn("findEventSitemapRows")(
  function* (cutoff: string) {
    const sanity = yield* SanityService;
    return yield* sanity.query(EVENT_SITEMAP_QUERY, { cutoff });
  },
);

export const findGallerySitemapRows = Effect.fn("findGallerySitemapRows")(
  function* () {
    const sanity = yield* SanityService;
    return yield* sanity.query(GALLERY_SITEMAP_QUERY);
  },
);

export const findPlayerSitemapRows = Effect.fn("findPlayerSitemapRows")(
  function* () {
    const sanity = yield* SanityService;
    return yield* sanity.query(PLAYER_SITEMAP_QUERY);
  },
);

export const findStaffSitemapRows = Effect.fn("findStaffSitemapRows")(
  function* () {
    const sanity = yield* SanityService;
    return yield* sanity.query(STAFF_SITEMAP_QUERY);
  },
);

export const findTeamSitemapRows = Effect.fn("findTeamSitemapRows")(
  function* () {
    const sanity = yield* SanityService;
    return yield* sanity.query(TEAM_SITEMAP_QUERY);
  },
);
