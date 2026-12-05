import { describe, it, expect } from "vitest";
import { Result, Schema as S } from "effect";
import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiSchema,
} from "effect/http-api";
import { HttpNotFound } from "@kcvv/api-contract";
import { buildDeclaredErrorSchemas } from "../guard-declared-error-body";

const apiDeclaring = (error: S.Top) =>
  HttpApi.make("test").add(
    HttpApiGroup.make("g").add(
      HttpApiEndpoint.get("e", "/e", { success: S.String, error }),
    ),
  );

describe("buildDeclaredErrorSchemas", () => {
  it("maps a JSON-encoded declared error to its status", () => {
    const schemas = buildDeclaredErrorSchemas(apiDeclaring(HttpNotFound));
    expect([...schemas.keys()]).toEqual([404]);
    const codec = schemas.get(404)!;
    const body = JSON.stringify({ _tag: "HttpNotFound", error: "nope" });
    expect(Result.isSuccess(S.decodeUnknownResult(codec)(body))).toBe(true);
    // valid JSON in the wrong shape: only a real declared-error codec rejects it
    expect(
      Result.isFailure(S.decodeUnknownResult(codec)(JSON.stringify({ a: 1 }))),
    ).toBe(true);
    expect(
      Result.isFailure(S.decodeUnknownResult(codec)("<html>not json</html>")),
    ).toBe(true);
  });

  it("refuses a declared error that is not JSON-encoded", () => {
    const textError = S.String.pipe(
      HttpApiSchema.status(502),
      HttpApiSchema.asText(),
    );
    expect(() => buildDeclaredErrorSchemas(apiDeclaring(textError))).toThrow(
      /non-JSON-encoded error \(Text\); extend the guard/,
    );
  });
});
