import { Effect } from "effect";
import { defineQuery } from "groq";
import { SanityService } from "../sanity/sanity-service";
import type { JEUGD_LANDING_PAGE_QUERY_RESULT } from "../sanity/sanity.types";

// ─── GROQ Query ──────────────────────────────────────────────────────────────

// shortcut: `coalesce(backgroundImage, image)` reads the old name too until the #4001 migrations
// have run on production; then drop the coalesce.
export const JEUGD_LANDING_PAGE_QUERY =
  defineQuery(`*[_type == "jeugdLandingPage"][0] {
  editorialCards[] {
    tag, title, description, arrowText, href,
    "imageUrl": coalesce(backgroundImage, image).asset->url + "?w=900&q=80&fm=webp",
    position, cardType
  }
}`);

// ─── Types ───────────────────────────────────────────────────────────────────

export interface EditorialCardConfig {
  tag: string | null;
  title: string | null;
  description: string | null;
  arrowText: string | null;
  href: string | null;
  imageUrl: string | null;
  position: "featured" | "medium" | "third";
  cardType: "nav" | "article";
}

// ─── Mapping ─────────────────────────────────────────────────────────────────

type RawCard = NonNullable<
  NonNullable<JEUGD_LANDING_PAGE_QUERY_RESULT>["editorialCards"]
>[number];

const toEditorialCardConfig = (card: RawCard): EditorialCardConfig | null => {
  if (
    card.position !== "featured" &&
    card.position !== "medium" &&
    card.position !== "third"
  ) {
    return null;
  }
  if (card.cardType !== "nav" && card.cardType !== "article") {
    return null;
  }
  return {
    tag: card.tag,
    title: card.title,
    description: card.description,
    arrowText: card.arrowText,
    href: card.href,
    imageUrl: card.imageUrl,
    position: card.position,
    cardType: card.cardType,
  };
};

const toEditorialCardsVM = (
  data: JEUGD_LANDING_PAGE_QUERY_RESULT,
): EditorialCardConfig[] | null => {
  if (!data || !data.editorialCards) return null;
  const cards = data.editorialCards
    .map(toEditorialCardConfig)
    .filter((c): c is EditorialCardConfig => c !== null);
  // Honest contract: non-empty array or null, never `[]` — an unset singleton
  // and an all-invalid card list both mean "no editor config" (→ the hardcoded
  // nav fallback, design-summary §4).
  return cards.length > 0 ? cards : null;
};

// ─── Queries ─────────────────────────────────────────────────────────────────

/**
 * The editor's nav-hub cards of `/jeugd`, or `null` for "no editor config"
 * (a plain query function that requires `SanityService`, #3994, ADR 0002).
 */
export const findEditorialCards = Effect.fn("findEditorialCards")(function* () {
  const sanity = yield* SanityService;
  return toEditorialCardsVM(yield* sanity.query(JEUGD_LANDING_PAGE_QUERY));
});
