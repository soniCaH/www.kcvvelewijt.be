import { Effect, Schema as S } from "effect";

/**
 * Hands a handler's answer to the server as the instance the contract names.
 *
 * Effect 4 puts an answer on the wire by encoding it with the endpoint's
 * success schema, and an `S.Class` schema accepts only an instance of the
 * class. The PSD transforms and the handlers build plain objects, so on a cold
 * cache (nothing in KV to decode into an instance) every read ended in a 500.
 * Decoding the plain object through the same schema builds the instance; a
 * value that does not fit the contract is a defect, as the failed encode was.
 *
 * Goes away with the move of the contract to `S.Struct` (#3978), where a plain
 * object is a valid answer.
 */
export const asContractInstance =
  <A, I>(schema: S.Codec<A, I>) =>
  <E, R>(self: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    Effect.flatMap(self, (value) =>
      S.decodeUnknownEffect(schema)(value).pipe(Effect.orDie),
    );
