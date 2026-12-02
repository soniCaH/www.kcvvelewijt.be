/**
 * SPIKE #3957 in real workerd: real KV, real Durable Object gate, a real
 * ExecutionContext. See spike-3957.scenario.ts.
 */
import {
  createExecutionContext,
  env,
  waitOnExecutionContext,
} from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { KvCacheLive } from "./cache/kv-cache";
import { PsdGateLive } from "./psd/gate";
import { makeTestEnv } from "./test-helpers/env-layer";
import { expected, PSD_KEY, runScenario } from "./spike-3957.scenario";

describe("a refresh after the request runtime is shut down (workerd)", () => {
  it.each(["thin", "late"] as const)(
    "%s runner: calls PSD, reads its config, takes a token, writes KV",
    async (mode) => {
      const ctx = createExecutionContext();
      const { after, startedAfterDispose, ...result } = await runScenario({
        env: makeTestEnv({
          PSD_CACHE: env.PSD_CACHE,
          PSD_GATE: env.PSD_GATE,
          PSD_API_KEY: PSD_KEY,
        }),
        kv: KvCacheLive,
        gate: PsdGateLive,
        ctx,
        settle: () => waitOnExecutionContext(ctx),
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
});
