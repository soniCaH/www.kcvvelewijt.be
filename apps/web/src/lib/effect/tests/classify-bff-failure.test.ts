import { describe, it, expect } from "vitest";
import { Effect } from "effect";
import { HttpNotFound } from "@kcvv/api-contract";
import { BffError } from "../bff-service";
import { isPermanentBffFailure } from "../classify-bff-failure";

/**
 * Piped through `Effect.orDie`, matching the shape `getTeamMatches`
 * (`lib/server/match-data.ts`) actually produces since #2864: the BFF
 * effect's typed failure is converted to a defect before `runPromise`, so a
 * rejection always carries a `Die` cause here, never a `Fail` one. A test
 * that only exercised `Effect.fail` would stay green through a refactor that
 * broke the classification against production's real `Die`-shaped rejection.
 */
const rejectionOf = async (failure: unknown): Promise<unknown> => {
  try {
    await Effect.runPromise(Effect.fail(failure).pipe(Effect.orDie));
  } catch (rejection) {
    return rejection;
  }
  throw new Error("expected Effect.runPromise to reject");
};

describe("isPermanentBffFailure", () => {
  it("reads a permanent BffError as permanent", async () => {
    expect(
      isPermanentBffFailure(
        await rejectionOf(new BffError({ reason: "permanent" })),
      ),
    ).toBe(true);
  });

  it("reads the contract's HttpNotFound as permanent", async () => {
    expect(
      isPermanentBffFailure(
        await rejectionOf(new HttpNotFound({ error: "unknown" })),
      ),
    ).toBe(true);
  });

  it("reads a transient BffError as transient, not permanent", async () => {
    expect(
      isPermanentBffFailure(
        await rejectionOf(new BffError({ reason: "transient" })),
      ),
    ).toBe(false);
  });

  it("reads a value that carries no BFF tag as not permanent (fails open to throw)", () => {
    expect(isPermanentBffFailure(new TypeError("network down"))).toBe(false);
    expect(isPermanentBffFailure("a plain string throw")).toBe(false);
    expect(isPermanentBffFailure(undefined)).toBe(false);
  });
});
