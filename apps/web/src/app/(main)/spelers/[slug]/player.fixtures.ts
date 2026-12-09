/**
 * The player of the `/spelers/[slug]` tests, as Sanity returns it (`playerRow`,
 * typed by typegen) and as the repository maps it (`playerVM`).
 */
import type { PlayerVM } from "@/lib/repositories/player.repository";
import type { PLAYER_BY_PSD_ID_QUERY_RESULT } from "@/lib/sanity/sanity.types";

export type PlayerRow = NonNullable<PLAYER_BY_PSD_ID_QUERY_RESULT>;

/** A player with no photo, bio or team. */
export const playerRow = (over: Partial<PlayerRow> = {}): PlayerRow => ({
  _id: "player-778",
  psdId: "778",
  firstName: "Glenn",
  lastName: "Breugelmans",
  jerseyNumber: null,
  keeper: false,
  positionPsd: null,
  position: "Middenvelder",
  birthDate: null,
  psdImageUrl: null,
  transparentImageUrl: null,
  celebrationImageUrl: null,
  bio: null,
  currentTeam: null,
  ...over,
});

export const playerVM = (over: Partial<PlayerVM> = {}): PlayerVM => ({
  id: "player-778",
  firstName: "Glenn",
  lastName: "Breugelmans",
  position: "Middenvelder",
  href: "/spelers/778",
  ...over,
});

/** A bio of one paragraph; each text in `marked` is a run the editor marked as a pull-quote. */
export const bioWithPullquotes = (
  ...marked: readonly string[]
): NonNullable<PlayerVM["bio"]> => [
  {
    _type: "block",
    _key: "block-1",
    style: "normal",
    markDefs: [],
    children: [
      {
        _type: "span" as const,
        _key: "plain-0",
        text: "Groeide op in Elewijt. ",
        marks: [],
      },
      ...marked.flatMap((text, i) => [
        {
          _type: "span" as const,
          _key: `marked-${i}`,
          text,
          marks: ["pullquote"],
        },
        {
          _type: "span" as const,
          _key: `plain-${i + 1}`,
          text: " En verder. ",
          marks: [],
        },
      ]),
    ],
  },
];
