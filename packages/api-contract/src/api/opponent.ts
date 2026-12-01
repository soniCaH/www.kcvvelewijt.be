import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import { PathId } from "../schemas/common";
import { OpponentHistory } from "../schemas/opponent";
import {
  HttpServiceUnavailable,
  HttpBadGateway,
  HttpNotFound,
} from "../schemas/http-errors";

export class OpponentApi extends HttpApiGroup.make("opponent").add(
  HttpApiEndpoint.get(
    "getOpponentHistory",
    "/matches/opponent/:teamId/:clubId",
    {
      params: {
        teamId: PathId,
        clubId: PathId,
      },
      success: OpponentHistory,
      error: [HttpServiceUnavailable, HttpBadGateway, HttpNotFound],
    },
  ),
) {}
