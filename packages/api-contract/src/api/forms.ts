import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import {
  DartsSignupRequest,
  DartsSignupResponse,
  DartsSpotsResponse,
} from "../schemas/darts";
import { MembershipRequest, MembershipResponse } from "../schemas/forms";
import { HttpBadRequest, HttpServiceUnavailable } from "../schemas/http-errors";

export class FormsApi extends HttpApiGroup.make("forms")
  .add(
    HttpApiEndpoint.post("membershipForm", "/forms/membership", {
      payload: MembershipRequest,
      success: MembershipResponse,
      error: [HttpBadRequest, HttpServiceUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.post("dartsSignup", "/forms/darts", {
      payload: DartsSignupRequest,
      success: DartsSignupResponse,
      error: [HttpBadRequest, HttpServiceUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.get("dartsSpots", "/forms/darts/spots", {
      success: DartsSpotsResponse,
      error: HttpServiceUnavailable,
    }),
  ) {}
