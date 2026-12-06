import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { afterEach, vi } from "vitest";

import { READ_FAILED, degradeSection, degradeSectionFlagged } from "../degrade";

describe("degradeSection", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect("keeps the value of a read that worked", () =>
    Effect.gen(function* () {
      const rows = yield* degradeSection(Effect.succeed(["a"]), [], "teams");
      expect(rows).toEqual(["a"]);
    }),
  );

  it.effect("turns a failed read into its fallback and logs the cause", () =>
    Effect.gen(function* () {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const rows = yield* degradeSection(
        Effect.fail("sanity is down") as Effect.Effect<string[], string>,
        [],
        "teams",
      );
      expect(rows).toEqual([]);
      expect(warn).toHaveBeenCalledWith("teams", expect.anything());
    }),
  );

  it.effect(
    "flags a failed read with READ_FAILED, not a value it could return",
    () =>
      Effect.gen(function* () {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        const result = yield* degradeSectionFlagged(
          Effect.fail("sanity is down") as Effect.Effect<null, string>,
          "sponsor",
        );
        expect(result).toBe(READ_FAILED);
      }),
  );
});
