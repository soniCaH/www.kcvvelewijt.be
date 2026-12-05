import { Schema as S } from "effect";

export class HttpServiceUnavailable extends S.TaggedError<HttpServiceUnavailable>()(
  "HttpServiceUnavailable",
  { error: S.String },
  { httpApiStatus: 503 },
) {}

export class HttpBadGateway extends S.TaggedError<HttpBadGateway>()(
  "HttpBadGateway",
  { error: S.String },
  { httpApiStatus: 502 },
) {}

export class HttpNotFound extends S.TaggedError<HttpNotFound>()(
  "HttpNotFound",
  { error: S.String },
  { httpApiStatus: 404 },
) {}

export class HttpTooManyRequests extends S.TaggedError<HttpTooManyRequests>()(
  "HttpTooManyRequests",
  { error: S.String },
  { httpApiStatus: 429 },
) {}

export class HttpBadRequest extends S.TaggedError<HttpBadRequest>()(
  "HttpBadRequest",
  {
    error: S.String,
    /** Optional per-field validation messages, keyed by field name. */
    fields: S.optional(S.Record(S.String, S.String)),
  },
  { httpApiStatus: 400 },
) {}
