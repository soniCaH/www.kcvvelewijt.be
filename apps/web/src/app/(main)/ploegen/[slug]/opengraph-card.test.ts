/**
 * The team's share card over `SanityService.layerTest` (#3990): a failed team
 * read must degrade to the club card, not throw (#2863). The real repository
 * mapper runs.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { TEAM_BY_SLUG_QUERY } from "@/lib/repositories/team.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type { TEAM_BY_SLUG_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import { FALLBACK_CARD, loadTeamShareCard } from "./opengraph-card";
import { teamRow } from "./team.fixtures";

const load = (
  answer:
    | TEAM_BY_SLUG_QUERY_RESULT
    | (() => Effect.Effect<TEAM_BY_SLUG_QUERY_RESULT, SanityReadError>),
) =>
  loadTeamShareCard("kcvv-elewijt-u13").pipe(
    Effect.provide(SanityService.layerTest({ [TEAM_BY_SLUG_QUERY]: answer })),
  );

describe("loadTeamShareCard", () => {
  it.effect(
    "names the card by the team's display name, with its division",
    () =>
      Effect.gen(function* () {
        const card = yield* load(
          teamRow({ displayName: "U13 Groen", divisionFull: "Reeks A" }),
        );
        expect(card).toEqual({
          nameTop: "KCVV Elewijt",
          nameBottom: "U13 Groen",
          meta: "Reeks A",
        });
      }),
  );

  it.effect("prefers the tagline over the division for the meta line", () =>
    Effect.gen(function* () {
      const card = yield* load(
        teamRow({ tagline: "1 plezante compagnie", division: "3NA" }),
      );
      expect(card).toMatchObject({ meta: "1 plezante compagnie" });
    }),
  );

  it.effect("leaves the meta line out when the team has neither", () =>
    Effect.gen(function* () {
      expect(yield* load(teamRow())).not.toHaveProperty("meta");
    }),
  );

  it.effect("is the club card for an unknown team", () =>
    Effect.gen(function* () {
      expect(yield* load(null)).toEqual(FALLBACK_CARD);
    }),
  );

  it.effect("is the club card when the team has no name to print", () =>
    Effect.gen(function* () {
      // Neither a display name nor a Sanity name: `teamDisplayName` resolves ""
      expect(
        yield* load(teamRow({ name: null, displayName: null, slug: null })),
      ).toEqual(FALLBACK_CARD);
    }),
  );

  it.effect("is the club card, not a throw, when the read fails (#2863)", () =>
    Effect.gen(function* () {
      const failed = yield* load(() =>
        Effect.fail(new SanityReadError({ cause: new Error("HTTP 503") })),
      );
      expect(failed).toEqual(FALLBACK_CARD);
    }),
  );

  it.effect("is the club card when the read dies", () =>
    Effect.gen(function* () {
      const died = yield* load(() =>
        Effect.die(new Error("Sanity is unreachable")),
      );
      expect(died).toEqual(FALLBACK_CARD);
    }),
  );
});
