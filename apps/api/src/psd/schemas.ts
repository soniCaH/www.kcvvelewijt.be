/**
 * Raw PSD API schemas — BFF implementation details only.
 * Normalized types (Match, MatchDetail, etc.) come from @kcvv/api-contract.
 */
import { Schema as S } from "effect";
import { gameDateString, isValidDateString } from "./date-string";

export class PsdClub extends S.Class<PsdClub>("PsdClub")({
  id: S.Number,
  name: S.String,
  logo: S.optional(S.NullOr(S.String)),
  abbreviation: S.optional(S.NullOr(S.String)),
  logoSmall: S.optional(S.NullOr(S.String)),
  version: S.optional(S.NullOr(S.Number)),
}) {}

class PsdRankingClub extends S.Class<PsdRankingClub>("PsdRankingClub")({
  id: S.Number,
  localName: S.NullOr(S.String),
  name: S.NullOr(S.String),
}) {}

class PsdRankingTeam extends S.Class<PsdRankingTeam>("PsdRankingTeam")({
  id: S.Number,
  club: PsdRankingClub,
}) {}

export class PsdRankingEntry extends S.Class<PsdRankingEntry>(
  "PsdRankingEntry",
)({
  id: S.Number,
  rank: S.Number,
  matchesPlayed: S.Number,
  wins: S.Number,
  draws: S.Number,
  losses: S.Number,
  goalsScored: S.Number,
  goalsConceded: S.Number,
  points: S.Number,
  team: PsdRankingTeam,
}) {}

export class PsdRankingCompetition extends S.Class<PsdRankingCompetition>(
  "PsdRankingCompetition",
)({
  id: S.Number,
  name: S.String,
  type: S.String,
  teams: S.Array(S.Unknown),
}) {}

export const PsdRankingArray = S.Array(PsdRankingCompetition);

class PsdEventAction extends S.Class<PsdEventAction>("PsdEventAction")({
  type: S.String,
  subtype: S.optional(S.NullOr(S.String)),
  sortOrder: S.optional(S.Number),
  icon: S.optional(S.NullOr(S.String)),
  id: S.optional(S.Number),
}) {}

export class PsdMatchEvent extends S.Class<PsdMatchEvent>("PsdMatchEvent")({
  action: PsdEventAction,
  minute: S.optional(S.NullOr(S.Number)),
  playerId: S.optional(S.NullOr(S.Number)),
  playerName: S.optional(S.NullOr(S.String)),
  clubId: S.optional(S.NullOr(S.Number)),
  goalsHome: S.optional(S.NullOr(S.Number)),
  goalsAway: S.optional(S.NullOr(S.Number)),
}) {}

export class PsdLineupPlayer extends S.Class<PsdLineupPlayer>(
  "PsdLineupPlayer",
)({
  number: S.optional(S.NullOr(S.Number)),
  playerName: S.String,
  minutesPlayed: S.optional(S.NullOr(S.Number)),
  captain: S.optional(S.Boolean),
  playerId: S.optional(S.NullOr(S.Number)),
  status: S.optional(S.String),
  changed: S.optional(S.Boolean),
}) {}

export class PsdLineup extends S.Class<PsdLineup>("PsdLineup")({
  home: S.Array(S.Unknown),
  away: S.Array(S.Unknown),
}) {}

export class PsdCompetitionType extends S.Class<PsdCompetitionType>(
  "PsdCompetitionType",
)({
  id: S.Number,
  name: S.optional(S.NullOr(S.String)),
  type: S.String, // "LEAGUE", "CUP", "FRIENDLY", etc.
}) {}

// ─── /competitions (specific competition names) ─────────────────────────────
// The games-list endpoint returns competitionType with a null `name` for cups,
// so the specific name ("Beker van Brabant", "Croky Cup") is only resolvable
// via /competitions, where it lives in localized `labelTranslations` keyed by
// the same competition id. (The match-detail endpoint already inlines the
// resolved string, so this lookup is only needed for the list path.)

export class PsdCompetitionLabelTranslation extends S.Class<PsdCompetitionLabelTranslation>(
  "PsdCompetitionLabelTranslation",
)({
  language: S.String, // "nl", "vls", "fr", "en", …
  value: S.String,
}) {}

export class PsdCompetition extends S.Class<PsdCompetition>("PsdCompetition")({
  id: S.Number,
  type: S.optional(S.NullOr(S.String)),
  name: S.optional(S.NullOr(S.String)),
  labelTranslations: S.optional(
    S.NullOr(S.Array(PsdCompetitionLabelTranslation)),
  ),
}) {}

export const PsdCompetitionsSchema = S.Array(PsdCompetition);

class PsdMatchDetailGeneral extends S.Class<PsdMatchDetailGeneral>(
  "PsdMatchDetailGeneral",
)({
  id: S.Number,
  date: S.String.check(
    S.makeFilter((date) => isValidDateString(date) || "an invalid date"),
  ),
  time: S.optional(S.String),
  homeClub: PsdClub,
  awayClub: PsdClub,
  goalsHomeTeam: S.NullOr(S.Number),
  goalsAwayTeam: S.NullOr(S.Number),
  homeTeamId: S.optional(S.NullOr(S.Number)),
  awayTeamId: S.optional(S.NullOr(S.Number)),
  // PSD returns either an object {id,name,type} or a plain string for match detail
  competitionType: S.optional(
    S.NullOr(S.Union([PsdCompetitionType, S.String])),
  ),
  viewGameReport: S.NullOr(S.Boolean),
  status: S.Number,
  cancelled: S.optional(S.NullOr(S.Boolean)),
}) {}

export class PsdMatchDetailResponse extends S.Class<PsdMatchDetailResponse>(
  "PsdMatchDetailResponse",
)({
  general: PsdMatchDetailGeneral,
  lineup: S.optional(S.NullOr(PsdLineup)),
  substitutes: S.optional(S.NullOr(PsdLineup)),
  events: S.optional(S.NullOr(S.Array(S.Unknown))),
}) {}

export class PsdSeason extends S.Class<PsdSeason>("PsdSeason")({
  id: S.Number,
  name: S.String,
  start: S.String, // ISO date string
  end: S.String, // ISO date string
}) {}

export const PsdSeasonsSchema = S.Array(PsdSeason);

// ─── Shared game fields ─────────────────────────────────────────────────────
// Field names differ from the retired Lambda API these shapes replaced:
//  - competitionType is an object (not a string)
//  - homeTeam/awayTeam are short team-designation codes for each side. The
//    queried club's own side is its numeric team id ("1", "2", "21"); the
//    opponent's side is an alpha designation ("A", "B", "U21", "U23"). These
//    are NOT club ids — use homeClub/awayClub for ids. See `deriveMatchTeamLabel`.
//  - time is a separate field ("HH:MM"); date has "00:00" as its time component
//  - no timestamp, no viewGameReport (use reportGeneral)

const PsdGameBaseFields = {
  id: S.Number,
  status: S.Number,
  date: S.String, // "YYYY-MM-DD 00:00"
  time: S.optional(S.NullOr(S.String)), // "HH:MM" actual kickoff time
  goalsHomeTeam: S.NullOr(S.Number),
  goalsAwayTeam: S.NullOr(S.Number),
  competitionType: S.optional(
    S.NullOr(S.Union([PsdCompetitionType, S.String])),
  ),
  reportGeneral: S.optional(S.NullOr(S.Boolean)),
  teamId: S.optional(S.NullOr(S.Number)),
  // PSD team IDs for home/away — used to compute is_home (team ID != club ID)
  homeTeamId: S.optional(S.NullOr(S.Number)),
  awayTeamId: S.optional(S.NullOr(S.Number)),
  // Per-side team-designation codes ("A"/"B"/"U23" for opponents, the numeric
  // team id for the queried club) — surfaced as MatchTeam.team_label.
  homeTeam: S.optional(S.NullOr(S.String)),
  awayTeam: S.optional(S.NullOr(S.String)),
  // Separate boolean — a game can be cancelled with goals already set (e.g. 0-0)
  cancelled: S.optional(S.NullOr(S.Boolean)),
};

/**
 * Validated game — internal contract.
 * Both clubs guaranteed non-null; safe to use in transforms.
 */
/** A game as PSD lists it, the date text not yet read. */
export const PsdGameRow = S.Struct({
  ...PsdGameBaseFields,
  homeClub: PsdClub,
  awayClub: PsdClub,
});

export class PsdGame extends S.Class<PsdGame>("PsdGame")(
  PsdGameRow.check(
    // A date the transforms cannot read is refused here, so the per-row decode
    // drops that game; `parseDateString` would throw inside the list loop and
    // kill the whole list (#4085). Code that needs a game's status and score
    // but not its date (the match-team index) decodes `PsdGameRow`.
    S.makeFilter(
      (game) =>
        isValidDateString(gameDateString(game)) || "an invalid date or time",
    ),
  ),
) {}

export const PsdMatchListSchema = S.Struct({
  content: S.Array(S.Unknown),
});

// ─── Player statistics (per-player season stats) ────────────────────────────

export class PsdPlayerStatistics extends S.Class<PsdPlayerStatistics>(
  "PsdPlayerStatistics",
)({
  gamesPlayed: S.Number,
  gamesWon: S.Number,
  gamesEqual: S.Number,
  gamesLost: S.Number,
  goals: S.Number,
  assists: S.Number,
  yellowCards: S.Number,
  redCards: S.Number,
  minutes: S.Number,
  team: S.NullOr(S.String),
}) {}

export const PsdPlayerGameStatisticsResponse = S.Struct({
  playerStatistics: S.Array(PsdPlayerStatistics),
});
