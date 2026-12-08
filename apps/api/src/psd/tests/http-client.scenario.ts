/**
 * The PSD client's tests, run on Node (`http-client.test.ts`) and in real
 * workerd (`http-client.workerd.test.ts`): the real client over a fake
 * `HttpClient`, the memory gate and a `TestClock` (#3980).
 */
import { describe, expect, it } from "vitest";
import { Effect, Fiber, Layer, Schema as S } from "effect";
import type { HttpClient } from "effect/http";
import { TestClock } from "effect/testing";
import { makePsdHttpClient, readPsdJson } from "../http-client";
import { PsdGateService } from "../gate";
import { makeTestEnvLayer } from "../../test-helpers/env-layer";
import {
  fakeHttpClient,
  type FakeAnswer,
} from "../../test-helpers/fake-http-client";

const Rows = S.Array(S.Struct({ id: S.Number }));

/** One PSD read of `/rows`, as both PSD services make it. */
const readRows = (emptyBodyIsNotFound?: Parameters<typeof readPsdJson>[1]) =>
  Effect.gen(function* () {
    const client = yield* makePsdHttpClient;
    return yield* client
      .get("/rows")
      .pipe(Effect.flatMap(readPsdJson(Rows, emptyBodyIsNotFound)));
  });

const layerFor = (answer: (url: URL) => FakeAnswer | Promise<FakeAnswer>) => {
  const http = fakeHttpClient(answer);
  return {
    calls: http.calls,
    layer: Layer.mergeAll(
      http.layer,
      PsdGateService.layerMemory(),
      makeTestEnvLayer(),
      TestClock.layer(),
    ),
  };
};

const run = <A, E>(
  answer: (url: URL) => FakeAnswer | Promise<FakeAnswer>,
  program: Effect.Effect<A, E, PsdGateService | HttpClient.HttpClient>,
) =>
  Effect.runPromise(
    Effect.result(program.pipe(Effect.provide(layerFor(answer).layer))),
  );

const failureTag = (result: Awaited<ReturnType<typeof run>>) =>
  result._tag === "Failure"
    ? (result.failure as { readonly _tag: string })._tag
    : "Success";

export const psdHttpClientScenarios = () => {
  describe("PSD client: a request", () => {
    it("goes to the base URL with the PSD credentials", async () => {
      const { layer, calls } = layerFor(() => Response.json([{ id: 1 }]));
      const program = Effect.gen(function* () {
        const client = yield* makePsdHttpClient;
        const response = yield* client.get("/rows");
        return response.request.headers;
      });
      const headers = await Effect.runPromise(
        program.pipe(Effect.provide(layer)),
      );

      expect(calls.map(String)).toEqual([
        "https://clubapi.prosoccerdata.com/rows",
      ]);
      // Each var reaches its own header (makeTestEnvLayer's values).
      expect(headers["x-api-key"]).toBe("test-key");
      expect(headers["x-api-club"]).toBe("test-club");
      expect(headers["authorization"]).toBe("test-auth");
      // A third-party API gets no trace headers.
      expect(headers["traceparent"]).toBeUndefined();
      expect(headers["b3"]).toBeUndefined();
    });
  });

  describe("PSD client: status and body", () => {
    it.each([
      [429, "UpstreamUnavailable"],
      [500, "UpstreamUnavailable"],
      [404, "ResourceNotFound"],
      [401, "UpstreamClient"],
    ])("HTTP %i is %s", async (status, tag) => {
      const result = run(() => new Response("", { status }), readRows());
      expect(failureTag(await result)).toBe(tag);
    });

    it("an error body is cancelled, not left open", async () => {
      const cancelled: unknown[] = [];
      const body = new ReadableStream({
        cancel: (reason) => {
          cancelled.push(reason);
        },
      });
      const result = run(() => new Response(body, { status: 429 }), readRows());

      expect(failureTag(await result)).toBe("UpstreamUnavailable");
      expect(cancelled).toHaveLength(1);
    });

    it("a call that never reaches PSD is UpstreamUnavailable", async () => {
      const result = run(() => {
        throw new TypeError("network down");
      }, readRows());
      expect(failureTag(await result)).toBe("UpstreamUnavailable");
    });

    it("a body that does not fit the schema is UpstreamDecode", async () => {
      const result = run(() => Response.json({ invalid: true }), readRows());
      expect(failureTag(await result)).toBe("UpstreamDecode");
    });

    it("an empty body is ResourceNotFound only when the call asks for it (#2911)", async () => {
      const empty = () => new Response("");
      const asked = run(
        empty,
        readRows({ resourceType: "match", resourceId: 7 }),
      );
      const notAsked = run(empty, readRows());

      expect(failureTag(await asked)).toBe("ResourceNotFound");
      expect(failureTag(await notAsked)).toBe("UpstreamDecode");
    });
  });

  describe("PSD client: a body that breaks off", () => {
    it("is UpstreamUnavailable, so the cache serves stale", async () => {
      const broken = new ReadableStream({
        start: (controller) => {
          controller.enqueue(new TextEncoder().encode('[{"id":'));
          controller.error(new TypeError("connection reset"));
        },
      });
      const result = run(() => new Response(broken), readRows());
      expect(failureTag(await result)).toBe("UpstreamUnavailable");
    });
  });

  describe("PSD client: time limits (#3489)", () => {
    // One 8 s limit from the send to the last byte of the body, after the
    // gate token: under the cache's 12 s cap on a whole refresh.
    const atLimit = <A, E, R>(read: Effect.Effect<A, E, R>, limitMs: number) =>
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(Effect.result(read));
        yield* TestClock.adjust(limitMs - 1);
        const before = fiber.pollUnsafe();
        yield* TestClock.adjust(1);
        const after = yield* Fiber.join(fiber);
        return { before, after };
      });

    it("a PSD that does not answer fails after 8 s, not before", async () => {
      const result = run(() => "hang", atLimit(readRows(), 8_000));
      const outcome = await result;

      expect(outcome._tag).toBe("Success");
      if (outcome._tag !== "Success") return;
      expect(outcome.success.before).toBeUndefined();
      expect(failureTag(outcome.success.after)).toBe("UpstreamUnavailable");
    });

    it("a body that stalls fails at the same 8 s as UpstreamUnavailable, not a decode error", async () => {
      const result = run(
        () => new Response(new ReadableStream()),
        atLimit(readRows(), 8_000),
      );
      const outcome = await result;

      expect(outcome._tag).toBe("Success");
      if (outcome._tag !== "Success") return;
      expect(outcome.success.before).toBeUndefined();
      expect(failureTag(outcome.success.after)).toBe("UpstreamUnavailable");
    });
  });
};
