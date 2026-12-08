import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Effect } from "effect";
import { HttpNotFound } from "@kcvv/api-contract";
import { BffError, type BffFailure } from "../bff-service";
import { degradeIfPermanent } from "../degrade-if-permanent";

const failing = (failure: BffFailure): Effect.Effect<never, BffFailure> =>
  Effect.fail(failure);

describe("degradeIfPermanent", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["HttpNotFound", new HttpNotFound({ error: "unknown" })],
    ["a permanent BffError", new BffError({ reason: "permanent" })],
  ])(
    "resolves %s to the permanent fallback instead of rejecting",
    async (_name, failure) => {
      const result = await Effect.runPromise(
        degradeIfPermanent(failing(failure), "fallback" as const),
      );
      expect(result).toBe("fallback");
    },
  );

  it("warns when it classifies a permanent failure, saying what failed", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await Effect.runPromise(
      degradeIfPermanent(
        failing(new BffError({ reason: "permanent" })),
        "fallback" as const,
      ),
    );
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("BFF read failed (permanent)"),
      expect.objectContaining({ error: expect.anything() }),
    );
  });

  it("leaves a transient BffError rejecting unchanged", async () => {
    await expect(
      Effect.runPromise(
        degradeIfPermanent(
          failing(new BffError({ reason: "transient" })),
          "fallback" as const,
        ),
      ),
    ).rejects.toMatchObject({ _tag: "BffError", reason: "transient" });
  });

  // Effect 4 skips every typed-error handler (`catchTag`, `catchTags`, `catchIf`)
  // for a cause that holds a typed error AND a defect (a finalizer that died
  // after the effect failed); Effect 3 ran the handler and dropped the defect.
  // The web has no finalizer of its own in this path, so the case is rare; if it
  // does happen the page must throw for ISR, not degrade on half a story.
  it("does not degrade a permanent failure that arrives together with a defect", async () => {
    const withDefect = failing(new HttpNotFound({ error: "unknown" })).pipe(
      Effect.ensuring(Effect.die(new TypeError("finalizer died"))),
    );

    await expect(
      Effect.runPromise(degradeIfPermanent(withDefect, "fallback" as const)),
    ).rejects.toBeTruthy();
  });

  it("passes a successful value through untouched", async () => {
    const result = await Effect.runPromise(
      degradeIfPermanent(Effect.succeed(42), "fallback" as const),
    );
    expect(result).toBe(42);
  });
});
