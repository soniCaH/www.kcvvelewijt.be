import { describe, it, expect } from "vitest";
import { HttpApi } from "effect/http-api";
import { PsdApi } from "../api";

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

describe("HTTP error classes declare their status for HttpApi", () => {
  it.each([
    ["HttpServiceUnavailable", 503],
    ["HttpBadGateway", 502],
    ["HttpNotFound", 404],
    ["HttpBadRequest", 400],
    ["HttpTooManyRequests", 429],
  ])("%s resolves to %d", (name, status) => {
    expect([...(declaredStatuses.get(name) ?? [])]).toEqual([status]);
  });
});
