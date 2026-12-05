import { describe, it, expect } from "vitest";
import { Schema as S } from "effect";
import { HttpApi } from "effect/http-api";
import { PsdApi } from "./index";

const query = (() => {
  const found: Array<S.Top> = [];
  HttpApi.reflect(PsdApi, {
    onGroup() {},
    onEndpoint: ({ endpoint }) => {
      if (endpoint.identifier === "getRelated" && endpoint.query)
        found.push(endpoint.query);
    },
  });
  return found[0]!;
})();

const decode = (input: unknown) =>
  S.decodeUnknownSync(query as never as S.Codec<unknown, unknown>)(input);

// Effect 4's `S.NumberFromString` reads a blank as 0; the range check is what
// keeps a blank `limit` out.
describe("/related query", () => {
  it.each([
    ["a limit in range", "3"],
    ["no limit", undefined],
  ])("accepts %s", (_, limit) => {
    // A URL carries no `limit=undefined`: leave the key out.
    expect(() =>
      decode(limit === undefined ? { id: "doc-1" } : { id: "doc-1", limit }),
    ).not.toThrow();
  });

  it.each([
    ["an empty limit", ""],
    ["a blank limit", " "],
    ["a limit of 0", "0"],
    ["a limit over 5", "6"],
    ["a fraction", "1.5"],
    ["a limit that is not a number", "abc"],
  ])("refuses %s", (_, limit) => {
    expect(() => decode({ id: "doc-1", limit })).toThrow();
  });
});
