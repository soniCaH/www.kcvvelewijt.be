import { Context, Duration, Effect, Layer, Option, Schema as S } from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import {
  allowMissingFormSecrets,
  resendApiKey,
  dieOnConfigError,
} from "../config";

/**
 * Form-agnostic transactional-email transport over Resend.
 *
 * Deliberately knows nothing about membership (or any specific form): it sends
 * one `{ to, subject, html, text }` message. Future intake forms (VIP-restaurant,
 * stage, sponsorship …) reuse this transport and supply their own template
 * builders — the membership-specific templates live in `forms/membership-emails.ts`.
 */

/** Verified sender — apex `kcvvelewijt.be` (see docs/prd/archive/2026/email-delivery.md). */
const DEFAULT_FROM = "KCVV Elewijt <noreply@kcvvelewijt.be>";

export class EmailDeliveryError extends S.TaggedError<EmailDeliveryError>()(
  "EmailDeliveryError",
  {
    message: S.String,
    cause: S.optional(S.Defect()),
    /** Resend's HTTP status and error `name`, when it answered with an error. */
    resend: S.optional(
      S.Struct({ status: S.Number, code: S.optional(S.String) }),
    ),
  },
) {}

const decodeErrorBody = S.decodeUnknownOption(
  S.fromJsonString(S.Struct({ name: S.String })),
);

/** Resend's error `name` (e.g. `invalid_idempotent_request`) out of an error body. */
const errorName = (body: string): string | undefined =>
  Option.getOrUndefined(
    Option.map(decodeErrorBody(body), (error) => error.name),
  );

export interface EmailMessage {
  readonly to: string | string[];
  readonly subject: string;
  readonly html: string;
  /** Explicit plain-text part — Resend's HTML-derived text glues table cells together. */
  readonly text: string;
  /** Defaults to {@link DEFAULT_FROM}. */
  readonly from?: string;
  readonly replyTo?: string;
  /** Sent as Resend's `Idempotency-Key`: a retry of the same key never mails twice. */
  readonly idempotencyKey?: string;
}

export interface EmailTransportInterface {
  readonly dispatchEmail: (
    msg: EmailMessage,
  ) => Effect.Effect<void, EmailDeliveryError>;
}

// Resend gets 6 s to answer, plus 2 s to send the body of an error answer: at
// most 8 s in all, with the status kept when only the body stalls.
const RESEND_TIMEOUT = Duration.seconds(6);
const ERROR_BODY_TIMEOUT = Duration.seconds(2);

export class EmailTransportService extends Context.Service<
  EmailTransportService,
  EmailTransportInterface
>()("@kcvv/api/EmailTransportService") {
  static readonly layerWithoutDependencies = Layer.effect(
    EmailTransportService,
    Effect.gen(function* () {
      const http = yield* HttpClient.HttpClient;

      const dispatchEmail = Effect.fn("EmailTransportService.dispatchEmail")(
        function* (msg: EmailMessage) {
          const apiKey = yield* resendApiKey.pipe(dieOnConfigError);
          if (!apiKey) {
            // Fail closed: a missing key in a deployed worker must be loud,
            // not a silent "success". Only the local dev flag may skip (#3464).
            if (yield* allowMissingFormSecrets.pipe(dieOnConfigError)) {
              yield* Effect.logWarning(
                "[email] RESEND_API_KEY not set — skipping dispatch (ALLOW_MISSING_FORM_SECRETS)",
              );
              return;
            }
            yield* Effect.logError(
              "[email] RESEND_API_KEY not set — cannot dispatch",
            );
            return yield* new EmailDeliveryError({
              message: "RESEND_API_KEY not set",
            });
          }

          const request = HttpClientRequest.post(
            "https://api.resend.com/emails",
          ).pipe(
            HttpClientRequest.bearerToken(apiKey),
            HttpClientRequest.setHeaders(
              msg.idempotencyKey
                ? { "Idempotency-Key": msg.idempotencyKey }
                : {},
            ),
            HttpClientRequest.bodyJsonUnsafe({
              from: msg.from ?? DEFAULT_FROM,
              to: Array.isArray(msg.to) ? msg.to : [msg.to],
              subject: msg.subject,
              html: msg.html,
              text: msg.text,
              ...(msg.replyTo ? { reply_to: msg.replyTo } : {}),
            }),
          );

          // The request is scoped to the dispatch: when it returns, the
          // response is released, so a 2xx whose body stalls keeps no
          // connection open.
          const { status, body } = yield* Effect.gen(function* () {
            const response = yield* HttpClient.withScope(http)
              .execute(request)
              .pipe(Effect.timeout(RESEND_TIMEOUT));
            // A 2xx is accepted mail: its body is never read. An error body
            // that stalls past its own 2 s, or breaks off, leaves "" and the
            // status is still reported.
            const ok = response.status >= 200 && response.status < 300;
            const body = ok
              ? ""
              : yield* response.text.pipe(
                  Effect.timeout(ERROR_BODY_TIMEOUT),
                  Effect.orElseSucceed(() => ""),
                );
            return { status: response.status, body };
          }).pipe(
            Effect.scoped,
            // A third-party API: no trace headers, as for PSD.
            Effect.provideService(HttpClient.TracerPropagationEnabled, false),
            Effect.mapError(
              (cause) =>
                new EmailDeliveryError({
                  message: "Resend request failed",
                  cause,
                }),
            ),
          );

          if (status < 200 || status >= 300) {
            return yield* new EmailDeliveryError({
              message: `Resend responded ${status}: ${body}`,
              resend: { status, code: errorName(body) },
            });
          }
        },
      );

      return EmailTransportService.of({ dispatchEmail });
    }),
  );

  static readonly layer = this.layerWithoutDependencies.pipe(
    Layer.provide(FetchHttpClient.layer),
  );

  /** A fixed fake for a test of a caller: it sends nothing. */
  static readonly layerTest = (
    dispatchEmail: EmailTransportInterface["dispatchEmail"] = () => Effect.void,
  ) => Layer.succeed(EmailTransportService, { dispatchEmail });
}
