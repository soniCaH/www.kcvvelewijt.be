import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import { PathId } from "../schemas/common";
import { RankingTableArray } from "../schemas/ranking";
import {
  HttpServiceUnavailable,
  HttpBadGateway,
  HttpNotFound,
} from "../schemas/http-errors";

export class RankingApi extends HttpApiGroup.make("ranking").add(
  HttpApiEndpoint.get("getRanking", "/ranking/:teamId", {
    params: { teamId: PathId },
    success: RankingTableArray,
    error: [HttpServiceUnavailable, HttpBadGateway, HttpNotFound],
  }),
) {}
