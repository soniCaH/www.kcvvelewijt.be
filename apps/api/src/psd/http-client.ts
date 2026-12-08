/**
 * The one way to call PSD (#3980). Both PSD services, `PsdService` (the site's
 * reads) and `PsdTeamClientService` (the nightly sync's raw rows), build this
 * client once in their layer and read each answer with `readPsdJson`.
 *
 * The shape is the Effect guide's (`ai-docs/src/50_http-client/10_basics.ts`):
 * middleware on `HttpClient`, not a hand-written fetch. No retry: the gate
 * budget is 5 calls a second for the whole club.
 */
import {
  Cause,
  Duration,
  Effect,
  Option,
  Schema as S,
  type Config,
} from "effect";
import {
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
  type HttpClientError,
} from "effect/http";
import { logConfigError, psdApiRequest } from "../config";
import { PsdGateService } from "./gate";
import {
  ResourceNotFoundError,
  UpstreamClientError,
  UpstreamDecodeError,
  UpstreamUnavailableError,
  type BffError,
} from "./errors";

// A PSD call that has not answered by now is hung, not slow (#3489). One
// limit, from the send to the last byte of the body, as before #3980; it
// starts after the gate token. It stays under the cache's 12 s cap on a whole
// refresh: one hung call fails alone, and the fan-out is only partial.
const PSD_CALL_TIMEOUT = Duration.seconds(8);

// A PSD var that cannot be read is an upstream failure the cache can ride out
// by serving stale, not a defect that skips the stale path (#3880). The log
// names the var.
export const unavailableOnConfigError = <A>(
  read: Effect.Effect<A, Config.ConfigError>,
): Effect.Effect<A, UpstreamUnavailableError> =>
  read.pipe(
    Effect.tapError(logConfigError),
    Effect.mapError(
      (error) =>
        new UpstreamUnavailableError({
          message: `PSD is not configured: ${error}`,
        }),
    ),
  );

/**
 * The PSD client. A request path is relative to `PSD_API_BASE_URL`. Per call,
 * in this order: the credentials are read (a missing one fails naming the var,
 * #3880), then a gate token is taken (R137: ≤ 5 calls a second worldwide; the
 * grant also counts the call, #3490), then PSD gets 8 s to answer and send the
 * whole body. A call that does not reach PSD, does not answer in time, or
 * whose body breaks off, fails as `UpstreamUnavailable`.
 */
export const makePsdHttpClient = Effect.gen(function* () {
  const gate = yield* PsdGateService;
  return (yield* HttpClient.HttpClient).pipe(
    HttpClient.mapRequestEffect((request) =>
      unavailableOnConfigError(psdApiRequest).pipe(
        Effect.map(({ baseUrl, headers }) =>
          request.pipe(
            HttpClientRequest.prependUrl(baseUrl),
            HttpClientRequest.setHeaders(headers),
          ),
        ),
      ),
    ),
    HttpClient.mapRequestEffect((request) =>
      Effect.as(gate.acquireToken, request),
    ),
    // Response middleware before `timeout` runs inside its limit (Effect's
    // docs), so the body is read here and `readPsdJson` reads it from memory.
    HttpClient.transform((effect) => Effect.tap(effect, readBodyOrCancel)),
    HttpClient.timeout(PSD_CALL_TIMEOUT),
    // PSD is a third-party API: it gets no trace headers, as before #3980.
    HttpClient.transform((effect) =>
      Effect.provideService(effect, HttpClient.TracerPropagationEnabled, false),
    ),
    HttpClient.catchTag("HttpClientError", (error) =>
      Effect.fail(
        new UpstreamUnavailableError({
          message: describeFailure(error),
          cause: error,
        }),
      ),
    ),
  );
});

const describeFailure = (error: HttpClientError.HttpClientError) => {
  const url = error.request.url;
  if (Cause.isTimeoutError(error.reason.cause)) {
    return `PSD did not answer within ${Duration.format(PSD_CALL_TIMEOUT)}: ${url}`;
  }
  if (error.reason._tag === "DecodeError") return `PSD body broke off: ${url}`;
  return `Failed to fetch ${url}`;
};

// A 2xx body is read whole (the response caches it). An error body is
// cancelled: an open stream would hold one of the Worker's 6 connections
// during a 429 or 5xx storm.
const readBodyOrCancel = (response: HttpClientResponse.HttpClientResponse) =>
  response.status >= 200 && response.status < 300
    ? response.arrayBuffer
    : Effect.tryPromise(async () => {
        await Option.getOrUndefined(
          HttpClientResponse.toWeb(response),
        )?.body?.cancel();
      }).pipe(Effect.ignore);

// PSD's not-found signal on some endpoints (match detail, player stats) is an
// HTTP 200 with an empty body, not a 404 (#2911). Opt-in per call: a list
// endpoint could use an empty body for "no rows", and a global rule would turn
// that into a false 404.
export interface EmptyBodyIsNotFound {
  readonly resourceType: string;
  readonly resourceId: string | number;
}

const classifyStatus = (response: HttpClientResponse.HttpClientResponse) => {
  const { status } = response;
  const url = response.request.url;
  if (status === 404) {
    return new ResourceNotFoundError({
      message: `HTTP 404 from ${url}`,
      resourceType: "psd-resource",
      resourceId: url,
    });
  }
  if (status === 429 || status >= 500) {
    return new UpstreamUnavailableError({
      message: `HTTP ${status} from ${url}`,
      status,
    });
  }
  return new UpstreamClientError({
    message: `HTTP ${status} from ${url}`,
    status,
    url,
  });
};

/**
 * Reads one PSD answer of `makePsdHttpClient`, whose body is already in
 * memory: a status that is not 2xx is classified, then the body is parsed and
 * decoded against `schema`.
 */
export const readPsdJson =
  <A, I>(schema: S.Codec<A, I>, emptyBodyIsNotFound?: EmptyBodyIsNotFound) =>
  (
    response: HttpClientResponse.HttpClientResponse,
  ): Effect.Effect<A, BffError> =>
    Effect.gen(function* () {
      if (response.status < 200 || response.status >= 300) {
        return yield* Effect.fail(classifyStatus(response));
      }
      // The client read the body already; a failure here is the network, not
      // bad data, so the cache serves stale. Decode is for JSON and schema.
      const text = yield* response.text.pipe(
        Effect.mapError(
          (cause) =>
            new UpstreamUnavailableError({
              message: `PSD body broke off: ${response.request.url}`,
              cause,
            }),
        ),
      );
      if (emptyBodyIsNotFound && text.trim().length === 0) {
        const { resourceType, resourceId } = emptyBodyIsNotFound;
        return yield* Effect.fail(
          new ResourceNotFoundError({
            message: `PSD returned an empty body for ${resourceType} ${resourceId}`,
            resourceType,
            resourceId,
          }),
        );
      }
      const json = yield* Effect.try({
        try: () => JSON.parse(text) as unknown,
        catch: (cause) =>
          new UpstreamDecodeError({ message: "Failed to parse JSON", cause }),
      });
      return yield* S.decodeUnknownEffect(schema)(json).pipe(
        Effect.mapError(
          (cause) =>
            new UpstreamDecodeError({
              message: "Schema validation failed",
              cause,
            }),
        ),
      );
    });
