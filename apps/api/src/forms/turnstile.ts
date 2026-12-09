import { Duration, Effect, Option, Redacted, Schema as S } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import {
  allowMissingFormSecrets,
  turnstileSecret,
  dieOnConfigError,
} from "../config";

const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

const SITEVERIFY_TIMEOUT = Duration.seconds(5);

const decodeSiteverify = S.decodeUnknownOption(
  S.Struct({ success: S.Boolean }),
);

/**
 * Verify a Cloudflare Turnstile token server-side. Fails closed (#3464).
 *
 * - No secret configured → reject and log an error. Only the local dev flag
 *   `ALLOW_MISSING_FORM_SECRETS === "true"` skips verification (warning).
 * - `success: true` from Cloudflare → pass; `success: false` → reject.
 * - Non-2xx, non-JSON body, network error or timeout → reject and log an error.
 *   The form keeps a local draft (#3299), so a visitor loses nothing by
 *   retrying; failing open let spam through (and made Resend mail made-up
 *   addresses) during a Cloudflare outage. The honeypot is checked first.
 */
export const verifyTurnstile = Effect.fn("verifyTurnstile")(function* (
  token: string,
) {
  const secret = yield* turnstileSecret.pipe(dieOnConfigError);
  if (!secret) {
    if (yield* allowMissingFormSecrets.pipe(dieOnConfigError)) {
      yield* Effect.logWarning(
        "[turnstile] TURNSTILE_SECRET not set — skipping verification (ALLOW_MISSING_FORM_SECRETS)",
      );
      return true;
    }
    yield* Effect.logError(
      "[turnstile] TURNSTILE_SECRET not set — rejecting submission",
    );
    return false;
  }

  const http = yield* HttpClient.HttpClient;
  return yield* HttpClientRequest.post(SITEVERIFY_URL).pipe(
    HttpClientRequest.bodyJsonUnsafe({
      secret: Redacted.value(secret),
      response: token,
    }),
    http.execute,
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap((response) => response.json),
    Effect.flatMap((body) => {
      const data = decodeSiteverify(body);
      return Option.isNone(data)
        ? Effect.fail("siteverify body has no boolean success")
        : Effect.succeed(data.value.success);
    }),
    Effect.timeout(SITEVERIFY_TIMEOUT),
    Effect.catch((cause) =>
      Effect.as(
        Effect.logError(
          `[turnstile] verification call failed, rejecting: ${String(cause)}`,
        ),
        false,
      ),
    ),
  );
});
