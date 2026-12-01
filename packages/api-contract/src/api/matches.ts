import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import { PathId } from "../schemas/common";
import { MatchDetail, MatchesArray } from "../schemas/match";
import { PlayerSeasonStats } from "../schemas/player-stats";
import {
  HttpServiceUnavailable,
  HttpBadGateway,
  HttpNotFound,
} from "../schemas/http-errors";

export class MatchesApi extends HttpApiGroup.make("matches")
  .add(
    HttpApiEndpoint.get("getMatchesByTeam", "/matches/:teamId", {
      params: { teamId: PathId },
      success: MatchesArray,
      error: [HttpServiceUnavailable, HttpBadGateway, HttpNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.get("getNextMatches", "/matches/next", {
      success: MatchesArray,
      error: [HttpServiceUnavailable, HttpBadGateway, HttpNotFound],
    }),
  )
  .add(
    // Matches with kickoff in a window around now ([start of today, now + 7d],
    // Brussels) — includes already-started/finished matches, unlike
    // getNextMatches. Powers the matchday-aware /share autocomplete.
    HttpApiEndpoint.get("getMatchesWindow", "/matches/window", {
      success: MatchesArray,
      error: [HttpServiceUnavailable, HttpBadGateway, HttpNotFound],
    }),
  )
  .add(
    // Every coming match of every visible team, from the start of today
    // (Brussels) to the end of the season. Powers the Studio's Matchbal
    // picker (#3920), through the web's public /api/matches/upcoming.
    HttpApiEndpoint.get("getUpcomingMatches", "/matches/upcoming", {
      success: MatchesArray,
      error: [HttpServiceUnavailable, HttpBadGateway, HttpNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.get("getMatchDetail", "/match/:matchId/detail", {
      params: { matchId: PathId },
      success: MatchDetail,
      error: [HttpServiceUnavailable, HttpBadGateway, HttpNotFound],
    }),
  )
  .add(
    HttpApiEndpoint.get("getPlayerStats", "/statistics/player/:memberId", {
      params: { memberId: PathId },
      success: PlayerSeasonStats,
      error: [HttpServiceUnavailable, HttpBadGateway, HttpNotFound],
    }),
  ) {}
