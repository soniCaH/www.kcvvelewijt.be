/**
 * Where an old Gatsby youth link (`/jeugd/<age-token>`) now lives, over
 * `SanityService.layerTest` (#2227, #3996): a token resolves against the youth
 * teams to `/ploegen/<slug>`, and no youth team of that age is `null`. The
 * pure slug logic is `lib/seo/tests/legacy-redirect.test.ts`.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { YOUTH_TEAM_ROWS_QUERY } from "@/lib/repositories/team.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import { loadLegacyYouthPath } from "./legacy-youth-loader";

const layer = SanityService.layerTest({
  [YOUTH_TEAM_ROWS_QUERY]: [
    { slug: "kcvve-u9-groen", age: "U9" },
    { slug: "kcvve-u9-wit", age: "U9" },
  ],
});

describe("loadLegacyYouthPath", () => {
  it.effect("resolves an age token to the team's canonical path", () =>
    Effect.gen(function* () {
      expect(yield* loadLegacyYouthPath("u9")).toBe("/ploegen/kcvve-u9-groen");
      expect(yield* loadLegacyYouthPath("u9-wit")).toBe(
        "/ploegen/kcvve-u9-wit",
      );
    }).pipe(Effect.provide(layer)),
  );

  it.effect("is null for an age no youth team has", () =>
    Effect.gen(function* () {
      expect(yield* loadLegacyYouthPath("u99")).toBeNull();
    }).pipe(Effect.provide(layer)),
  );

  it.effect("reads the teams under the teams tag, for a day", () =>
    Effect.gen(function* () {
      expect(yield* loadLegacyYouthPath("u9")).toBe("/ploegen/kcvve-u9-groen");
    }).pipe(
      Effect.provide(
        SanityService.layerTest({
          [YOUTH_TEAM_ROWS_QUERY]: (_params, cache) => {
            expect(cache).toEqual({
              revalidate: 60 * 60 * 24,
              tags: ["teams"],
            });
            return Effect.succeed([{ slug: "kcvve-u9-groen", age: "U9" }]);
          },
        }),
      ),
    ),
  );

  it.effect("fails with the read's own error, never as an unknown age", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(loadLegacyYouthPath("u9"));

      expect(error).toMatchObject({ _tag: "SanityReadError" });
    }).pipe(
      Effect.provide(
        SanityService.layerTest({
          [YOUTH_TEAM_ROWS_QUERY]: () =>
            Effect.fail(new SanityReadError({ cause: new Error("down") })),
        }),
      ),
    ),
  );
});
