/**
 * The match read over `BffService.layerTest` (#3995): the match, no such match,
 * or a failure that stays in the error channel (narrow by design, #2782).
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { HttpNotFound } from "@kcvv/api-contract";
import { BffError, BffService } from "@/lib/effect/bff-service";
import { createMatchDetail } from "./match-detail.fixtures";
import { readMatchEffect } from "./read";

describe("readMatchEffect", () => {
  it.effect("answers the match it read, for the id it was asked", () =>
    Effect.gen(function* () {
      const match = createMatchDetail({ id: 3602 });
      const asked: number[] = [];
      const read = yield* readMatchEffect(3602).pipe(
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
      const read = yield* readMatchEffect(99999999).pipe(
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
    "keeps a %s BffError in the error channel, never a false 404 (#2782)",
    (reason) =>
      Effect.gen(function* () {
        const exit = yield* Effect.exit(
          readMatchEffect(3602).pipe(
            Effect.provide(
              BffService.layerTest({
                getMatchDetail: () => Effect.fail(new BffError({ reason })),
              }),
            ),
          ),
        );
        expect(Exit.isFailure(exit)).toBe(true);
      }),
  );
});
