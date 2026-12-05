import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { sanityDataset, dieOnConfigError } from "../../config";
import { makeTestEnv } from "../../test-helpers/env-layer";
import { BackgroundRunnerLive } from "../background-live";
import { BackgroundRunnerService } from "../background";

describe("BackgroundRunnerLive", () => {
  // The SWR refresh runs on its own `ctx.waitUntil` runtime. Its reads are
  // config reads made inside services, so the env layer must reach the refresh
  // itself (`Layer.provideMerge`), not only the build of the stack beneath it.
  it("hands the worker's env to the refresh it forks", async () => {
    const pending: Promise<unknown>[] = [];
    const ctx = {
      waitUntil: (promise: Promise<unknown>) => void pending.push(promise),
    } as unknown as ExecutionContext;
    const seen: string[] = [];

    await Effect.runPromise(
      Effect.gen(function* () {
        const runner = yield* BackgroundRunnerService;
        yield* runner.fork(
          "test",
          sanityDataset.pipe(
            dieOnConfigError,
            Effect.tap((dataset) => Effect.sync(() => void seen.push(dataset))),
            Effect.asVoid,
          ),
        );
      }).pipe(
        Effect.provide(
          BackgroundRunnerLive(makeTestEnv({ SANITY_DATASET: "staging" }), ctx),
        ),
      ),
    );
    await Promise.all(pending);

    expect(seen).toEqual(["staging"]);
  });
});
