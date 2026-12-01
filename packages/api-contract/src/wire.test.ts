import { describe, it, expect } from "vitest";
import { Arbitrary, Effect, Schema as S } from "effect";
import { HttpApi } from "effect/http-api";
import * as Contract from "./index";
import { PsdApi } from "./api";

/**
 * SPIKE #3942 — the BFF seam test (#3144) ported to Effect 4.
 *
 * Ported: the round trip (`encode → JSON → decode`) over every endpoint
 * schema and every exported schema, and the path-id rejection.
 *
 * NOT ported: the `bareNumbers` AST walk ("no schema sends a number JSON
 * cannot carry") and its three "a wire-shape change fails the layer" cases.
 * The v4 AST is a different model (`Objects`/`Arrays`/`Number` nodes with
 * `checks` and `encoding` chains, no `Refinement`/`Transformation` nodes), so
 * that walk is a rewrite, not a rename.
 */
type AnySchema = S.Top;

// v4: `S.toCodecJson` is the codec HttpApi itself puts on the wire.
const toWire = (schema: AnySchema, value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(S.encodeUnknownSync(S.toCodecJson(schema) as never)(value)),
  );

const roundTrip = (schema: AnySchema, value: unknown) => {
  const wire = toWire(schema, value);
  const decoded = S.decodeUnknownSync(S.toCodecJson(schema) as never)(wire);
  expect(toWire(schema, decoded)).toEqual(wire);
};

// v4: `FastCheck.assert`/`property` are gone; `Arbitrary.sampleEffect` hands
// back plain values.
const assertRoundTrips = async (schema: AnySchema) => {
  const values = await Effect.runPromise(
    Arbitrary.sampleEffect(Arbitrary.schema(schema as never), { size: 100 }),
  );
  for (const value of values) roundTrip(schema, value);
};

const producerSends: Array<[string, AnySchema]> = [];
const consumerSends: Array<[string, AnySchema]> = [];
HttpApi.reflect(PsdApi, {
  onGroup() {},
  onEndpoint({ endpoint, successes, errors }) {
    // v4: `endpoint.name` is the JS class name; the endpoint's name is
    // `identifier`.
    const name = endpoint.identifier;
    for (const [status, schemas] of [...successes, ...errors])
      for (const schema of schemas)
        producerSends.push([`${name} ${status}`, schema]);
    for (const { schemas } of endpoint.payload.values())
      for (const schema of schemas)
        consumerSends.push([`${name} payload`, schema]);
    if (endpoint.params)
      consumerSends.push([`${name} params`, endpoint.params]);
    if (endpoint.query) consumerSends.push([`${name} query`, endpoint.query]);
  },
});

const onEndpoint = new Set(
  [...producerSends, ...consumerSends].map(([, s]) => s.ast),
);
const exported = (
  Object.entries(Contract).filter(([, value]) => S.isSchema(value)) as Array<
    [string, AnySchema]
  >
).filter(([, schema]) => !onEndpoint.has(schema.ast));

describe("the BFF wire round-trips every api-contract schema", () => {
  it("reads every endpoint off the API", () => {
    expect(producerSends.length).toBeGreaterThan(30);
    expect(consumerSends.length).toBeGreaterThan(8);
  });

  it.each(producerSends)(
    "producer encodes, consumer decodes: %s",
    (_, schema) => assertRoundTrips(schema),
  );

  it.each(consumerSends)(
    "consumer encodes, producer decodes: %s",
    (_, schema) => assertRoundTrips(schema),
  );

  it.each(exported)("exported schema: %s", (_, schema) =>
    assertRoundTrips(schema),
  );
});

const pathIds: Array<[string, Array<string>]> = [
  ["getMatchesByTeam", ["teamId"]],
  ["getMatchDetail", ["matchId"]],
  ["getPlayerStats", ["memberId"]],
  ["getOpponentHistory", ["teamId", "clubId"]],
  ["getRanking", ["teamId"]],
];

describe("the producer rejects a path id that is not a whole number", () => {
  it.each(
    pathIds.flatMap(([endpoint, ids]) =>
      ids.flatMap((id) =>
        // SPIKE: "" and " " are new cases — v4 `NumberFromString` reads a
        // blank as 0.
        ["1.5", "NaN", "Infinity", "abc", "", " "].map(
          (bad) => [endpoint, id, bad, ids] as const,
        ),
      ),
    ),
  )("%s %s = %j", (endpoint, id, bad, ids) => {
    const path = consumerSends.find(([name]) => name === `${endpoint} params`);
    expect(path).toBeDefined();
    const input = Object.fromEntries(ids.map((k) => [k, k === id ? bad : "1"]));
    expect(() => S.decodeUnknownSync(path![1] as never)(input)).toThrow();
  });
});
