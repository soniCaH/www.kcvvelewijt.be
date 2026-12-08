import { describe, expect, it, vi } from "vitest";
import { Effect, Layer, Result } from "effect";
import { createClient } from "@sanity/client";
import { SanityClientService } from "../client";
import { SanityMutationService } from "../mutation";
import { SanityProjectionService } from "../projection";
import { PsdGateService } from "../../psd/gate";
import { makeTestEnvLayer } from "../../test-helpers/env-layer";

// Sanity's SDK is the edge: a counted stand-in, so the test sees how many
// clients the Worker builds.
vi.mock("@sanity/client", () => ({
  createClient: vi.fn(() => ({
    fetch: async () => [],
    getDocument: async () => null,
  })),
}));

describe("SanityClientService", () => {
  it("is one client for the projection, the mutation service and a direct read (#3986)", async () => {
    vi.mocked(createClient).mockClear();
    const services = Layer.mergeAll(
      SanityProjectionService.layer,
      SanityMutationService.layer.pipe(
        Layer.provide(PsdGateService.layerMemory()),
      ),
      SanityClientService.layer,
    ).pipe(Layer.provideMerge(makeTestEnvLayer()));

    await Effect.runPromise(
      Effect.gen(function* () {
        const projection = yield* SanityProjectionService;
        const mutation = yield* SanityMutationService;
        const direct = yield* SanityClientService;
        yield* projection.getVisibleTeamPsdIds();
        yield* mutation.unsetPlayerImage("1");
        yield* direct.client;
      }).pipe(Effect.provide(services)),
    );

    expect(createClient).toHaveBeenCalledTimes(1);
  });

  it("builds the client on its first read, not with the layer", async () => {
    vi.mocked(createClient).mockClear();
    await Effect.runPromise(
      Effect.void.pipe(
        Effect.provide(
          SanityClientService.layer.pipe(Layer.provide(makeTestEnvLayer())),
        ),
      ),
    );

    expect(createClient).not.toHaveBeenCalled();
  });

  it("builds with the layer and fails the read when a var is missing, naming it (#3880)", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const sanity = yield* SanityClientService;
        return yield* Effect.result(sanity.client);
      }).pipe(
        Effect.provide(
          SanityClientService.layer.pipe(
            Layer.provide(makeTestEnvLayer({ SANITY_PROJECT_ID: undefined })),
          ),
        ),
      ),
    );

    expect(Result.isFailure(result)).toBe(true);
    if (Result.isFailure(result)) {
      expect(String(result.failure)).toContain("SANITY_PROJECT_ID");
    }
  });
});
