import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema as S } from "effect";
import { HttpApi } from "effect/http-api";
import { PsdApi } from "../api";
import * as httpErrors from "./http-errors";

// Effect 4 reads the status an error is served with from the `httpApiStatus`
// annotation. A bare `{ status }` annotation (the Effect 3 spelling) type-checks
// but is inert: every error class silently falls back to the default 500. `tsc`
// cannot see this, so the assertion reads the status HttpApi resolves for each
// error class on the endpoints that declare it — the status the server sends.
const declaredStatuses = new Map<string, Set<number>>();
HttpApi.reflect(PsdApi, {
  onGroup() {},
  onEndpoint({ errors }) {
    for (const [status, schemas] of errors)
      for (const schema of schemas) {
        const name = String(schema.ast.annotations?.identifier);
        declaredStatuses.set(
          name,
          (declaredStatuses.get(name) ?? new Set<number>()).add(status),
        );
      }
  },
});

const EXPECTED_STATUS = {
  HttpServiceUnavailable: 503,
  HttpBadGateway: 502,
  HttpNotFound: 404,
  HttpBadRequest: 400,
  HttpTooManyRequests: 429,
} as const;

describe("HTTP error classes declare their status for HttpApi", () => {
  it.each(Object.entries(EXPECTED_STATUS))(
    "%s resolves to %d",
    (name, status) => {
      expect([...(declaredStatuses.get(name) ?? [])]).toEqual([status]);
    },
  );

  // A class added to `http-errors.ts` without a row above is a class nobody asserted the status of.
  it("every error class of http-errors.ts has a row above", () => {
    expect(Object.keys(httpErrors).sort()).toEqual(
      Object.keys(EXPECTED_STATUS).sort(),
    );
  });

  it.effect("an error class decodes its own wire form", () =>
    Effect.gen(function* () {
      const decoded = yield* S.decodeUnknownEffect(httpErrors.HttpNotFound)({
        _tag: "HttpNotFound",
        error: "no such team",
      });
      expect(decoded).toBeInstanceOf(httpErrors.HttpNotFound);
      expect(decoded.error).toBe("no such team");
    }),
  );
});
