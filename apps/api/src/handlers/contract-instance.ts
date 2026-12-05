import { Effect, Schema as S } from "effect";

/**
 * Hands a handler's answer to the server as the instance the contract names:
 * the server encodes with the success schema, and an `S.Class` accepts only an
 * instance, while the transforms and handlers build plain objects (a warm cache
 * decodes into instances and hides it). A value off the contract is a defect.
 * One extra schema decode per response; goes away with #3978 (`S.Struct`).
 */
export const asContractInstance =
  <A, I>(schema: S.Codec<A, I>) =>
  <E, R>(self: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    Effect.flatMap(self, (value) =>
      S.decodeUnknownEffect(schema)(value).pipe(Effect.orDie),
    );
