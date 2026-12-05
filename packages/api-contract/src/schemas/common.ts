import { Schema as S } from "effect";

/**
 * Flexible date schema that accepts both ISO date strings and Date objects.
 * - Decoding: Accepts both string and Date, outputs Date; `""`, `"garbage"` and
 *   `new Date(NaN)` fail instead of decoding to an `Invalid Date`
 * - Encoding: Accepts Date, outputs ISO string
 */
export const DateFromStringOrDate = S.Union([S.DateFromString, S.Date]);

/**
 * A numeric id in a URL path: digits only. Effect 4's `S.NumberFromString`
 * reads `""` and `" "` as 0 and `"1e3"` as 1000, so the digits are checked
 * before the number is read.
 */
export const PathId = S.String.pipe(
  S.check(S.isPattern(/^\d+$/)),
  S.decodeTo(S.NumberFromString),
  S.check(
    S.isInt(),
    S.isBetween({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
  ),
);
