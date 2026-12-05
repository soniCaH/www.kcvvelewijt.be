import { Result, Schema as S, Struct } from "effect";
import { HttpBadRequest } from "@kcvv/api-contract";

/**
 * What a refused form POST carries: `error` (authored Dutch copy) and, on a 400,
 * the per-field messages. The BFF declares it as `HttpBadRequest` (`HttpServiceUnavailable`
 * is its `error` alone); the Next proxy (`lib/server/form-proxy.ts`) forwards it, and
 * answers `{ ok: false, error }` itself when the BFF is unreachable. Built from the
 * contract's own fields so a change there reaches the forms. `_tag` is the BFF's
 * wire discriminator, not something a form reads. `error` is optional here: a 400
 * with `fields` alone still shows its field messages, under the form's generic copy.
 */
const FormRefusal = S.Struct({
  ...HttpBadRequest.fields,
  error: S.optional(S.String),
}).mapFields(Struct.omit(["_tag"]));

const decodeRefusal = S.decodeUnknownResult(FormRefusal);

/**
 * Decodes a form POST's parsed body (`await response.json().catch(() => null)`)
 * against the endpoint's success schema and the declared refusal. Each half is
 * `undefined` when the body does not match it, so a body that matches neither
 * reads as the generic error the forms already show. Never throws.
 */
export const makeFormBodyDecoder = <A, I>(success: S.Codec<A, I>) => {
  const decodeSuccess = S.decodeUnknownResult(success);
  return (body: unknown) => ({
    success: Result.getOrUndefined(decodeSuccess(body)),
    refusal: Result.getOrUndefined(decodeRefusal(body)),
  });
};
