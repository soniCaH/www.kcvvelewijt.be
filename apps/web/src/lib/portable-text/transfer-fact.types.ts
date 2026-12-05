export type TransferDirection = "incoming" | "outgoing" | "extension";

/**
 * Normalised client-side shape of a `transferFact` body block. Raw Sanity
 * image fields (`otherClubLogo`) are replaced with a CDN-projected URL
 * by the `ARTICLE_BY_SLUG_QUERY` GROQ projection; text fields come
 * through untouched via the body `...` spread.
 *
 * The hero portrait is sourced from `article.coverImage` (same hotspot
 * crop the interview template uses) — `transferFact` no longer carries
 * its own player photo.
 */
export interface TransferFactValue {
  _key?: string;
  _type?: "transferFact";
  direction?: TransferDirection;
  playerName?: string;
  position?: string;
  age?: number;
  otherClubName?: string;
  otherClubLogoUrl?: string | null;
  /** Short context line beneath the KCVV row on the strip. */
  kcvvContext?: string;
  /** Only rendered when `direction === "extension"`. */
  until?: string;
  note?: string;
  /** Optional override for the pull-quote byline; defaults to `playerName`. */
  noteAttribution?: string;
}
