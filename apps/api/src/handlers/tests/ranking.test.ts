import { describe, it } from "vitest";
import { Layer } from "effect";
import { KvCacheService, TypedKvCacheService } from "../../cache/kv-cache";
import { PsdGateService } from "../../psd/gate";
import { BackgroundRunnerService } from "../../psd/background";
import { nodeWorld } from "../../test-helpers/kv-world";
import { rankingScenarios } from "./ranking.scenario";

rankingScenarios(nodeWorld);

// #3957: with an optional runner, a layer built in the wrong order compiled
// and then refreshed every stale read inline in the request. The runner is
// required now, so the type checker refuses that layer. `type-check` runs
// this file; the test body only keeps Vitest from calling the file empty.
describe("TypedKvCacheService layer order", () => {
  it("does not compile without the runner below it", () => {
    const below = Layer.mergeAll(
      KvCacheService.layerMemory,
      PsdGateService.layerMemory(),
    );
    // @ts-expect-error BackgroundRunnerService is still required
    const wrong: Layer.Layer<TypedKvCacheService> =
      TypedKvCacheService.layer.pipe(Layer.provide(below));
    const right: Layer.Layer<TypedKvCacheService> =
      TypedKvCacheService.layer.pipe(
        Layer.provide(Layer.mergeAll(below, BackgroundRunnerService.layerTest)),
      );
    void [wrong, right];
  });
});
