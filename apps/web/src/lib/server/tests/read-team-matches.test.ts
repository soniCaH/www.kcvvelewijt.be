import { describe, expect, it } from "@effect/vitest";
import { vi } from "vitest";
import { Effect } from "effect";
import { BffError, BffService } from "@/lib/effect/bff-service";
import { createRawMatch } from "@/lib/utils/match.fixtures";

// One render: `cache()` of a no-argument function hands every caller the same value.
vi.mock("react", () => ({
  cache: <T>(fn: () => T): (() => T) => {
    const memo = { value: undefined as T | undefined, set: false };
    return () => {
      if (!memo.set) {
        memo.value = fn();
        memo.set = true;
      }
      return memo.value as T;
    };
  },
}));

import { readTeamMatches } from "../match-data";

describe("readTeamMatches", () => {
  it.effect(
    "reads the BFF once per render, whoever asks and however often",
    () =>
      Effect.gen(function* () {
        const getMatches = vi.fn(() =>
          Effect.succeed([createRawMatch({ id: 1 })]),
        );

        const [a, b] = yield* Effect.all(
          [readTeamMatches(7), readTeamMatches(7)],
          { concurrency: 2 },
        ).pipe(Effect.provide(BffService.layerTest({ getMatches })));

        expect(getMatches).toHaveBeenCalledTimes(1);
        expect(a).toEqual(b);
      }),
  );

  it.effect("keeps the BFF's own failure typed and shares it too", () =>
    Effect.gen(function* () {
      const failure = new BffError({ reason: "permanent" });
      const getMatches = vi.fn(() => Effect.fail(failure));
      const layer = BffService.layerTest({ getMatches });

      const first = yield* Effect.flip(
        readTeamMatches(9).pipe(Effect.provide(layer)),
      );
      const second = yield* Effect.flip(
        readTeamMatches(9).pipe(Effect.provide(layer)),
      );

      expect(first).toBe(failure);
      expect(second).toBe(failure);
      expect(getMatches).toHaveBeenCalledTimes(1);
    }),
  );
});
