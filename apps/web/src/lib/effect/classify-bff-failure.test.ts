import { describe, it, expect } from "vitest";
import { Effect } from "effect";
import {
  HttpClientError,
  HttpClientRequest,
  HttpClientResponse,
} from "effect/http";
import { isPermanentBffFailure } from "./classify-bff-failure";
import { makeTaggedBffError } from "./bff-error.fixtures";
import type { BffError } from "@/lib/effect/services/BffService";

// Typed against the real `BffError["_tag"]` union (not a bare `string`), so
// a tag renamed or removed on `BffError` fails THIS file to compile too —
// the review finding this fixes: the previous version built its own
// `class Tagged { _tag = tag }` from hand-written strings, asserting
// `PERMANENT_TAGS` against strings the test itself supplied, which could
// never catch drift between the two (#2636 finding 2). Its transient case
// also asserted a tag, `"HttpClientError"`, that did not exist in Effect 3,
// where `HttpClientError` was a type alias for `RequestError | ResponseError`.
// In Effect 4 it is ONE tagged error holding a `reason`, so the real class is
// built below for each reason.
/**
 * Piped through `Effect.orDie`, matching the shape `getTeamMatches`
 * (`lib/server/match-data.ts`) actually produces since #2864: the BFF
 * effect's typed failure is converted to a defect before `runPromise`, so a
 * rejection always carries a `Die` cause here, never a `Fail` one.
 * `Cause.squash` (what `isPermanentBffFailure` uses) unwraps either shape to
 * the same tagged value — verified empirically — but a test that only
 * exercised `Effect.fail` would stay green through a future refactor to a
 * `Fail`-only extractor (e.g. `Cause.findErrorOption`) that silently broke
 * this classification against production's real `Die`-shaped rejection.
 */
const runAndCatch = async (tag: BffError["_tag"]): Promise<unknown> => {
  try {
    await Effect.runPromise(
      Effect.fail(makeTaggedBffError(tag)).pipe(Effect.orDie),
    );
  } catch (error) {
    return error;
  }
  throw new Error("expected Effect.runPromise to reject");
};

const rejectionOf = async (error: unknown): Promise<unknown> => {
  try {
    await Effect.runPromise(Effect.fail(error).pipe(Effect.orDie));
  } catch (rejection) {
    return rejection;
  }
  throw new Error("expected Effect.runPromise to reject");
};

describe("isPermanentBffFailure", () => {
  it.each<BffError["_tag"]>(["HttpNotFound", "SchemaError"])(
    "reads %s as permanent",
    async (tag) => {
      expect(isPermanentBffFailure(await runAndCatch(tag))).toBe(true);
    },
  );

  it.each<BffError["_tag"]>([
    "HttpServiceUnavailable",
    "HttpBadGateway",
    "TimeoutError",
    "HttpClientError",
  ])("reads %s as transient, not permanent", async (tag) => {
    expect(isPermanentBffFailure(await runAndCatch(tag))).toBe(false);
  });

  it.each([
    "TransportError",
    "StatusCodeError",
    "DecodeError",
    "EmptyBodyError",
  ])(
    "reads a real HttpClientError whose reason is %s as transient",
    async (reason) => {
      const request = HttpClientRequest.get("https://bff.test/matches/next");
      const response = HttpClientResponse.fromWeb(request, new Response("{}"));
      const reasons = {
        TransportError: new HttpClientError.TransportError({ request }),
        StatusCodeError: new HttpClientError.StatusCodeError({
          request,
          response,
        }),
        DecodeError: new HttpClientError.DecodeError({ request, response }),
        EmptyBodyError: new HttpClientError.EmptyBodyError({
          request,
          response,
        }),
      };
      const error = new HttpClientError.HttpClientError({
        reason: reasons[reason as keyof typeof reasons],
      });
      expect(isPermanentBffFailure(await rejectionOf(error))).toBe(false);
    },
  );

  it("reads a value that carries no BFF tag as not permanent (fails open to throw)", () => {
    expect(isPermanentBffFailure(new TypeError("network down"))).toBe(false);
    expect(isPermanentBffFailure("a plain string throw")).toBe(false);
    expect(isPermanentBffFailure(undefined)).toBe(false);
  });
});
