/**
 * The team queries over `SanityService.layerTest` (#3990): the rows are typed
 * by Sanity typegen, and `fetched` records what each query sends (its params
 * and cache options) and answers it.
 */
import { it } from "@effect/vitest";
import { describe, expect, vi } from "vitest";
import { Effect } from "effect";
import {
  SanityReadError,
  SanityService,
  type GroqCacheOptions,
} from "../../sanity/sanity-service";
import type {
  TEAMS_QUERY_RESULT,
  TEAM_BY_SLUG_QUERY_RESULT,
  TEAMS_LANDING_QUERY_RESULT,
  TEAMS_BY_MEMBER_QUERY_RESULT,
} from "../../sanity/sanity.types";
import {
  HIDDEN_TEAM_PSD_IDS_QUERY,
  TEAMS_LANDING_QUERY,
  TEAMS_QUERY,
  TEAM_BY_SLUG_QUERY,
  TEAMS_BY_MEMBER_QUERY,
  findHiddenPsdIds,
  findTeamBySlug,
  findTeams,
  findTeamsByMemberId,
  findTeamsForLanding,
  type TeamNavVM,
  type StaffMemberVM,
} from "../team.repository";

const fetched =
  vi.fn<
    (
      query: string,
      params: Record<string, unknown>,
      cache: GroqCacheOptions | undefined,
    ) => unknown
  >();

const answer =
  <Q extends string>(query: Q) =>
  (params: Record<string, unknown>, cache: GroqCacheOptions | undefined) =>
    Effect.succeed(fetched(query, params, cache) as never);

const layer = SanityService.layerTest({
  [TEAMS_QUERY]: answer(TEAMS_QUERY),
  [HIDDEN_TEAM_PSD_IDS_QUERY]: answer(HIDDEN_TEAM_PSD_IDS_QUERY),
  [TEAM_BY_SLUG_QUERY]: answer(TEAM_BY_SLUG_QUERY),
  [TEAMS_LANDING_QUERY]: answer(TEAMS_LANDING_QUERY),
  [TEAMS_BY_MEMBER_QUERY]: answer(TEAMS_BY_MEMBER_QUERY),
});

const run = <A>(effect: Effect.Effect<A, SanityReadError, SanityService>) =>
  Effect.runPromise(Effect.provide(effect, layer));

// Fixture: a team row as returned by TEAMS_QUERY
const makeTeamRow = (
  overrides: Partial<TEAMS_QUERY_RESULT[number]> = {},
): TEAMS_QUERY_RESULT[number] => {
  return {
    _id: "team-1",
    psdId: "100",
    name: "Eerste Elftallen A",
    displayName: null,
    slug: "eerste-elftallen-a",
    age: "A",
    division: "3de Afdeling",
    divisionFull: "3de Afdeling VFV A",
    teamImageUrl: "https://cdn.sanity.io/team.webp",
    ...overrides,
  };
};

describe("team.repository", () => {
  describe("findTeams", () => {
    it("maps all TeamNavVM fields correctly from GROQ result", async () => {
      const row = makeTeamRow();
      fetched.mockReturnValueOnce([row]);

      const teams = await run(findTeams());

      expect(teams).toHaveLength(1);
      const t = teams[0];
      expect(t).toEqual<TeamNavVM>({
        id: "team-1",
        name: "Eerste Elftallen A",
        displayName: "A-ploeg",
        slug: "eerste-elftallen-a",
        age: "A",
        psdId: "100",
        division: "3de Afdeling",
        divisionFull: "3de Afdeling VFV A",
        teamImageUrl: "https://cdn.sanity.io/team.webp",
      });
    });

    it("handles null fields gracefully", async () => {
      fetched.mockReturnValueOnce([
        makeTeamRow({
          name: null,
          slug: null,
          age: null,
          psdId: null,
          division: null,
          divisionFull: null,
          teamImageUrl: null,
        }),
      ]);

      const [t] = await run(findTeams());

      expect(t.name).toBe("");
      expect(t.slug).toBe("");
      expect(t.age).toBeNull();
      expect(t.psdId).toBeNull();
      expect(t.division).toBeNull();
      expect(t.divisionFull).toBeNull();
      expect(t.teamImageUrl).toBeNull();
    });
  });

  // The match calendar serves a hidden team only for a `teamIds` that names
  // it (#3898): exactly the teams `TEAMS_QUERY` leaves out, minus archived.
  describe("findHiddenPsdIds", () => {
    it("selects the non-archived teams TEAMS_QUERY hides", () => {
      expect(TEAMS_QUERY).toContain("showInNavigation != false");
      expect(HIDDEN_TEAM_PSD_IDS_QUERY).toContain("showInNavigation == false");
      expect(HIDDEN_TEAM_PSD_IDS_QUERY).toContain("archived != true");
    });

    it("returns the psdIds under the teams tag", async () => {
      fetched.mockReturnValueOnce(["23"]);

      const ids = await run(findHiddenPsdIds());

      expect(ids).toEqual(["23"]);
      const [query, , cache] = fetched.mock.calls.at(-1)!;
      expect(query).toBe(HIDDEN_TEAM_PSD_IDS_QUERY);
      expect(cache?.tags).toEqual(["teams"]);
    });
  });

  describe("findTeamBySlug", () => {
    // PSD retires a team by archiving it; its old URL must go not-found
    // rather than serve last season's squad (#3000).
    it("excludes archived teams in the query", () => {
      expect(TEAM_BY_SLUG_QUERY).toContain("archived != true");
    });

    // `findBySlug` forwards the caller's cache options and adds none of its
    // own: only the board pages tag it (#3483), so a player save does not
    // rebuild every `/ploegen/<slug>`.
    it("leaves the read untagged when the caller passes no options", async () => {
      fetched.mockReturnValueOnce(null);

      await run(findTeamBySlug("eerste-elftallen-a"));

      const [query, params, cache] = fetched.mock.calls.at(-1)!;
      expect(query).toBe(TEAM_BY_SLUG_QUERY);
      expect(params).toEqual({ slug: "eerste-elftallen-a" });
      expect(cache).toBeUndefined();
    });

    it("forwards tags-only options, with no revalidate", async () => {
      fetched.mockReturnValueOnce(null);

      await run(
        findTeamBySlug("bestuur", {
          tags: ["teams", "staff", "players"],
        }),
      );

      const cache = fetched.mock.calls.at(-1)![2];
      expect(cache?.tags).toEqual(["teams", "staff", "players"]);
      expect(cache?.revalidate).toBeUndefined();
    });

    // The Team ticket's `Meer ploegen` link only exists for a team `/kalender`
    // lists, by the same rule as `TEAMS_QUERY` (#3788).
    it("projects onKalender from showInNavigation != false", () => {
      expect(TEAM_BY_SLUG_QUERY).toContain(
        '"onKalender": showInNavigation != false',
      );
    });

    // The full-screen viewer shows the whole photo; the hero's own URL is a
    // 3:2 hotspot crop that cuts off the players at the edges (#3447).
    it("selects the team photo uncropped for the full-screen viewer", () => {
      const full = TEAM_BY_SLUG_QUERY.match(/"teamImageFullUrl":[^\n]*/)?.[0];
      expect(full).toContain("fit=max");
      expect(full).not.toContain("crop");
    });

    // The staff photo projection's CDN params (amendment #2485) are
    // asserted in image-cdn-params.test.ts, derived from PLAYERS_QUERY's
    // own width rather than restated as a literal here.

    // The generated type is `{ ... } | null`, so we need the non-null shape
    type TeamDetailRow = Exclude<TEAM_BY_SLUG_QUERY_RESULT, null>;

    const makeDetailRow = (
      overrides: Partial<TeamDetailRow> = {},
    ): TeamDetailRow => {
      return {
        _id: "team-1",
        psdId: "100",
        name: "Eerste Elftallen A",
        displayName: null,
        slug: "eerste-elftallen-a",
        age: "A",
        gender: "male",
        footbelId: 12345,
        onKalender: true,
        division: "3de Afdeling",
        divisionFull: "3de Afdeling VFV A",
        tagline: "Er is maar 1 plezante compagnie",
        teamImageUrl: "https://cdn.sanity.io/team.webp",
        teamImageFullUrl: "https://cdn.sanity.io/team-full.webp",
        body: null,
        contactInfo: null,
        players: [
          {
            _id: "player-1",
            psdId: "42",
            firstName: "Jan",
            lastName: "Janssens",
            jerseyNumber: 7,
            keeper: false,
            positionPsd: "Middenvelder",
            position: "Aanvaller",
            psdImageUrl: "https://cdn.sanity.io/psd.webp",
            transparentImageUrl: "https://cdn.sanity.io/transparent.webp",
          },
        ],
        staff: [
          {
            role: null,
            boardTitle: null,
            member: {
              _id: "staff-1",
              psdId: null,
              archived: null,
              hasBio: null,
              firstName: "Piet",
              lastName: "Pieters",
              functionTitle: null,
              photoUrl: "https://cdn.sanity.io/photo.webp",
              psdImageUrl: "https://cdn.sanity.io/psd-staff.webp",
            },
          },
        ],
        ...overrides,
      };
    };

    it("maps TeamDetailVM fields correctly from GROQ result", async () => {
      fetched.mockReturnValueOnce(makeDetailRow());

      const team = await run(findTeamBySlug("eerste-elftallen-a"));

      expect(team).not.toBeNull();
      const t = team!;

      // Core fields
      expect(t.id).toBe("team-1");
      expect(t.name).toBe("Eerste Elftallen A");
      expect(t.slug).toBe("eerste-elftallen-a");
      expect(t.psdId).toBe("100");
      expect(t.onKalender).toBe(true);
      expect(t.teamImageUrl).toBe("https://cdn.sanity.io/team.webp");
      expect(t.teamImageFullUrl).toBe("https://cdn.sanity.io/team-full.webp");

      // Computed fields (absorbed from utils.ts)
      expect(t.tagline).toBe("Er is maar 1 plezante compagnie");
      expect(t.teamType).toBe("senior");
      expect(t.ageGroup).toBeUndefined(); // "A" doesn't match U-pattern

      // Players transformed to PlayerVM
      expect(t.players).toHaveLength(1);
      expect(t.players[0].firstName).toBe("Jan");
      expect(t.players[0].position).toBe("Aanvaller");
      expect(t.players[0].imageUrl).toBe(
        "https://cdn.sanity.io/transparent.webp",
      );
      expect(t.players[0].href).toBe("/spelers/42");

      // Staff transformed to StaffMemberVM — no psdId on the mock member, so
      // no staff-detail link is emitted.
      expect(t.staff).toHaveLength(1);
      expect(t.staff[0]).toEqual<StaffMemberVM>({
        id: "staff-1",
        firstName: "Piet",
        lastName: "Pieters",
        role: "",
        imageUrl: "https://cdn.sanity.io/photo.webp",
      });
      expect(t.staff[0]?.href).toBeUndefined();
    });

    it("links a staff card to /staf/{psdId} when the member has a psdId and is not archived", async () => {
      fetched.mockReturnValueOnce(
        makeDetailRow({
          staff: [
            {
              role: "trainer",
              boardTitle: null,
              member: {
                _id: "staff-1",
                psdId: "98765",
                archived: false,
                hasBio: true,
                firstName: "Piet",
                lastName: "Pieters",
                functionTitle: "T1",
                photoUrl: null,
                psdImageUrl: null,
              },
            },
          ],
        }),
      );

      const team = await run(findTeamBySlug("test"));

      expect(team!.staff[0]?.href).toBe("/staf/98765");
    });

    it("omits the staff-detail link when the member is archived", async () => {
      fetched.mockReturnValueOnce(
        makeDetailRow({
          staff: [
            {
              role: "trainer",
              boardTitle: null,
              member: {
                _id: "staff-1",
                psdId: "98765",
                archived: true,
                hasBio: null,
                firstName: "Piet",
                lastName: "Pieters",
                functionTitle: "T1",
                photoUrl: null,
                psdImageUrl: null,
              },
            },
          ],
        }),
      );

      const team = await run(findTeamBySlug("test"));

      expect(team!.staff[0]?.href).toBeUndefined();
    });

    it("leaves the tagline absent rather than repeating the division (#2630)", async () => {
      // The tagline sits directly under the mono pill that already shows the
      // division, so the old `?? divisionFull ?? division` chain made three
      // senior pages print it twice. The slot is the club's line or nothing.
      fetched.mockReturnValueOnce(makeDetailRow({ tagline: null }));
      const t1 = await run(findTeamBySlug("test"));
      expect(t1!.divisionFull).toBe("3de Afdeling VFV A");
      expect(t1!.tagline).toBeUndefined();

      // An editorial line still comes through untouched.
      fetched.mockReturnValueOnce(
        makeDetailRow({ tagline: "Er is maar 1 plezante compagnie" }),
      );
      const t2 = await run(findTeamBySlug("test"));
      expect(t2!.tagline).toBe("Er is maar 1 plezante compagnie");
    });

    it("computes teamType: youth for U-ages, senior otherwise", async () => {
      fetched.mockReturnValueOnce(makeDetailRow({ age: "U15" }));
      const t1 = await run(findTeamBySlug("test"));
      expect(t1!.teamType).toBe("youth");
      expect(t1!.ageGroup).toBe("U15");

      fetched.mockReturnValueOnce(makeDetailRow({ age: "A" }));
      const t2 = await run(findTeamBySlug("test"));
      expect(t2!.teamType).toBe("senior");
    });

    it("handles null players and staff arrays", async () => {
      fetched.mockReturnValueOnce(
        makeDetailRow({ players: null, staff: null }),
      );

      const t = await run(findTeamBySlug("test"));

      expect(t!.players).toEqual([]);
      expect(t!.staff).toEqual([]);
    });

    it("filters out staff entries with null member", async () => {
      fetched.mockReturnValueOnce(
        makeDetailRow({
          staff: [
            {
              role: null,
              boardTitle: null,
              member: null,
            },
            {
              role: "trainer",
              boardTitle: null,
              member: {
                _id: "staff-2",
                psdId: null,
                archived: null,
                hasBio: null,
                firstName: "Jan",
                lastName: "Janssens",
                functionTitle: "T1",
                photoUrl: null,
                psdImageUrl: null,
              },
            },
          ],
        }),
      );

      const t = await run(findTeamBySlug("test"));

      expect(t!.staff).toHaveLength(1);
      expect(t!.staff[0].id).toBe("staff-2");
    });

    it("staff with null photoUrl gets undefined imageUrl", async () => {
      fetched.mockReturnValueOnce(
        makeDetailRow({
          staff: [
            {
              role: null,
              boardTitle: null,
              member: {
                _id: "s1",
                psdId: null,
                archived: null,
                hasBio: null,
                firstName: "A",
                lastName: "B",
                functionTitle: null,
                photoUrl: null,
                psdImageUrl: null,
              },
            },
          ],
        }),
      );

      const t = await run(findTeamBySlug("test"));

      expect(t!.staff[0].imageUrl).toBeUndefined();
    });

    it("lets a board title beat the member's PSD functionTitle", async () => {
      fetched.mockReturnValueOnce(
        makeDetailRow({
          staff: [
            {
              role: null,
              boardTitle: " Penningmeester ",
              member: {
                _id: "s1",
                psdId: "245",
                archived: false,
                hasBio: null,
                firstName: "A",
                lastName: "B",
                functionTitle: "Controller",
                photoUrl: null,
                psdImageUrl: null,
              },
            },
          ],
        }),
      );

      const t = await run(findTeamBySlug("test"));

      expect(t!.staff[0].role).toBe("Penningmeester");
      expect(t!.staff[0].functionTitle).toBeUndefined();
    });

    // ─── Sync-owned staff portrait (#2895) ──────────────────────────────────

    it("falls back to the sync-owned psdImage when the editorial photo is absent", async () => {
      fetched.mockReturnValueOnce(
        makeDetailRow({
          staff: [
            {
              role: null,
              boardTitle: null,
              member: {
                _id: "staff-1",
                psdId: null,
                archived: null,
                hasBio: null,
                firstName: "Piet",
                lastName: "Pieters",
                functionTitle: null,
                photoUrl: null,
                psdImageUrl: "https://cdn.sanity.io/psd-staff.webp",
              },
            },
          ],
        }),
      );

      const t = await run(findTeamBySlug("test"));

      expect(t!.staff[0].imageUrl).toBe("https://cdn.sanity.io/psd-staff.webp");
    });

    it("prefers the editorial photo over the sync-owned psdImage when both are present — never overwritten by sync", async () => {
      fetched.mockReturnValueOnce(
        makeDetailRow({
          staff: [
            {
              role: null,
              boardTitle: null,
              member: {
                _id: "staff-1",
                psdId: null,
                archived: null,
                hasBio: null,
                firstName: "Piet",
                lastName: "Pieters",
                functionTitle: null,
                photoUrl: "https://cdn.sanity.io/editorial.webp",
                psdImageUrl: "https://cdn.sanity.io/psd-staff.webp",
              },
            },
          ],
        }),
      );

      const t = await run(findTeamBySlug("test"));

      expect(t!.staff[0].imageUrl).toBe("https://cdn.sanity.io/editorial.webp");
    });

    it("returns null for unknown slug", async () => {
      fetched.mockReturnValueOnce(null);

      const result = await run(findTeamBySlug("unknown-slug"));

      expect(result).toBeNull();
    });

    // A subject read: only `null` is a 404, a failed read takes the page down.
    it.effect(
      "leaves a failed read in the error channel, never reads it as no such team",
      () =>
        Effect.gen(function* () {
          const error = yield* findTeamBySlug("kcvv-elewijt-u13").pipe(
            Effect.provide(
              SanityService.layerTest({
                [TEAM_BY_SLUG_QUERY]: () =>
                  Effect.fail(
                    new SanityReadError({
                      cause: new Error("Sanity is unreachable"),
                    }),
                  ),
              }),
            ),
            Effect.flip,
          );

          expect(error._tag).toBe("SanityReadError");
        }),
    );
  });

  describe("findTeamsForLanding", () => {
    const makeLandingRow = (
      overrides: Partial<TEAMS_LANDING_QUERY_RESULT[number]> = {},
    ): TEAMS_LANDING_QUERY_RESULT[number] => {
      return {
        _id: "team-1",
        psdId: "1",
        name: "Eerste Elftallen A",
        displayName: null,
        slug: "eerste-elftallen-a",
        age: "A",
        division: "3de Afdeling",
        divisionFull: "3de Afdeling VFV A",
        tagline: "Er is maar 1 plezante compagnie",
        teamImageUrl: "https://cdn.sanity.io/team.webp",
        staff: [
          {
            role: null,
            member: {
              firstName: "Piet",
              lastName: "Pieters",
              functionTitle: null,
            },
          },
        ],
        ...overrides,
      };
    };

    it("maps landing rows to TeamLandingItem[]", async () => {
      fetched.mockReturnValueOnce([makeLandingRow()]);

      const teams = await run(findTeamsForLanding());

      expect(teams).toHaveLength(1);
      expect(teams[0]).toEqual({
        _id: "team-1",
        psdId: "1",
        name: "Eerste Elftallen A",
        displayName: "A-ploeg",
        slug: "eerste-elftallen-a",
        age: "A",
        division: "3de Afdeling",
        divisionFull: "3de Afdeling VFV A",
        tagline: "Er is maar 1 plezante compagnie",
        teamImageUrl: "https://cdn.sanity.io/team.webp",
        staff: [{ firstName: "Piet", lastName: "Pieters", role: "" }],
      });
    });

    it("handles null fields by providing defaults", async () => {
      fetched.mockReturnValueOnce([
        makeLandingRow({
          name: null,
          slug: null,
          division: null,
          divisionFull: null,
          tagline: null,
          teamImageUrl: null,
          staff: null,
        }),
      ]);

      const [t] = await run(findTeamsForLanding());

      expect(t.name).toBe("");
      expect(t.slug).toBe("");
      expect(t.staff).toBeNull();
    });
  });

  describe("findTeamsByMemberId", () => {
    it("reads the teams a member sits in, by member id", async () => {
      fetched.mockReturnValueOnce([
        {
          _id: "team-1",
          name: "Eerste Elftallen A",
          displayName: null,
          slug: "eerste-elftallen-a",
          tagline: null,
          teamImageUrl: null,
        },
      ] satisfies TEAMS_BY_MEMBER_QUERY_RESULT);

      const teams = await run(findTeamsByMemberId("staff-1"));

      expect(teams).toEqual([
        {
          id: "team-1",
          displayName: "A-ploeg",
          slug: "eerste-elftallen-a",
          tagline: null,
          teamImageUrl: null,
        },
      ]);
      const [query, params] = fetched.mock.calls.at(-1)!;
      expect(query).toBe(TEAMS_BY_MEMBER_QUERY);
      expect(params).toEqual({ memberId: "staff-1" });
    });
  });
});
