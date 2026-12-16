/**
 * The match read over `BffService.layerTest` (#3995): the match, no such match,
 * or any other BFF failure as a defect that rejects the read (narrow by
 * design, #2782).
 */
import { describe, expect, it } from "@effect/vitest";
import { Cause, Effect } from "effect";
import { HttpNotFound } from "@kcvv/api-contract";
import { BffError, BffService } from "@/lib/effect/bff-service";
import { createMatchDetail } from "./match-detail.fixtures";
import { matchProgram } from "./read";

describe("matchProgram", () => {
  it.effect("answers the match it read, for the id it was asked", () =>
    Effect.gen(function* () {
      const match = createMatchDetail({ id: 3602 });
      const asked: number[] = [];
      const read = yield* matchProgram(3602).pipe(
        Effect.provide(
          BffService.layerTest({
            getMatchDetail: (id) => {
              asked.push(id);
              return Effect.succeed(match);
            },
          }),
        ),
      );
      expect(read).toEqual({ _tag: "Found", match });
      expect(asked).toEqual([3602]);
    }),
  );

  it.effect("answers NotFound for an unknown match (#3034, #3135)", () =>
    Effect.gen(function* () {
      const read = yield* matchProgram(99999999).pipe(
        Effect.provide(
          BffService.layerTest({
            getMatchDetail: () =>
              Effect.fail(new HttpNotFound({ error: "unknown match id" })),
          }),
        ),
      );
      expect(read).toEqual({ _tag: "NotFound" });
    }),
  );

  it.effect.each(["permanent", "transient"] as const)(
    "rejects with a %s BffError, never a false 404 (#2782)",
    (reason) =>
      Effect.gen(function* () {
        const failure = new BffError({ reason });
        const cause = yield* matchProgram(3602).pipe(
          Effect.provide(
            BffService.layerTest({
              getMatchDetail: () => Effect.fail(failure),
            }),
          ),
          Effect.sandbox,
          Effect.flip,
        );
        // A defect: `runPromise` rejects with it, and nothing reads it as NotFound.
        expect(Cause.hasDies(cause)).toBe(true);
        expect(Cause.squash(cause)).toBe(failure);
      }),
  );
});
