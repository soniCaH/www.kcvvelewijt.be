import { describe, expect, it } from "@effect/vitest";
import { Clock, Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";

// Spike 3955: @effect/vitest 4.2.0 on Vitest 5. Throwaway.
describe("spike 3955: @effect/vitest", () => {
  it.effect("runs an Effect and gives a test clock", () =>
    Effect.gen(function* () {
      const before = yield* Clock.currentTimeMillis;
      const fiber = yield* Effect.forkChild(Effect.sleep("1 hour"));
      yield* TestClock.adjust("1 hour");
      yield* Fiber.join(fiber);
      const after = yield* Clock.currentTimeMillis;
      expect(after - before).toBe(3_600_000);
    }),
  );
});
