import { Schema as S } from "effect";

export const PlayerTeamStats = S.Struct({
  team: S.String,
  gamesPlayed: S.Finite,
  gamesWon: S.Finite,
  gamesEqual: S.Finite,
  gamesLost: S.Finite,
  goals: S.Finite,
  assists: S.Finite,
  yellowCards: S.Finite,
  redCards: S.Finite,
  minutes: S.Finite,
});
export type PlayerTeamStats = typeof PlayerTeamStats.Type;

export const PlayerSeasonStats = S.Struct({
  memberId: S.Finite,
  teams: S.Array(PlayerTeamStats),
});
export type PlayerSeasonStats = typeof PlayerSeasonStats.Type;
