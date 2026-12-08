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
) => {
  const { layer, calls } = layerFor(answer);
  return {
    calls,
    result: Effect.runPromise(
      Effect.result(program.pipe(Effect.provide(layer))),
    ),
  };
};

const failureTag = (result: Awaited<ReturnType<typeof run>["result"]>) =>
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
      expect(headers["x-api-key"]).toBeTruthy();
      expect(headers["x-api-club"]).toBeTruthy();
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
      const { result } = run(() => new Response("", { status }), readRows());
      expect(failureTag(await result)).toBe(tag);
    });

    it("a call that never reaches PSD is UpstreamUnavailable", async () => {
      const { result } = run(() => {
        throw new TypeError("network down");
      }, readRows());
      expect(failureTag(await result)).toBe("UpstreamUnavailable");
    });

    it("a body that does not fit the schema is UpstreamDecode", async () => {
      const { result } = run(
        () => Response.json({ invalid: true }),
        readRows(),
      );
      expect(failureTag(await result)).toBe("UpstreamDecode");
    });

    it("an empty body is ResourceNotFound only when the call asks for it (#2911)", async () => {
      const empty = () => new Response("");
      const asked = run(
        empty,
        readRows({ resourceType: "match", resourceId: 7 }),
      );
      const notAsked = run(empty, readRows());

      expect(failureTag(await asked.result)).toBe("ResourceNotFound");
      expect(failureTag(await notAsked.result)).toBe("UpstreamDecode");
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
      const { result } = run(() => new Response(broken), readRows());
      expect(failureTag(await result)).toBe("UpstreamUnavailable");
    });
  });

  describe("PSD client: time limits (#3489)", () => {
    // 8 s for an answer, then 3 s for the body: 11 s at most, under the
    // cache's 12 s cap on a whole refresh.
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
      const { result } = run(() => "hang", atLimit(readRows(), 8_000));
      const outcome = await result;

      expect(outcome._tag).toBe("Success");
      if (outcome._tag !== "Success") return;
      expect(outcome.success.before).toBeUndefined();
      expect(failureTag(outcome.success.after)).toBe("UpstreamUnavailable");
    });

    it("a body that stalls fails after 3 s as UpstreamUnavailable, not a decode error", async () => {
      const { result } = run(
        () => new Response(new ReadableStream()),
        atLimit(readRows(), 3_000),
      );
      const outcome = await result;

      expect(outcome._tag).toBe("Success");
      if (outcome._tag !== "Success") return;
      expect(outcome.success.before).toBeUndefined();
      expect(failureTag(outcome.success.after)).toBe("UpstreamUnavailable");
    });
  });
};
