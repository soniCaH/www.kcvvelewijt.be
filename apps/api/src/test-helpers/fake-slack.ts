/**
 * A fake Slack for a test of `postSlack` and of the jobs that call it (#3987,
 * spec #3965 seam 5). The real code runs over a fake `HttpClient`; no test
 * replaces the global `fetch`.
 *
 * `answer(n)` gives the reply to the n-th POST (0-based); the default is
 * Slack's `ok`. `posts` lists each POST that reached the transport: the URL
 * and the `text` it carried; `requests` are the requests themselves, for a
 * test of their headers.
 */
import { Schema as S } from "effect";
import type { HttpClientRequest } from "effect/http";
import { fakeHttpClient, type FakeAnswer } from "./fake-http-client";

const Payload = S.fromJsonString(S.Struct({ text: S.String }));
const decodePayload = S.decodeUnknownSync(Payload);

const bodyText = (request: HttpClientRequest.HttpClientRequest) =>
  request.body._tag === "Uint8Array"
    ? new TextDecoder().decode(request.body.body)
    : "";

export const fakeSlack = (
  answer: (n: number) => FakeAnswer | Promise<FakeAnswer> = () =>
    new Response("ok"),
) => {
  const http = fakeHttpClient(() => answer(http.requests.length - 1));
  return {
    layer: http.layer,
    /** The requests as they reached the transport (method, headers). */
    requests: http.requests,
    get posts() {
      return http.requests.map((request) => ({
        url: request.url,
        text: decodePayload(bodyText(request)).text,
      }));
    },
  };
};
