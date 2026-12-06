import { Effect, Schema as S } from "effect";

export const SearchContentType = S.Literals([
  "responsibility",
  "article",
  "general",
]);

export const SearchRequest = S.Struct({
  query: S.Trim.pipe(S.check(S.isMinLength(1)), S.check(S.isMaxLength(1024))),
  type: S.optional(SearchContentType),
  limit: S.Int.pipe(S.check(S.isBetween({ minimum: 1, maximum: 10 }))).pipe(
    S.withDecodingDefaultType(Effect.succeed(5)),
    S.withConstructorDefault(Effect.succeed(5)),
  ),
});
export type SearchRequest = typeof SearchRequest.Type;

/**
 * The content types a search result can carry. Named so the worker can filter
 * the index against it: Vectorize holds vectors of types the API has since
 * retired, and an unexpected one fails the whole SearchResponse rather than
 * its own row.
 */
export const SearchResultType = S.Literals([
  "responsibility",
  "article",
  "page",
]);

export const SearchResult = S.Struct({
  /** Sanity document _id */
  id: S.String,
  /** URL-friendly slug */
  slug: S.String,
  /** Content type */
  type: SearchResultType,
  /** Cosine similarity score (0–1) */
  score: S.Finite,
  /** Display title */
  title: S.String,
  /** Short excerpt for display */
  excerpt: S.String,
});
export type SearchResult = typeof SearchResult.Type;

export const SearchResponse = S.Struct({
  results: S.Array(SearchResult),
  answer: S.optional(S.String.pipe(S.check(S.isPattern(/\S/)))),
});
export type SearchResponse = typeof SearchResponse.Type;

/** A youth team's U-code as the club names it: `U9`, `U17`. */
const TeamAge = S.String.pipe(S.check(S.isPattern(/^U\d{1,2}$/)));

/**
 * The AI fallback of the `/hulp` team card (#3559): the query the rules found
 * no team for, and the U-codes the club fields — the only answers allowed.
 */
export const TeamGuessRequest = S.Struct({
  query: S.Trim.pipe(S.check(S.isMinLength(1)), S.check(S.isMaxLength(1024))),
  ages: S.Array(TeamAge).pipe(
    S.check(S.isMinLength(1)),
    S.check(S.isMaxLength(30)),
  ),
});
export type TeamGuessRequest = typeof TeamGuessRequest.Type;

/** One of the request's `ages`, or `null` — the AI found none, or was not asked. */
export const TeamGuessResponse = S.Struct({
  age: S.NullOr(TeamAge),
});
export type TeamGuessResponse = typeof TeamGuessResponse.Type;
