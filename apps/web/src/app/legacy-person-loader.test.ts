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
  [PLAYER_NAME_ROWS_QUERY]: rows.map((row) => ({ ...row, archived: null })),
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

describe("loadLegacyPlayerPath, two players sharing a name (#4109)", () => {
  const shared = (archivedFirst: boolean) =>
    SanityService.layerTest({
      [PLAYER_NAME_ROWS_QUERY]: archivedFirst
        ? [
            {
              psdId: "100",
              firstName: "Jan",
              lastName: "Peeters",
              archived: true,
            },
            {
              psdId: "200",
              firstName: "Jan",
              lastName: "Peeters",
              archived: null,
            },
          ]
        : [
            {
              psdId: "200",
              firstName: "Jan",
              lastName: "Peeters",
              archived: null,
            },
            {
              psdId: "100",
              firstName: "Jan",
              lastName: "Peeters",
              archived: true,
            },
          ],
    });

  it.effect("goes to the current one, not the archived one", () =>
    Effect.gen(function* () {
      expect(yield* loadLegacyPlayerPath("jan-peeters")).toBe("/spelers/200");
    }).pipe(Effect.provide(shared(true))),
  );

  it.effect("goes to the current one in either order", () =>
    Effect.gen(function* () {
      expect(yield* loadLegacyPlayerPath("jan-peeters")).toBe("/spelers/200");
    }).pipe(Effect.provide(shared(false))),
  );

  it.effect("still resolves a name only an archived player has", () =>
    Effect.gen(function* () {
      expect(yield* loadLegacyPlayerPath("jan-peeters")).toBe("/spelers/100");
    }).pipe(
      Effect.provide(
        SanityService.layerTest({
          [PLAYER_NAME_ROWS_QUERY]: [
            {
              psdId: "100",
              firstName: "Jan",
              lastName: "Peeters",
              archived: true,
            },
          ],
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
