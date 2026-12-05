import { describe, it, expect } from "vitest";
import { Schema as S } from "effect";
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
