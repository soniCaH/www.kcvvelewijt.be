import { describe, expect, it, vi } from "vitest";
import { Effect, Layer, Result } from "effect";
import { createClient } from "@sanity/client";
import { SanityClientService } from "../client";
import { SanityMutationError } from "../mutation";
import { SanityQueryError } from "../projection";
import { handleDartsPaidWebhook } from "../../webhooks/darts-paid-handler";
import { EmailTransportService } from "../../email/resend";
import { TEST_SECRET, signPayload } from "../../test-helpers/webhook-signing";
import { SanityMutationService } from "../mutation";
import { SanityProjectionService } from "../projection";
import { PsdGateService } from "../../psd/gate";
import { makeTestEnvLayer } from "../../test-helpers/env-layer";
import { clockAt } from "../../test-helpers/test-clock";

// The instant the webhook is signed at and the handler reads.
const NOW = Date.UTC(2026, 11, 10, 12);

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

  it("is the same one client on the webhook path, with the services around it", async () => {
    vi.mocked(createClient).mockClear();
    const services = Layer.mergeAll(
      SanityProjectionService.layer,
      SanityClientService.layer,
      EmailTransportService.layerTest(),
    ).pipe(
      Layer.provideMerge(
        makeTestEnvLayer({ SANITY_WEBHOOK_SECRET: TEST_SECRET }),
      ),
    );
    const body = JSON.stringify({ _id: "abc", _type: "dartsSignup" });
    const signature = await signPayload(body, NOW);

    const response = await Effect.runPromise(
      Effect.gen(function* () {
        const projection = yield* SanityProjectionService;
        yield* projection.getVisibleTeamPsdIds();
        return yield* handleDartsPaidWebhook(
          new Request("https://kcvv-api.workers.dev/webhooks/darts-paid", {
            method: "POST",
            headers: { "sanity-webhook-signature": signature },
            body,
          }),
        );
      }).pipe(Effect.provide(services), Effect.provide(clockAt(NOW))),
    );

    expect(response.status).toBe(200);
    expect(createClient).toHaveBeenCalledTimes(1);
  });

  it("fails a read with the service's typed error when createClient refuses the config, never a defect", async () => {
    const refuse = () =>
      vi.mocked(createClient).mockImplementationOnce(() => {
        throw new Error("Invalid dataset name");
      });
    const env = makeTestEnvLayer({ SANITY_DATASET: "not a dataset!" });

    refuse();
    const query = await Effect.runPromise(
      Effect.gen(function* () {
        const projection = yield* SanityProjectionService;
        return yield* Effect.result(projection.getVisibleTeamPsdIds());
      }).pipe(
        Effect.provide(SanityProjectionService.layer.pipe(Layer.provide(env))),
      ),
    );
    refuse();
    const mutation = await Effect.runPromise(
      Effect.gen(function* () {
        const sanity = yield* SanityMutationService;
        return yield* Effect.result(sanity.unsetPlayerImage("1"));
      }).pipe(
        Effect.provide(
          SanityMutationService.layer.pipe(
            Layer.provide(PsdGateService.layerMemory()),
            Layer.provide(env),
          ),
        ),
      ),
    );

    expect(Result.isFailure(query) && query.failure).toBeInstanceOf(
      SanityQueryError,
    );
    expect(Result.isFailure(mutation) && mutation.failure).toBeInstanceOf(
      SanityMutationError,
    );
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
