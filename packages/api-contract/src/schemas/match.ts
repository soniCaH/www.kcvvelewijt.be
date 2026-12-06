import { Schema as S } from "effect";
import { DateFromStringOrDate } from "./common";

/** Team info in a normalized match */
export const MatchTeam = S.Struct({
  id: S.Finite,
  name: S.String,
  logo: S.optional(S.String),
  /**
   * Absent before kickoff, and absent for a KCVV U6–U13 team's match whatever
   * its status: the BFF withholds youth scores (#3428, `hidesScores`) wherever
   * it can resolve the team's band — not on a match detail missing from its
   * current-season index. A finished match with no score is valid: read
   * `status` for "played", never the presence of a score.
   */
  score: S.optional(S.Finite),
  /**
   * Team designation within the club (e.g. "A", "B", "U23") derived from PSD's
   * per-game `homeTeam`/`awayTeam` codes. Present mainly for opponents that
   * field a non-first team; omitted for the club's own numeric squad code
   * (PSD labels the queried team with its numeric id, which carries no display
   * value). Computed by the BFF — see `deriveMatchTeamLabel`.
   */
  team_label: S.optional(S.String),
});
export type MatchTeam = typeof MatchTeam.Type;

/**
 * Normalized match status derived from PSD numeric status codes:
 *   0 (no goals) → "scheduled"
 *   0 (has goals) → "finished"
 *   1 (FF)        → "forfeited"
 *   2 (AFG)       → "postponed"  (afgelast — may be rescheduled)
 *   3 (STOP)      → "stopped"    (ended prematurely — may be rescheduled)
 *
 * Override: if PSD's `cancelled` boolean is true, status is always "cancelled"
 * regardless of the numeric code (the flag takes full precedence over 0/1/2/3).
 * "cancelled" is distinct from "postponed": cancelled matches will not be played,
 * postponed matches may be rescheduled.
 */
const MATCH_STATUS_VALUES = [
  "scheduled",
  "finished",
  "forfeited",
  "postponed",
  "cancelled",
  "stopped",
] as const;

export const MatchStatus = S.Literals(MATCH_STATUS_VALUES);
export type MatchStatus = S.Schema.Type<typeof MatchStatus>;

/**
 * Normalized league/cup/friendly/tournament classification for a match.
 *
 * Surfaced so consumers can gate behaviour on the *structured* competition type
 * instead of string-matching the Dutch `competition` label (which is a division
 * name like "3de Nationale", not "Competitie"). Derived by the BFF from PSD's
 * `competitionType.type` (`OFFICIAL`/`LEAGUE` → `"league"`, `CUP` → `"cup"`,
 * `FRIENDLY` → `"friendly"`, `TOURNAMENT` → `"tournament"`, anything else →
 * `"other"`).
 */
export const CompetitionType = S.Literals([
  "league",
  "cup",
  "friendly",
  "tournament",
  "other",
]);
export type CompetitionType = S.Schema.Type<typeof CompetitionType>;

/** Shared fields between Match and MatchDetail (`is_home` is Match-only) */
const BaseMatchFields = {
  id: S.Finite,
  date: DateFromStringOrDate,
  time: S.optional(S.String),
  venue: S.optional(S.String),
  home_team: MatchTeam,
  away_team: MatchTeam,
  status: MatchStatus,
  competition: S.optional(S.String),
  /** League/cup/friendly classification. Absent when the BFF can't resolve it. */
  competitionType: S.optional(CompetitionType),
  /** PSD team ID identifying which KCVV team plays (A-team, B-team, U21, etc.) */
  kcvv_team_id: S.optional(S.Finite),
  /** Human-readable label for the KCVV team, derived from its own PSD name — age decides the two senior sides' "A-Ploeg"/"B-Ploeg" suffix, and is the fallback label when the name is blank or just "KCVVE" (e.g. "A-Ploeg", "U8 Wit", "U21") */
  kcvv_team_label: S.optional(S.String),
  /**
   * Whether this fixture is a pitch-reservation placeholder — both sides are
   * the same club (#2606). The club enters these deliberately, meaning "this
   * team has something that day, the details aren't settled", and uses the
   * same device for external tournaments too. **Not derivable from
   * `competitionType`** — a self-match can be a `TOURNAMENT` or a `FRIENDLY`
   * entry, and an ordinary tournament fixture with a real opponent carries
   * the same `competitionType` without being a placeholder. Computed by the
   * BFF from `homeClubId === awayClubId`, guarded so both ids being absent
   * does not read as a placeholder.
   *
   * Accepted false positive: a genuine internal fixture (KCVV A vs KCVV B)
   * also satisfies `homeClubId === awayClubId` and would render as a
   * placeholder too. The AC mandates the rule be computed from club-id
   * equality alone, forbidding any exception for whose tournament it is,
   * and #2606's census found no such row in production — so this is
   * accepted, not a bug to design around.
   */
  is_placeholder: S.optional(S.Boolean),
};

/** Normalized match for UI consumption */
export const Match = S.Struct({
  ...BaseMatchFields,
  /** Whether the KCVV team is playing at home. Computed by BFF from homeTeamId === teamId. Never set on a MatchDetail — the BFF leaves it off on purpose. */
  is_home: S.optional(S.Boolean),
});
export type Match = typeof Match.Type;

export const MatchesArray = S.Array(Match);

/** Card type for match events */
export const CardType = S.Literals(["yellow", "red", "double_yellow"]);
export type CardType = S.Schema.Type<typeof CardType>;

/** Normalized lineup player for UI consumption */
export const MatchLineupPlayer = S.Struct({
  id: S.optional(S.Finite),
  name: S.String,
  number: S.optional(S.Finite),
  minutesPlayed: S.optional(S.Finite),
  isCaptain: S.Boolean,
  isKeeper: S.optional(S.Boolean),
  position: S.optional(S.String),
  status: S.Literals([
    "starter",
    "substitute",
    "substituted",
    "subbed_in",
    "unknown",
  ]),
  card: S.optional(CardType),
});
export type MatchLineupPlayer = typeof MatchLineupPlayer.Type;

/** Normalized match lineup for UI consumption */
export const MatchLineup = S.Struct({
  home: S.Array(MatchLineupPlayer),
  away: S.Array(MatchLineupPlayer),
});
export type MatchLineup = typeof MatchLineup.Type;

/**
 * Event type for match events.
 *
 * `second_yellow` is distinct from `red_card`: a second yellow card during
 * a match still ends in a red, but reads differently to a fan and ships a
 * distinct stacked-card glyph in the UI. The BFF maps PSD's
 * `subtype: "double_yellow"` to this value; a direct red still maps to
 * `red_card`.
 */
export const MatchEventType = S.Literals([
  "goal",
  "yellow_card",
  "second_yellow",
  "red_card",
  "substitution",
]);
export type MatchEventType = S.Schema.Type<typeof MatchEventType>;

/** Normalized match event for UI consumption */
export const MatchEvent = S.Struct({
  id: S.Finite,
  type: MatchEventType,
  minute: S.Finite,
  team: S.Literals(["home", "away"]),
  player: S.optional(S.String),
  playerIn: S.optional(S.String),
  playerOut: S.optional(S.String),
  isPenalty: S.optional(S.Boolean),
  isOwnGoal: S.optional(S.Boolean),
});
export type MatchEvent = typeof MatchEvent.Type;

/** Normalized match detail (extended Match with lineup and events) */
export const MatchDetail = S.Struct({
  ...BaseMatchFields,
  lineup: S.optional(MatchLineup),
  events: S.optional(S.Array(MatchEvent)),
  hasReport: S.Boolean,
});
export type MatchDetail = typeof MatchDetail.Type;
