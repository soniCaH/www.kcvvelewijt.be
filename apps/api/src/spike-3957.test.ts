/** SPIKE #3957 on Node: fake KV, in-memory gate. See spike-3957.scenario.ts. */
import { describe, expect, it, vi } from "vitest";
import { Effect, Layer } from "effect";
import { makePsdGateLayer } from "./psd/gate";
import { GateLogic } from "./psd/gate-logic";
import { PsdService } from "./psd/service";
import { KvCacheService, type KvCacheInterface } from "./cache/kv-cache";
import { BackgroundRunnerService } from "./psd/background";
import { BackgroundRunnerThinLive } from "./psd/background-live";
import { noopDurableKv } from "./test-helpers/kv-cache-mock";
import { makeTestEnv } from "./test-helpers/env-layer";
import { expected, PSD_KEY, runScenario } from "./spike-3957.scenario";

const setup = () => {
  const store = new Map<string, string>();
  const kv: KvCacheInterface = {
    get: (key) => Effect.sync(() => store.get(key) ?? null),
    set: (key, value) => Effect.sync(() => void store.set(key, value)),
    delete: (key) => Effect.sync(() => void store.delete(key)),
    durable: noopDurableKv,
  };
  const waits: Promise<unknown>[] = [];
  return {
    env: makeTestEnv({ PSD_API_KEY: PSD_KEY }),
    kv: Layer.succeed(KvCacheService, kv),
    gate: makePsdGateLayer(new GateLogic({ ratePerSecond: 1e9 })),
    ctx: { waitUntil: (p: Promise<unknown>) => void waits.push(p) },
    settle: () => Promise.all(waits),
  };
};

describe("a refresh after the request runtime is shut down (node)", () => {
  it.each(["thin", "late"] as const)(
    "%s runner: calls PSD, reads its config, takes a token, writes KV",
    async (mode) => {
      const { after, startedAfterDispose, ...result } = await runScenario({
        ...setup(),
        mode,
      });
      expect(result).toEqual(expected);
      console.log(
        `[3957] ${mode}: PSD call started after dispose = ${String(startedAfterDispose)}`,
      );
      expect(after?.value.map((t) => t.competition_name)).toEqual(["FRESH"]);
      expect(after?.fetchedAt).toBeGreaterThan(1);
    },
  );

  it("control: a refresh that asks by tag dies on the thin runner", async () => {
    const errors: string[] = [];
    const spy = vi
      .spyOn(console, "error")
      .mockImplementation((...args: unknown[]) => {
        errors.push(args.map(String).join(" "));
      });
    const waits: Promise<unknown>[] = [];
    const byTag = PsdService.useSync(() => undefined);
    await Effect.runPromise(
      BackgroundRunnerService.use((runner) =>
        runner.fork("by-tag", byTag),
      ).pipe(
        Effect.provide(
          BackgroundRunnerThinLive(makeTestEnv(), {
            waitUntil: (p) => void waits.push(p),
          }),
        ),
      ),
    );
    await Promise.all(waits);
    spy.mockRestore();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("[bg:by-tag]");
    expect(errors[0]).toContain("PsdService");
  });
});
