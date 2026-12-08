import { Schema as S } from "effect";

// The PSD errors. Both PSD services raise them (`service.ts` and the sync's
// `psd-team-client.ts`, through `http-client.ts`), so they live in this
// folder's errors file (#3943 rule 6). The tags are what the handlers match on.

export class UpstreamUnavailableError extends S.TaggedError<UpstreamUnavailableError>()(
  "UpstreamUnavailable",
  {
    message: S.String,
    status: S.optional(S.Number),
    cause: S.optional(S.Defect()),
  },
) {}

export class UpstreamClientError extends S.TaggedError<UpstreamClientError>()(
  "UpstreamClient",
  {
    message: S.String,
    status: S.Number,
    url: S.String,
  },
) {}

export class UpstreamDecodeError extends S.TaggedError<UpstreamDecodeError>()(
  "UpstreamDecode",
  {
    message: S.String,
    cause: S.optional(S.Defect()),
  },
) {}

export class ResourceNotFoundError extends S.TaggedError<ResourceNotFoundError>()(
  "ResourceNotFound",
  {
    message: S.String,
    resourceType: S.String,
    resourceId: S.Union([S.String, S.Number]),
  },
) {}

export type BffError =
  | UpstreamUnavailableError
  | UpstreamClientError
  | UpstreamDecodeError
  | ResourceNotFoundError;

/** Stale-serve predicate for TypedKvCache: serve stale on transient errors only */
export const shouldServeStale = (error: BffError): boolean =>
  error._tag === "UpstreamUnavailable";
