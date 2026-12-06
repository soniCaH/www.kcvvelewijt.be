import { Effect, Schema as S } from "effect";

export const RelatedItem = S.Struct({
  /** Sanity document _id */
  id: S.String,
  /** URL-friendly slug */
  slug: S.String,
  /** Content type */
  type: S.Literals(["article", "page", "gallery"]),
  /** Cosine similarity score (0–1) */
  score: S.Finite,
  /** Display title */
  title: S.String,
  /** Short excerpt for display */
  excerpt: S.String,
  /** Cover image URL — null for pages, galleries and articles without a cover image */
  imageUrl: S.NullOr(S.String).pipe(
    S.withDecodingDefaultType(Effect.succeed(null)),
  ),
});
export type RelatedItem = typeof RelatedItem.Type;
