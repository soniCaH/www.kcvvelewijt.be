/**
 * A club board's loader over `SanityService.layerTest` (#4116, ADR 0003): the
 * row is typed by Sanity typegen and the real mapping runs.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { TEAM_BY_SLUG_QUERY } from "@/lib/repositories/team.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type { TEAM_BY_SLUG_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import { teamRow, type TeamRow } from "../../ploegen/[slug]/team.fixtures";
import { loadBoardPage } from "./loader";

const staffRow = (
  over: Partial<NonNullable<TeamRow["staff"]>[number]["member"] & object> = {},
): NonNullable<TeamRow["staff"]>[number] => ({
  role: null,
  boardTitle: "Voorzitter",
  member: {
    _id: "staff-1",
    psdId: null,
    archived: null,
    firstName: "Rudy",
    lastName: "Bautmans",
    functionTitle: null,
    photoUrl: null,
    psdImageUrl: null,
    hasBio: null,
    ...over,
  },
});

const load = (slug: string, answer: TEAM_BY_SLUG_QUERY_RESULT) =>
  loadBoardPage(slug).pipe(
    Effect.provide(SanityService.layerTest({ [TEAM_BY_SLUG_QUERY]: answer })),
  );

describe("loadBoardPage", () => {
  it.effect("reads the team stored under the board's slug", () =>
    Effect.gen(function* () {
      const sent: Record<string, unknown>[] = [];
      yield* loadBoardPage("jeugdbestuur").pipe(
        Effect.provide(
          SanityService.layerTest({
            [TEAM_BY_SLUG_QUERY]: (params) => {
              sent.push(params);
              return Effect.succeed(null);
            },
          }),
        ),
      );
      expect(sent).toEqual([{ slug: "jeugdbestuur" }]);
    }),
  );

  // An edit to the team, a member or a player refreshes the board; the
  // segment's own `revalidate` stays the time bound (#3483).
  it.effect(
    "tags the read with teams, staff and players, and no revalidate",
    () =>
      Effect.gen(function* () {
        const sent: unknown[] = [];
        yield* loadBoardPage("bestuur").pipe(
          Effect.provide(
            SanityService.layerTest({
              [TEAM_BY_SLUG_QUERY]: (_params, cache) => {
                sent.push(cache);
                return Effect.succeed(null);
              },
            }),
          ),
        );
        expect(sent).toEqual([{ tags: ["teams", "staff", "players"] }]);
      }),
  );

  it.effect("is null for a slug no team carries", () =>
    Effect.gen(function* () {
      expect(yield* load("nergens", null)).toBeNull();
    }),
  );

  it.effect(
    "leaves a failed read in the error channel, for the caller to decide",
    () =>
      Effect.gen(function* () {
        const error = yield* loadBoardPage("bestuur").pipe(
          Effect.provide(
            SanityService.layerTest({
              [TEAM_BY_SLUG_QUERY]: () =>
                Effect.fail(new SanityReadError({ cause: "down" })),
            }),
          ),
          Effect.flip,
        );
        expect(error._tag).toBe("SanityReadError");
      }),
  );

  it.effect("keeps the route's own slug and the team's header", () =>
    Effect.gen(function* () {
      const data = yield* load(
        "bestuur",
        teamRow({
          name: "Bestuur",
          slug: "bestuur",
          tagline: "Het kloppend hart van de club.",
          teamImageUrl: "https://cdn.sanity.io/images/p/d/bestuur.jpg",
        }),
      );
      expect(data?.slug).toBe("bestuur");
      expect(data?.header).toEqual({
        name: "Bestuur",
        tagline: "Het kloppend hart van de club.",
        imageUrl: "https://cdn.sanity.io/images/p/d/bestuur.jpg",
        teamType: "club",
      });
    }),
  );

  it.effect("leaves the photo and the tagline out when the team has none", () =>
    Effect.gen(function* () {
      const data = yield* load("angels", teamRow({ name: "Angels" }));
      expect(data?.header.imageUrl).toBeUndefined();
      expect(data?.header.tagline).toBeUndefined();
    }),
  );

  it.effect("carries the body and the board members", () =>
    Effect.gen(function* () {
      const data = yield* load(
        "bestuur",
        teamRow({
          body: [
            {
              _type: "block",
              _key: "b1",
              style: "normal",
              markDefs: [],
              children: [
                {
                  _type: "span",
                  _key: "s1",
                  marks: [],
                  text: "Over het bestuur",
                },
              ],
              fileUrl: null,
            },
          ],
          staff: [staffRow()],
        }),
      );
      expect(data?.body).toHaveLength(1);
      expect(data?.staff).toEqual([
        expect.objectContaining({
          id: "staff-1",
          firstName: "Rudy",
          lastName: "Bautmans",
          role: "Voorzitter",
        }),
      ]);
    }),
  );
});
