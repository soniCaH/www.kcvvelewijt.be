import { describe, it } from "vitest";
import { PsdGateService } from "../gate";
import { PsdService } from "../service";
import { inlineRunner } from "../background";
import { nodeWorld } from "../../test-helpers/kv-world";
import { backgroundRefreshScenarios } from "./background.scenario";

backgroundRefreshScenarios({
  world: nodeWorld,
  bindings: {},
  gate: () => PsdGateService.layerMemory(),
  execution: () => {
    const parked: Promise<unknown>[] = [];
    return {
      ctx: {
        waitUntil: (promise: Promise<unknown>) => void parked.push(promise),
      } as unknown as ExecutionContext,
      settle: () => Promise.all(parked),
    };
  },
});

// #4011: the runner runs a refresh with no services around it, so a refresh
// that asks for one by tag must not compile. `type-check` runs this file; the
// test body only keeps Vitest from calling the file empty.
describe("BackgroundRunner.fork", () => {
  it("does not compile for a refresh that asks for a service by tag", () => {
    const byTag = PsdService.useSync(() => undefined);
    // @ts-expect-error PsdService is still required
    void inlineRunner.fork("by-tag", byTag);
  });
});
