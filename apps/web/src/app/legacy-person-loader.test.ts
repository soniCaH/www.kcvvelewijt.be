/**
 * Where an old Gatsby link now lives, over `SanityService.layerTest` (#3993):
 * the name-slug resolves against the club's people, a PSD id as the slug is
 * taken as it is, and nobody is `null`. The routes' redirects and 404s are
 * `legacy-person-routes.test.ts`; the pure slug logic is
 * `lib/seo/tests/legacy-redirect.test.ts`.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { PLAYER_NAME_ROWS_QUERY } from "@/lib/repositories/player.repository";
import { STAFF_NAME_ROWS_QUERY } from "@/lib/repositories/staff.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import {
  loadLegacyPlayerPath,
  loadLegacyStaffPath,
} from "./legacy-person-loader";

const rows = [
  { psdId: "123", firstName: "Jan", lastName: "Janssens" },
  { psdId: "456", firstName: "Rémi", lastName: "Mendes" },
];

const layer = SanityService.layerTest({
  [PLAYER_NAME_ROWS_QUERY]: rows,
  [STAFF_NAME_ROWS_QUERY]: [rows[1]],
});

describe("loadLegacyPlayerPath", () => {
  it.effect("resolves a name-slug to the player's canonical path", () =>
    Effect.gen(function* () {
      expect(yield* loadLegacyPlayerPath("jan-janssens")).toBe("/spelers/123");
      expect(yield* loadLegacyPlayerPath("remi-mendes")).toBe("/spelers/456");
    }).pipe(Effect.provide(layer)),
  );

  it.effect("takes a psdId as it is, and nobody else as null", () =>
    Effect.gen(function* () {
      expect(yield* loadLegacyPlayerPath("456")).toBe("/spelers/456");
      expect(yield* loadLegacyPlayerPath("piet-pieters")).toBeNull();
    }).pipe(Effect.provide(layer)),
  );

  it.effect("fails with the read's own error, never as an unknown player", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(loadLegacyPlayerPath("jan-janssens"));

      expect(error).toMatchObject({ _tag: "SanityReadError" });
    }).pipe(
      Effect.provide(
        SanityService.layerTest({
          [PLAYER_NAME_ROWS_QUERY]: () =>
            Effect.fail(new SanityReadError({ cause: new Error("down") })),
        }),
      ),
    ),
  );
});

describe("loadLegacyStaffPath", () => {
  it.effect("resolves only against the staff, to /staf", () =>
    Effect.gen(function* () {
      expect(yield* loadLegacyStaffPath("remi-mendes")).toBe("/staf/456");
      expect(yield* loadLegacyStaffPath("jan-janssens")).toBeNull();
    }).pipe(Effect.provide(layer)),
  );
});
