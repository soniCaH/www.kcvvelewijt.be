/**
 * Utility functions for match detail pages
 */

import type { MatchDetail, MatchLineupPlayer } from "@/lib/effect/match.schema";
import type { MatchHeroRow, MatchHeroTeam } from "@/components/match/MatchHero";
import type { LineupPlayer } from "@/components/match/MatchLineup";
import { toMatchDisplayZone } from "@/lib/utils/dates";
import {
  matchRowKind,
  otherClubSide,
  reservationTitle,
} from "@/lib/utils/match-display";
import type { Metadata } from "next";
import { DEFAULT_OG_IMAGE, SITE_CONFIG } from "@/lib/constants";
import { assertNever } from "@/lib/utils/assert-never";
import { extractMatchTime } from "@/lib/utils/match-time";
import {
  selectSeniorTeams,
  type SeniorTeamCandidate,
} from "@/lib/utils/first-teams";

/**
 * Convert a match's home team into props suitable for the MatchHero component.
 *
 * @param match - The match detail containing the home team data
 * @returns The home team's `MatchHeroTeam` with `id`, `name`, `logo`, and `score`
 */
export const transformHomeTeam = (match: MatchDetail): MatchHeroTeam => {
  return {
    id: match.home_team.id,
    name: match.home_team.name,
    logo: match.home_team.logo,
    score: match.home_team.score,
  };
};

/**
 * Converts the match's away team data into props for the MatchHero component.
 *
 * @returns An object containing the away team's id, name, logo, and score.
 */
export const transformAwayTeam = (match: MatchDetail): MatchHeroTeam => {
  return {
    id: match.away_team.id,
    name: match.away_team.name,
    logo: match.away_team.logo,
    score: match.away_team.score,
  };
};

/**
 * The fourth adapter (#2699 decision 1 named `CalendarMatch`, `MatchHeroProps`
 * and `MatchDetail` as the three types becoming a union at the web
 * boundary — `CalendarMatch` got its adapter with the other two in the same
 * pass this one did not, until #2802 review). Branches on `matchRowKind()`
 * into the three `MatchHeroRow` members, exactly like the other three
 * adapters — `<MatchHero>` itself narrows and renders, it never asks
 * `matchRowKind`/`otherClubSide` again.
 */
export const matchDetailToHeroRow = (match: MatchDetail): MatchHeroRow => {
  const common = {
    date: match.date,
    time: extractMatchTime(match),
    venue: match.venue,
    status: match.status,
    competition: match.competition,
    kcvvTeamLabel: match.kcvv_team_label,
  };
  const kind = matchRowKind(match);

  switch (kind) {
    case "reservation":
      return {
        ...common,
        kind,
        team: transformHomeTeam(match),
      };
    case "reduced":
      return {
        ...common,
        kind,
        team: otherClubSide(transformHomeTeam(match), transformAwayTeam(match)),
      };
    case "match":
      return {
        ...common,
        kind,
        id: match.id,
        homeTeam: transformHomeTeam(match),
        awayTeam: transformAwayTeam(match),
      };
    default:
      return assertNever(kind);
  }
};

/**
 * Converts a MatchLineupPlayer into a LineupPlayer used by the MatchLineup component.
 *
 * @param player - The source player data to convert
 * @returns A LineupPlayer containing `id`, `name`, `number`, `minutesPlayed`, `isCaptain`, `status`, and `card` from `player`
 */
export const transformLineupPlayer = (
  player: MatchLineupPlayer,
): LineupPlayer => {
  return {
    id: player.id,
    name: player.name,
    number: player.number,
    minutesPlayed: player.minutesPlayed,
    isCaptain: player.isCaptain,
    status: player.status,
    card: player.card,
  };
};

/**
 * Enrich a transformed `LineupPlayer` with `isKeeper`. The source depends on
 * which side of the match the player belongs to:
 *
 *   - **KCVV side**: look the player's PSD id up in the `keeperPsdIds` set
 *     sourced from Sanity `player.keeper` (PSD-synced, always reliable).
 *   - **Opponent side**: use the jersey #1 heuristic. PSD does not surface
 *     position data for opponent players in a match's lineup, and we don't
 *     mirror opponents in Sanity — so we fall back to the universal football
 *     convention that #1 is the keeper. Imperfect (~95% accurate) but
 *     consistent with how the rest of the BeNeLux football web reads
 *     opponent rosters.
 *
 * Two `undefined` cases force the jersey-#1 heuristic on **both** sides:
 *   1. `kcvvSide === undefined` — match data doesn't tell us which roster
 *      is KCVV (rare; legacy rows). Mis-applying Sanity flags to the wrong
 *      roster is worse than the heuristic.
 *   2. `keeperPsdIds === undefined` — the Sanity lookup failed. An empty
 *      Set would be indistinguishable from "Sanity said KCVV has no
 *      keepers" and would silently strip the KCVV keeper badge; an
 *      explicit `undefined` lets us route both sides through the
 *      heuristic on outage.
 */
export const enrichLineupWithKeeperFlag = (
  player: LineupPlayer,
  side: "home" | "away",
  kcvvSide: "home" | "away" | undefined,
  keeperPsdIds: ReadonlySet<string> | undefined,
): LineupPlayer => {
  const isKcvvSide = kcvvSide === side;
  const useSanityLookup = isKcvvSide && keeperPsdIds !== undefined;
  const isKeeper = useSanityLookup
    ? player.id !== undefined && keeperPsdIds.has(String(player.id))
    : player.number === 1;
  return { ...player, isKeeper };
};

// `extractMatchTime` now lives in `@/lib/utils/match-time` so the
// matchPreview/matchRecap article hero can derive kickoff identically
// (#1470). Re-exported here so existing `./utils` consumers + tests keep
// their import path.
export { extractMatchTime } from "@/lib/utils/match-time";

/**
 * Builds an SEO-friendly match title.
 *
 * A pitch-reservation placeholder (#2606) gets its own title rather than
 * "KCVV Elewijt vs KCVV Elewijt" — via the shared `reservationTitle()`
 * (`lib/utils/match-display.ts`), the same helper `buildTitle()`
 * (`lib/utils/ical.ts`, the ICS feed) calls, so the wording can't drift
 * between the two surfaces (#2688/#2698). The feed's `buildSummary()` adds a
 * status prefix on top (#3645) that this SEO title does not carry.
 *
 * Widened to a tournament fixture with no result yet (#2696/#2802 review):
 * it is no more a confirmed "X vs Y" than a reservation is, so it gets the
 * same subject-plus-club title ("Tornooi · FC Zemst Sportief — KCVV
 * Elewijt") instead of asserting a head-to-head PSD hasn't confirmed. Once
 * a scoreline lands, `matchRowKind` flips to `"match"` and the ordinary
 * score title below applies — the same reduced-to-full transition every
 * other renderer of this predicate makes. `reservationTitle()` now owns
 * both reduced branches itself, so this only has to ask which one it is.
 *
 * @returns `HomeTeam X - Y AwayTeam` if the match status is finished and both scores are present, otherwise `HomeTeam vs AwayTeam`
 */
export const formatMatchTitle = (match: MatchDetail): string => {
  if (matchRowKind(match) !== "match") {
    return reservationTitle(match);
  }

  const homeTeam = match.home_team.name;
  const awayTeam = match.away_team.name;

  // Only show score if match is finished AND both scores are defined
  if (
    (match.status === "finished" || match.status === "forfeited") &&
    match.home_team.score !== undefined &&
    match.away_team.score !== undefined
  ) {
    return `${homeTeam} ${match.home_team.score} - ${match.away_team.score} ${awayTeam}`;
  }

  return `${homeTeam} vs ${awayTeam}`;
};

/**
 * Build an SEO-friendly description for a match by combining its title,
 * competition, and date.
 *
 * `zaterdag 12 september 2026` has one consumer — this page's metadata — so the
 * shape stays local (#2430 rule 2). The parse does not: a BFF match date is
 * Belgian wall-clock in its UTC fields, so it reads through `toMatchDisplayZone`.
 *
 * @param match - The match details used to generate the description
 * @returns A string in the form "<title> - <competition> op <date>"
 */
export const formatMatchDescription = (match: MatchDetail): string => {
  const title = formatMatchTitle(match);
  const competition = match.competition || "Wedstrijd";
  const dateStr = toMatchDisplayZone(match.date).toFormat("cccc d MMMM yyyy");

  return `${title} - ${competition} op ${dateStr}`;
};

/**
 * The page's metadata for a match that was read: title, description, a
 * canonical built from the numeric id (so `/wedstrijd/03602` never
 * canonicalises to itself, #3483) and the Open Graph card.
 */
export const buildMatchMetadata = (
  match: MatchDetail,
  numericId: number,
): Metadata => {
  const title = formatMatchTitle(match);
  const description = formatMatchDescription(match);
  return {
    title,
    description,
    alternates: {
      canonical: `${SITE_CONFIG.siteUrl}/wedstrijd/${numericId}`,
    },
    openGraph: {
      title,
      description,
      type: "website",
      images: [DEFAULT_OG_IMAGE],
    },
  };
};

/**
 * Whether a match links to `/tegenstander/[clubId]`: a league fixture played
 * by a squad `selectSeniorTeams` admits (A, then B). That page reads only
 * those squads' opponent history, so asking the same selector keeps the two
 * from drifting — a local `age === "A"` test let Reserven (Sanity `age` "A")
 * through to a page that 404s or shows only the A/B record (#3289).
 */
export const hasOpponentPage = (
  competitionType: MatchDetail["competitionType"],
  kcvvTeam: SeniorTeamCandidate | undefined,
): boolean => {
  return (
    competitionType === "league" &&
    !!kcvvTeam &&
    selectSeniorTeams([kcvvTeam]).length > 0
  );
};

export type MatchBodySectionKey = "lineup" | "events" | "standings";

export interface MatchBodyPlan {
  /** The body sections that render, in page order, each with its spacing. */
  sections: { key: MatchBodySectionKey; spacing: string | undefined }[];
  /** A seam under the hero: a body section or the related row follows it. */
  seamUnderHero: boolean;
  /** A seam between the last body section and the related row. */
  seamBeforeRelated: boolean;
}

/**
 * The one source for the match page's body order, its seams and its section
 * spacing (#3306 / #3336). The page renders a seam before every section after
 * the first, so a section's seam sides are exactly its neighbours: the first
 * sits under the hero's opening seam (#2426) and keeps its top; the last
 * keeps its bottom when no related row follows. A side that touches a seam
 * pads `pt-10 sm:pt-14` / `pb-10 sm:pb-14`; every other side keeps the
 * section's own `py-12 sm:py-16` (`undefined` = no override).
 */
export const planMatchBody = ({
  hasLineup,
  hasEvents,
  hasStandings,
  hasRelated,
}: {
  hasLineup: boolean;
  hasEvents: boolean;
  hasStandings: boolean;
  hasRelated: boolean;
}): MatchBodyPlan => {
  const present: MatchBodySectionKey[] = [];
  if (hasLineup) present.push("lineup");
  if (hasEvents) present.push("events");
  if (hasStandings) present.push("standings");

  return {
    sections: present.map((key, i) => ({
      key,
      spacing: bodySectionSpacing(i > 0, i < present.length - 1 || hasRelated),
    })),
    seamUnderHero: present.length > 0 || hasRelated,
    seamBeforeRelated: present.length > 0 && hasRelated,
  };
};

const bodySectionSpacing = (
  seamAbove: boolean,
  seamBelow: boolean,
): string | undefined => {
  if (seamAbove && seamBelow) return "py-10 sm:py-14";
  if (seamAbove) return "pt-10 pb-12 sm:pt-14 sm:pb-16";
  if (seamBelow) return "pt-12 pb-10 sm:pt-16 sm:pb-14";
  return undefined;
};
