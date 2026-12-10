import { describe, expect, expectTypeOf, it } from "vitest";
import { Effect } from "effect";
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
// that asks for a service by tag must not compile. `type-check` runs this file.
describe("BackgroundRunner.fork", () => {
  it("takes a refresh with requirement never", () => {
    expectTypeOf(inlineRunner.fork)
      .parameter(1)
      .toEqualTypeOf<Effect.Effect<void, unknown>>();
    // The control: a refresh that holds its services compiles.
    expect(inlineRunner.fork("ok", Effect.void)).toBeDefined();
  });

  it("does not compile for a refresh that asks for a service by tag", () => {
    const byTag = PsdService.useSync(() => undefined);
    // Same call as the control above, with only the requirement changed.
    // @ts-expect-error PsdService is still required
    expect(inlineRunner.fork("by-tag", byTag)).toBeDefined();
  });
});
