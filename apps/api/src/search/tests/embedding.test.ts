import { describe, it, expect } from "vitest";
import { Effect, Layer } from "effect";
import { EmbeddingService } from "../embedding";
import { makeTestEnvLayer } from "../../test-helpers/env-layer";

const makeAiMock = (runFn?: () => Promise<unknown>): Ai => {
  return {
    run: runFn ?? (async () => ({ data: [Array(1024).fill(0.1)] })),
  } as unknown as Ai;
};

const makeEnvLayer = (ai: Ai) => {
  return makeTestEnvLayer({
    AI: ai,
    PSD_API_BASE_URL: "",
    PSD_IMAGE_BASE_URL: "",
    FOOTBALISTO_LOGO_CDN_URL: "",
    PSD_API_KEY: "",
    PSD_API_CLUB: "",
    PSD_API_AUTH: "",
    SANITY_PROJECT_ID: "",
    SANITY_DATASET: "",
    SANITY_API_TOKEN: "",
    SANITY_WEBHOOK_SECRET: "",
  });
};

describe("EmbeddingService", () => {
  it("returns a 1024-dimensional float array", async () => {
    const layer = EmbeddingService.layer.pipe(
      Layer.provideMerge(makeEnvLayer(makeAiMock())),
    );

    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const svc = yield* EmbeddingService;
        return yield* svc.embed("wie regelt de kantine");
      }).pipe(Effect.provide(layer)),
    );

    expect(result).toHaveLength(1024);
    expect(typeof result[0]).toBe("number");
  });

  it("propagates AI errors as EmbeddingError", async () => {
    const failingAi = makeAiMock(async () => {
      throw new Error("AI unavailable");
    });
    const layer = EmbeddingService.layer.pipe(
      Layer.provideMerge(makeEnvLayer(failingAi)),
    );

    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const svc = yield* EmbeddingService;
        return yield* svc.embed("test").pipe(Effect.result);
      }).pipe(Effect.provide(layer)),
    );

    expect(result._tag).toBe("Failure");
  });

  it.each([
    ["a vector of the wrong size", { data: [[0.1, 0.2]] }, "1024-dim"],
    ["an empty reply", { data: [] }, "Empty embedding"],
    ["a reply with no data", {}, "Unexpected embedding reply"],
  ])("refuses %s", async (_label, reply, message) => {
    const layer = EmbeddingService.layer.pipe(
      Layer.provideMerge(makeEnvLayer(makeAiMock(async () => reply))),
    );

    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const svc = yield* EmbeddingService;
        return yield* svc.embed("test").pipe(Effect.result);
      }).pipe(Effect.provide(layer)),
    );

    expect(result).toMatchObject({
      failure: {
        _tag: "EmbeddingError",
        message: expect.stringContaining(message),
      },
    });
  });
});
