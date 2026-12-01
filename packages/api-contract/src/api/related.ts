import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import { Schema as S } from "effect";
import { RelatedItem } from "../schemas/related";
import { HttpServiceUnavailable } from "../schemas/http-errors";

export class RelatedApi extends HttpApiGroup.make("related").add(
  HttpApiEndpoint.get("getRelated", "/related", {
    query: {
      // A Sanity document id. Anything else is a 400 before any
      // Vectorize or KV work (#3468).
      id: S.String.pipe(S.check(S.isPattern(/^[A-Za-z0-9._-]{1,128}$/))),
      limit: S.optional(
        S.NumberFromString.pipe(
          S.check(S.isInt()),
          S.check(S.isBetween({ minimum: 1, maximum: 5 })),
        ),
      ),
    },
    success: S.Array(RelatedItem),
    error: HttpServiceUnavailable,
  }),
) {}
