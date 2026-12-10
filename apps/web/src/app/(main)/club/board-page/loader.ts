/**
 * A club board's data (#4116, ADR 0003): the team stored under the board's
 * slug (`bestuur`, `jeugdbestuur`, `angels`), mapped to what the view renders.
 * `read.ts` runs it for the layout, the page and `generateMetadata`; a test
 * gives it `SanityService.layerTest`.
 *
 * The team is this route's subject: a failed read is left in the error
 * channel, and `null` (genuinely no such team) is the only case that 404s.
 */
import { Effect } from "effect";
import type { PortableTextBlock } from "@portabletext/react";
import type { BestuurPageProps } from "@/components/club";
import { SANITY_TAGS } from "@/lib/sanity/cache-tags";
import { findTeamBySlug } from "@/lib/repositories/team.repository";

export interface BoardPageData {
  /** The route's own slug, also the `board` of the analytics event. */
  readonly slug: string;
  readonly header: BestuurPageProps["header"];
  readonly body: PortableTextBlock[] | null;
  readonly staff: BestuurPageProps["staff"];
}

/**
 * The board page derefs staff and players, so an edit to any of the three
 * refreshes `/club/<slug>` (#3483). Scoped to this read: `/ploegen/<slug>` is
 * untagged so a player save does not rebuild it.
 */
export const BOARD_TAGS = [
  SANITY_TAGS.teams,
  SANITY_TAGS.staff,
  SANITY_TAGS.players,
];

export const loadBoardPage = Effect.fn("loadBoardPage")(function* (
  slug: string,
) {
  // Tags only, no `revalidate` (#3483): the segment's own `revalidate` stays
  // the time bound.
  const team = yield* findTeamBySlug(slug, { tags: BOARD_TAGS });
  if (!team) return null;

  return {
    slug,
    header: {
      name: team.name,
      imageUrl: team.teamImageUrl ?? undefined,
      tagline: team.tagline,
      teamType: "club",
    },
    body: team.body as PortableTextBlock[] | null,
    staff: team.staff,
  } satisfies BoardPageData;
});
