import { Schema as S } from "effect";
import { Match } from "./match";

/** Summary of all historical matches against a specific opponent */
export const OpponentSummary = S.Struct({
  wins: S.Finite,
  draws: S.Finite,
  losses: S.Finite,
  goalsFor: S.Finite,
  goalsAgainst: S.Finite,
});
export type OpponentSummary = typeof OpponentSummary.Type;

/** Opponent club info */
export const OpponentInfo = S.Struct({
  id: S.Finite,
  name: S.String,
  logo: S.optional(S.String),
});
export type OpponentInfo = typeof OpponentInfo.Type;

/** Full opponent history response */
export const OpponentHistory = S.Struct({
  opponent: OpponentInfo,
  summary: OpponentSummary,
  matches: S.Array(Match),
});
export type OpponentHistory = typeof OpponentHistory.Type;
