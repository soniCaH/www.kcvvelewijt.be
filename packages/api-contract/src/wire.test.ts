import { describe, it, expect } from "vitest";
import { Arbitrary, Effect, Schema as S, SchemaAST as AST } from "effect";
import { HttpApi } from "effect/http-api";
import * as Contract from "./index";
import { PsdApi } from "./api";

/**
 * The BFF seam, as a fast test (#3144). A value is encoded by one side, sent
 * through JSON, and decoded by the other — the producer (`apps/api`) sends
 * responses and errors, the consumer (`apps/web`) sends payloads, paths and
 * query params. Both sides use these same schemas, so a value that does not
 * survive `encode → JSON → decode` is a page that breaks. Red means the wire
 * is wrong.
 *
 * The wire codec is `S.toCodecJson`, the one HttpApi itself puts on the wire.
 * Paths and query params travel as URL strings, not JSON. Their encoded side
 * is a record of strings, which JSON leaves as it is, so for them this checks
 * `decode(encode(x))` only — not URL escaping.
 */
type AnySchema = S.Top;

const toWire = (schema: AnySchema, value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(S.encodeUnknownSync(S.toCodecJson(schema) as never)(value)),
  );

// The receiving side must decode what arrived, and sending it on again must
// give the same wire. Compared on the wire, not with `toEqual` on the value:
// JSON sends `-0` as `0`, and the contract treats those as the same number.
const roundTrip = (schema: AnySchema, value: unknown) => {
  const wire = toWire(schema, value);
  const decoded = S.decodeUnknownSync(S.toCodecJson(schema) as never)(wire);
  expect(toWire(schema, decoded)).toEqual(wire);
};

const assertRoundTrips = async (schema: AnySchema) => {
  const values = await Effect.runPromise(
    Arbitrary.sampleEffect(Arbitrary.schema(schema as never), { size: 100 }),
  );
  for (const value of values) roundTrip(schema, value);
};

/**
 * Every place the encoded side holds a number JSON cannot carry. The generated
 * values reach NaN or Infinity only by chance, so this walk is the
 * deterministic guard. A number counts by what it lets through, not by its
 * shape: `S.Number` with `isGreaterThanOrEqualTo(0)` still admits Infinity.
 * (`S.toCodecJson` sends them as strings, but a reader that does not use the
 * contract sees a bare JSON number or `null`.)
 */
const NON_FINITE = [Number.NaN, Infinity, -Infinity];

const bareNumbers = (
  ast: AST.AST,
  path = "",
  seen = new Set<AST.AST>(),
): Array<string> => {
  if (seen.has(ast)) return [];
  seen.add(ast);
  switch (ast._tag) {
    case "Number":
      return NON_FINITE.some(S.is(S.make(ast))) ? [path || "(root)"] : [];
    case "Suspend":
      return bareNumbers(ast.thunk(), path, seen);
    case "Union":
      return ast.types.flatMap((t) => bareNumbers(t, path, seen));
    case "Arrays":
      return [...ast.elements, ...ast.rest].flatMap((e) =>
        bareNumbers(e, `${path}[]`, seen),
      );
    case "Objects":
      return [
        ...ast.propertySignatures.flatMap((p) =>
          bareNumbers(p.type, `${path}.${String(p.name)}`, seen),
        ),
        ...ast.indexSignatures.flatMap((i) =>
          bareNumbers(i.type, `${path}[key]`, seen),
        ),
      ];
    default:
      return [];
  }
};

// Read off the API definition, so a new endpoint is covered without touching
// this file — including the inline schemas no export names.
const producerSends: Array<[string, AnySchema]> = [];
const consumerSends: Array<[string, AnySchema]> = [];
HttpApi.reflect(PsdApi, {
  onGroup() {},
  onEndpoint({ endpoint, successes, errors }) {
    // `endpoint.name` is the JS class name; the endpoint's name is `identifier`.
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

// Every exported schema the endpoints above do not already name — the nested
// ones, and any not on an endpoint yet.
const onEndpoint = new Set(
  [...producerSends, ...consumerSends].map(([, s]) => s.ast),
);
const exported = (
  Object.entries(Contract).filter(([, value]) => S.isSchema(value)) as Array<
    [string, AnySchema]
  >
).filter(([, schema]) => !onEndpoint.has(schema.ast));

const all = [...producerSends, ...consumerSends, ...exported];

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

// A path id decodes to a whole number or not at all: "1.5", "NaN", a blank
// and "1e3" get a 400 at the BFF and never reach PSD.
const pathIds: Array<[string, Array<string>]> = [
  ["getMatchesByTeam", ["teamId"]],
  ["getMatchDetail", ["matchId"]],
  ["getPlayerStats", ["memberId"]],
  ["getOpponentHistory", ["teamId", "clubId"]],
  ["getRanking", ["teamId"]],
];

describe("the producer rejects a path id that is not a whole number", () => {
  // Each of these fails `PathId`'s digits-only check, `""` and `" "` included:
  // `S.NumberFromString` alone would read them as 0.
  const NOT_DIGITS = /Expected a string matching the RegExp \^\\d\+\$/;
  const refusals = pathIds.flatMap(([endpoint, ids]) =>
    ids.flatMap((id) =>
      [
        ["1.5", NOT_DIGITS],
        ["NaN", NOT_DIGITS],
        ["Infinity", NOT_DIGITS],
        ["abc", NOT_DIGITS],
        ["", NOT_DIGITS],
        [" ", NOT_DIGITS],
        ["1e3", NOT_DIGITS],
        ["-1", NOT_DIGITS],
        // Digits, but not an integer a number can hold exactly.
        ["99999999999999999999", /Expected an integer/],
      ].map(([bad, message]) => [endpoint, id, bad, message, ids] as const),
    ),
  );

  it.each(refusals)("%s %s = %j", (endpoint, id, bad, message, ids) => {
    const path = consumerSends.find(([name]) => name === `${endpoint} params`);
    expect(path).toBeDefined();
    const input = Object.fromEntries(ids.map((k) => [k, k === id ? bad : "1"]));
    expect(() => S.decodeUnknownSync(path![1] as never)(input)).toThrow(
      message as RegExp,
    );
  });
});

describe("no schema sends a number JSON cannot carry", () => {
  it.each(all)("%s", (_, schema) => {
    expect(bareNumbers(S.toEncoded(schema).ast)).toEqual([]);
  });
});

describe("a wire-shape change fails the layer", () => {
  it("fails on a field JSON cannot carry", () => {
    // A value with no JSON form: the wire codec refuses to encode it.
    const Unsendable = S.Struct({
      kickoff: S.declare((u): u is Map<never, never> => u instanceof Map),
    });
    expect(() => roundTrip(Unsendable, { kickoff: new Map() })).toThrow(
      /Expected JSON value/,
    );
  });

  it("fails on a number JSON cannot carry", () => {
    // Without the contract's codec JSON sends NaN as `null`, and the other
    // side refuses it.
    const wire = JSON.parse(
      JSON.stringify(
        S.encodeUnknownSync(S.Struct({ n: S.Number }))({ n: Number.NaN }),
      ),
    );
    expect(() => S.decodeUnknownSync(S.Struct({ n: S.Number }))(wire)).toThrow(
      /Expected number/,
    );
  });

  it("finds a bare number every time, at any depth", () => {
    const Drifted = S.Struct({
      ok: S.Finite,
      rows: S.Array(S.Struct({ n: S.optional(S.Number) })),
      goals: S.Number.check(S.isGreaterThanOrEqualTo(0)),
    });
    expect(bareNumbers(S.toEncoded(Drifted).ast)).toEqual([
      ".rows[].n",
      ".goals",
    ]);
  });
});
