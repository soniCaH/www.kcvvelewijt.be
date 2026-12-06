import { Schema as S } from "effect";

/** The five membership roles a public applicant can pick. */
export const MembershipRole = S.Literals([
  "speler",
  "jeugdspeler",
  "vrijwilliger",
  "trainer",
  "scheidsrechter",
]);
export type MembershipRole = S.Schema.Type<typeof MembershipRole>;

/** Roles that must acknowledge the medical-certificate requirement. */
export const MEDICAL_CERT_ROLES: ReadonlyArray<MembershipRole> = [
  "speler",
  "jeugdspeler",
];

/**
 * Age in whole years on `on` for a `YYYY-MM-DD` birth date.
 *
 * UTC getters only: the browser and the BFF must agree on the day, whatever
 * the visitor's timezone is. Shared so there is one copy of the arithmetic.
 */
export const ageOn = (birthDate: string, on: Date): number => {
  const parts = birthDate.split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  const monthDiff = on.getUTCMonth() + 1 - month;
  const birthdayPending =
    monthDiff < 0 || (monthDiff === 0 && on.getUTCDate() < day);
  return on.getUTCFullYear() - year - (birthdayPending ? 1 : 0);
};

export const isMinorOn = (birthDate: string, on: Date): boolean => {
  return ageOn(birthDate, on) < 18;
};

/** Oldest plausible applicant, in whole years. */
const MAX_APPLICANT_AGE = 100;

/** Shown by both the form and the BFF when the birth date is not plausible. */
export const INVALID_BIRTH_DATE_MESSAGE = "Vul een geldige geboortedatum in.";

/**
 * A real calendar date, not in the future, at most 100 years old. Catches a
 * mistyped year (`0010-05-01` would otherwise read as an adult).
 */
export const isPlausibleBirthDate = (birthDate: string, now: Date): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return false;
  const [y = NaN, m = NaN, d = NaN] = birthDate.split("-").map(Number);
  // Not `Date.UTC(y, …)`: it maps years 0-99 to 1900-1999.
  const date = new Date(0);
  date.setUTCFullYear(y, m - 1, d);
  if (
    date.getUTCFullYear() !== y ||
    date.getUTCMonth() + 1 !== m ||
    date.getUTCDate() !== d
  ) {
    return false;
  }
  const age = ageOn(birthDate, now);
  return age >= 0 && age <= MAX_APPLICANT_AGE;
};

export const MembershipGender = S.Literals(["m", "f", "x"]);
export type MembershipGender = S.Schema.Type<typeof MembershipGender>;

/** Permissive single-line email check — full RFC validation is not worth it. */
export const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export const EmailAddress = S.Trim.pipe(
  S.check(S.isMinLength(1)),
  S.check(S.isPattern(EMAIL_PATTERN)),
);

/**
 * Public membership-intake payload. Shape/type rules live here (a decode
 * failure → automatic 400). Cross-field rules that depend on `birthDate`
 * (minor → parent fields, player → medical cert) are enforced server-side in
 * the BFF handler, which recomputes the minor flag on the submit date.
 */
export const MembershipRequest = S.Struct({
  role: MembershipRole,
  firstName: S.Trim.pipe(
    S.check(S.isMinLength(1)),
    S.check(S.isMaxLength(100)),
  ),
  lastName: S.Trim.pipe(S.check(S.isMinLength(1)), S.check(S.isMaxLength(100))),
  /** Full date `YYYY-MM-DD` — needed to compute the minor flag. */
  birthDate: S.String.pipe(S.check(S.isPattern(/^\d{4}-\d{2}-\d{2}$/))),
  /** Optional at the interest stage — absent means "not given". */
  gender: S.optional(MembershipGender),
  /** City only — no street, no postal code. Optional; absent means "not given". */
  municipality: S.optional(
    S.Trim.pipe(S.check(S.isMinLength(1)), S.check(S.isMaxLength(100))),
  ),
  email: EmailAddress,
  priorClub: S.optional(S.Trim.pipe(S.check(S.isMaxLength(200)))),
  /** Free remark for the club — longer than 1000 is a 400, never a silent cut. */
  remark: S.optional(S.Trim.pipe(S.check(S.isMaxLength(1000)))),
  /** Parent/guardian email — required server-side only when the applicant is a minor. */
  parentEmail: S.optional(EmailAddress),
  parentalConsent: S.optional(S.Boolean),
  /** Medical-cert acknowledgment — required server-side only for player roles. */
  medicalCertAcknowledged: S.optional(S.Boolean),
  /** Privacy statement must be accepted — a literal `true` rejects anything else at decode. */
  privacyAccepted: S.Literal(true),
  /** Cloudflare Turnstile token, verified server-side. */
  turnstileToken: S.String,
  /** Honeypot — bots fill it, humans never see it. Non-empty → silently dropped. */
  company: S.optional(S.String),
});
export type MembershipRequest = typeof MembershipRequest.Type;

export const MembershipResponse = S.Struct({
  ok: S.Boolean,
});
export type MembershipResponse = typeof MembershipResponse.Type;
