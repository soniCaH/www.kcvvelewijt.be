import { Schema as S } from "effect";
import { EmailAddress } from "./forms";

/** EK Darts takes 24 teams; the 25th signup goes on the wachtlijst (#3812). */
export const DARTS_TEAM_LIMIT = 24;

/**
 * Public EK Darts signup payload (#3812). No player names, no meal
 * pre-order: decided out. Spot vs wachtlijst is decided by the BFF at submit
 * time, never by the caller.
 */
export const DartsSignupRequest = S.Struct({
  teamName: S.Trim.pipe(S.check(S.isMinLength(1)), S.check(S.isMaxLength(100))),
  captainName: S.Trim.pipe(
    S.check(S.isMinLength(1)),
    S.check(S.isMaxLength(100)),
  ),
  captainEmail: EmailAddress,
  captainPhone: S.Trim.pipe(
    S.check(S.isMinLength(1)),
    S.check(S.isMaxLength(30)),
  ),
  /** Free remark — longer than 1000 is a 400, never a silent cut. */
  remark: S.optional(S.Trim.pipe(S.check(S.isMaxLength(1000)))),
  /** "Ik ken het reglement" — a literal `true` rejects anything else at decode. */
  rulesAccepted: S.Literal(true),
  /** "Inschrijving is pas definitief na betaling" — same literal rule. */
  paymentAccepted: S.Literal(true),
  /** Cloudflare Turnstile token, verified server-side. */
  turnstileToken: S.String,
  /** Honeypot — bots fill it, humans never see it. Non-empty → silently dropped. */
  company: S.optional(S.String),
});
export type DartsSignupRequest = typeof DartsSignupRequest.Type;

export const DartsSignupResponse = S.Struct({
  ok: S.Boolean,
  /** True when the team landed on the wachtlijst (spot 25 and later). */
  waitlist: S.Boolean,
});
export type DartsSignupResponse = typeof DartsSignupResponse.Type;

/** Live from Sanity at request time, never stored. */
export const DartsSpotsResponse = S.Struct({
  spotsLeft: S.Finite.pipe(
    S.check(S.isInt()),
    S.check(S.isGreaterThanOrEqualTo(0)),
  ),
});
export type DartsSpotsResponse = typeof DartsSpotsResponse.Type;
