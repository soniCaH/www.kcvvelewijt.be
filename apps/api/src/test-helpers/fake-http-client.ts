/**
 * A fake `HttpClient` for a service test (#3980, spec #3965 seam 3). The real
 * service code runs; only the network is fake. No test replaces the global
 * `fetch`.
 *
 * The test gives one function from a request URL to an answer:
 *
 * - a web `Response` (or a promise of one): `Response.json(rows)`,
 *   `new Response("", { status: 503 })`;
 * - `"hang"`: PSD never answers, so the client's timeout fires (drive it with
 *   `TestClock`);
 * - a thrown error or a rejected promise: the call never reached the server.
 *
 * A body that stalls is a `Response` over a stream that never closes:
 * `new Response(new ReadableStream())`.
 *
 * `calls` lists every request URL that reached the transport, in order,
 * `requests` the requests themselves (method, headers) and `signals` the abort
 * signal of each: it is aborted once the caller's scope closes or the call is
 * interrupted. A call
 * that fails before it (a missing credential) is not in it, so an empty
 * `calls` does not prove the service never tried.
 */
import { Effect, Layer } from "effect";
import {
  HttpClient,
  HttpClientError,
  HttpClientResponse,
  type HttpClientRequest,
} from "effect/http";

export type FakeAnswer = Response | "hang";

export const fakeHttpClient = (
  answer: (url: URL) => FakeAnswer | Promise<FakeAnswer>,
) => {
  const calls: URL[] = [];
  const requests: HttpClientRequest.HttpClientRequest[] = [];
  const signals: AbortSignal[] = [];
  const client = HttpClient.make((request, url, signal) => {
    calls.push(url);
    requests.push(request);
    signals.push(signal);
    return Effect.tryPromise({
      try: async () => answer(url),
      catch: (cause) =>
        new HttpClientError.HttpClientError({
          reason: new HttpClientError.TransportError({ request, cause }),
        }),
    }).pipe(
      Effect.flatMap((reply) =>
        reply === "hang"
          ? Effect.never
          : Effect.succeed(HttpClientResponse.fromWeb(request, reply)),
      ),
    );
  });
  return {
    layer: Layer.succeed(HttpClient.HttpClient, client),
    calls,
    requests,
    signals,
  };
};
