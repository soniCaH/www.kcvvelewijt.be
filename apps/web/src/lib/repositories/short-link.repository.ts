/**
 * The short link read (#3995): a plain query function that requires
 * `SanityService` (ADR 0002). `ShortLinkRepository` is gone (#3940): the tag
 * forwarded one call to one query.
 */
import { Effect } from "effect";
import { defineQuery } from "groq";
import { SANITY_LIST_REVALIDATE, SANITY_TAGS } from "../sanity/cache-tags";
import { SanityService } from "../sanity/sanity-service";
import type { SHORT_LINKS_QUERY_RESULT } from "../sanity/sanity.types";

/** Every short link, in one read: the catch-all never queries per request. */
export const SHORT_LINKS_QUERY =
  defineQuery(`*[_type == "shortLink" && defined(name) && defined(target)] | order(name asc) {
  "name": coalesce(name, ""), "target": coalesce(target, "")
}`);

/** GROQ projection is the final shape; `coalesce` keeps both fields `string`. */
export type ShortLinkVM = SHORT_LINKS_QUERY_RESULT[number];

/** Every short link, by name. */
export const findShortLinks = Effect.fn("findShortLinks")(function* () {
  const sanity = yield* SanityService;
  return yield* sanity.query(
    SHORT_LINKS_QUERY,
    {},
    {
      revalidate: SANITY_LIST_REVALIDATE,
      tags: [SANITY_TAGS.shortLinks],
    },
  );
});
