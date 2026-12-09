/**
 * The player's share card over `SanityService.layerTest` (#3993): a failed
 * player read must degrade to the club card, not throw (#2863). The real
 * repository mapper runs.
 */
import { describe, expect, it, vi } from "@effect/vitest";
import { Effect } from "effect";
import { PLAYER_BY_PSD_ID_QUERY } from "@/lib/repositories/player.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import { FALLBACK_CARD, loadPlayerShareCard } from "./opengraph-card";
import { playerRow, type PlayerRow } from "./player.fixtures";

const load = (
  answer:
    PlayerRow | null | (() => Effect.Effect<PlayerRow | null, SanityReadError>),
) =>
  loadPlayerShareCard("778").pipe(
    Effect.provide(
      SanityService.layerTest({ [PLAYER_BY_PSD_ID_QUERY]: answer }),
    ),
  );

describe("loadPlayerShareCard", () => {
  it.effect("puts the shirt number in the stamp and names the player", () =>
    Effect.gen(function* () {
      const card = yield* load(playerRow({ jerseyNumber: 7 }));

      expect(card).toEqual({
        stampText: "7",
        nameTop: "Glenn",
        nameBottom: "Breugelmans",
        meta: "Middenvelder",
      });
    }),
  );

  it.effect("has no stamp text for a player without a shirt number", () =>
    Effect.gen(function* () {
      const card = yield* load(playerRow());

      expect(card).not.toHaveProperty("stampText");
    }),
  );

  it.effect("captions the card with the team when no position is known", () =>
    Effect.gen(function* () {
      const card = yield* load(
        playerRow({
          position: null,
          currentTeam: {
            _id: "team-1",
            name: "KCVVE U15",
            displayName: null,
            slug: "kcvve-u15",
            teamImageUrl: null,
          },
        }),
      );

      expect(card).toMatchObject({ meta: "U15" });
    }),
  );

  it.effect("has no caption when neither position nor team is known", () =>
    Effect.gen(function* () {
      const card = yield* load(playerRow({ position: null }));

      expect(card).not.toHaveProperty("meta");
    }),
  );

  it.effect("is the club card for an unknown player", () =>
    Effect.gen(function* () {
      expect(yield* load(null)).toEqual(FALLBACK_CARD);
    }),
  );

  it.effect("is the club card, not a throw, when the read fails (#2863)", () =>
    Effect.gen(function* () {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const failed = yield* load(() =>
        Effect.fail(new SanityReadError({ cause: new Error("down") })),
      );
      const died = yield* load(() => Effect.die(new Error("down")));
      warn.mockRestore();

      expect(failed).toEqual(FALLBACK_CARD);
      expect(died).toEqual(FALLBACK_CARD);
    }),
  );
});
