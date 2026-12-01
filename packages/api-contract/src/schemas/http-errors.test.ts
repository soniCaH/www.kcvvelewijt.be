import { describe, it, expect } from "vitest";
import type { Schema as S } from "effect";
import { HttpApi } from "effect/http-api";
import { PsdApi } from "../api";
import {
  HttpServiceUnavailable,
  HttpBadGateway,
  HttpNotFound,
  HttpBadRequest,
  HttpTooManyRequests,
} from "./http-errors";

// SPIKE #3942: v4 has no `HttpApiSchema.getStatusError`. The status the
// server will answer is read off the API itself: `HttpApi.reflect` groups
// each endpoint's error schemas by status. A class with a wrong or missing
// `httpApiStatus` lands under 500.
// Keyed by name: the schema reflect hands back is not always the class
// itself (HttpBadRequest comes back as a different object).
const idOf = (schema: S.Top) => String(schema.ast.annotations?.identifier);
const statusOf = new Map<string, Set<number>>();
HttpApi.reflect(PsdApi, {
  onGroup() {},
  onEndpoint({ errors }) {
    for (const [status, schemas] of errors)
      for (const schema of schemas)
        statusOf.set(
          idOf(schema),
          (statusOf.get(idOf(schema)) ?? new Set()).add(status),
        );
  },
});

describe("HTTP error classes declare their status", () => {
  it.each([
    ["HttpServiceUnavailable", HttpServiceUnavailable, 503],
    ["HttpBadGateway", HttpBadGateway, 502],
    ["HttpNotFound", HttpNotFound, 404],
    ["HttpBadRequest", HttpBadRequest, 400],
    ["HttpTooManyRequests", HttpTooManyRequests, 429],
  ] as const)("%s resolves to its status", (_, errorClass, status) => {
    expect([...(statusOf.get(idOf(errorClass)) ?? [])]).toEqual([status]);
  });
});
