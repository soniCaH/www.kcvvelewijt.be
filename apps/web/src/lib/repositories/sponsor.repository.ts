/**
 * The sponsor reads (#3981): plain query functions that require
 * `SanityService`, the shape every repository copies (ADR 0002). The result
 * types come from Sanity typegen through `SanityService.query`.
 */
import { Effect } from "effect";
import { defineQuery } from "groq";
import { SANITY_LIST_REVALIDATE, SANITY_TAGS } from "../sanity/cache-tags";
import { SanityService } from "../sanity/sanity-service";
import type {
  MATCHBAL_BY_MATCH_QUERY_RESULT,
  SPONSORS_QUERY_RESULT,
} from "../sanity/sanity.types";

// ─── GROQ Queries ────────────────────────────────────────────────────────────

export const SPONSORS_QUERY =
  defineQuery(`*[_type == "sponsor" && active == true] | order(name asc) {
  "id": _id, "name": coalesce(name, ""), url, type, tier, "featured": coalesce(featured, false), description,
  "logoUrl": logo.asset->url + "?w=400&q=80&fm=webp&fit=max"
}`);

/**
 * The matchday sponsor of one Match (#3917), when that Sponsor is active.
 * The Studio refuses a second `matchbal` per Match; should two slip through
 * (two saves at once, a script), the newest wins. `null` when there is none.
 */
export const MATCHBAL_BY_MATCH_QUERY =
  defineQuery(`*[_type == "matchbal" && matchId == $matchId && sponsor->active == true] | order(_updatedAt desc)[0].sponsor->{
  "id": _id, "name": coalesce(name, ""), url,
  "logoUrl": logo.asset->url + "?w=400&q=80&fm=webp&fit=max"
}`);

/**
 * Every Matchbal whose Sponsor is active (#3918), for the homepage band, which
 * picks the next one from the coming-matches list. Oldest first: should two
 * name one Match, the picker's map keeps the newest, as `MATCHBAL_BY_MATCH_QUERY`
 * does. One small list, not one read per upcoming match.
 */
export const MATCHBALS_QUERY =
  defineQuery(`*[_type == "matchbal" && defined(matchId) && sponsor->active == true] | order(_updatedAt asc) {
  matchId,
  "sponsor": sponsor->{
    "id": _id, "name": coalesce(name, ""), url,
    "logoUrl": logo.asset->url + "?w=400&q=80&fm=webp&fit=max"
  }
}`);

// ─── View Models ─────────────────────────────────────────────────────────────

/** GROQ projection now returns the final shape — SponsorVM is a type alias.
 *  Omit + re-declare normalises the `coalesce()` unions typegen emits. */
export type SponsorVM = Omit<
  SPONSORS_QUERY_RESULT[number],
  "name" | "featured"
> & {
  name: string;
  featured: boolean;
};

/** The matchday sponsor's name, link and logo; `coalesce` keeps `name` a string. */
export type MatchbalSponsorVM = NonNullable<MATCHBAL_BY_MATCH_QUERY_RESULT>;

/** A Matchbal's PSD match id with its Sponsor; both fields are always set. */
export type MatchbalEntryVM = {
  matchId: string;
  sponsor: MatchbalSponsorVM;
};

// ─── Queries ─────────────────────────────────────────────────────────────────

/** Every active Sponsor, by name. */
export const findSponsors = Effect.fn("findSponsors")(function* () {
  const sanity = yield* SanityService;
  return yield* sanity.query(
    SPONSORS_QUERY,
    {},
    {
      revalidate: SANITY_LIST_REVALIDATE,
      tags: [SANITY_TAGS.sponsors],
    },
  );
});

// `matchbal`: a Matchbal save refreshes only these reads. `sponsors`: a
// renamed or re-logoed Sponsor still reaches the card.
const MATCHBAL_CACHE = {
  revalidate: SANITY_LIST_REVALIDATE,
  tags: [SANITY_TAGS.matchbal, SANITY_TAGS.sponsors],
};

/** The matchday sponsor of one Match, or `null`. */
export const findMatchbalSponsor = Effect.fn("findMatchbalSponsor")(function* (
  matchId: string,
) {
  const sanity = yield* SanityService;
  return yield* sanity.query(
    MATCHBAL_BY_MATCH_QUERY,
    { matchId },
    MATCHBAL_CACHE,
  );
});

/** Every Matchbal whose Sponsor is active, oldest first. */
export const findMatchbals = Effect.fn("findMatchbals")(function* () {
  const sanity = yield* SanityService;
  const rows = yield* sanity.query(MATCHBALS_QUERY, {}, MATCHBAL_CACHE);
  // `sponsor->` is typed nullable; the filter already refuses a dangling one.
  return rows.flatMap(({ matchId, sponsor }): MatchbalEntryVM[] =>
    sponsor ? [{ matchId, sponsor }] : [],
  );
});
