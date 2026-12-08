import { describe, it, expect, vi, beforeEach } from "vitest";
import { Effect, Layer } from "effect";
import { SanityProjectionService, SanityQueryError } from "../projection";
import { SanityClientService } from "../client";

/**
 * The real `SanityProjectionService` over a fake Sanity client (#3986): only
 * the client's `fetch` is fake. Run on Node (`projection.test.ts`) and in real
 * workerd (`projection.workerd.test.ts`).
 */
export const sanityProjectionScenarios = () => {
  // ─── Fake Sanity client ──────────────────────────────────────────────────────

  const mockFetch = vi.fn();

  const makeTestLayer = () =>
    SanityProjectionService.layerWithoutDependencies.pipe(
      Layer.provide(SanityClientService.layerTest({ fetch: mockFetch })),
    );

  const run = <A>(
    effect: Effect.Effect<A, SanityQueryError, SanityProjectionService>,
  ) => {
    return Effect.runPromise(Effect.provide(effect, makeTestLayer()));
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ─── getVisibleTeamPsdIds ────────────────────────────────────────────────────

  describe("getVisibleTeamPsdIds", () => {
    it("returns filtered PSD IDs from GROQ query", async () => {
      mockFetch.mockResolvedValueOnce(["101", "202", null, "", "303"]);

      const result = await run(
        Effect.gen(function* () {
          const projection = yield* SanityProjectionService;
          return yield* projection.getVisibleTeamPsdIds();
        }),
      );

      expect(result).toEqual(["101", "202", "303"]);
      expect(mockFetch).toHaveBeenCalledWith(
        `*[_type == "team" && showInNavigation != false].psdId`,
      );
    });

    it("returns empty array when no teams are visible", async () => {
      mockFetch.mockResolvedValueOnce([]);

      const result = await run(
        Effect.gen(function* () {
          const projection = yield* SanityProjectionService;
          return yield* projection.getVisibleTeamPsdIds();
        }),
      );

      expect(result).toEqual([]);
    });

    it("fails with SanityQueryError on client error", async () => {
      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      const result = await Effect.runPromise(
        Effect.result(
          Effect.gen(function* () {
            const projection = yield* SanityProjectionService;
            return yield* projection.getVisibleTeamPsdIds();
          }).pipe(Effect.provide(makeTestLayer())),
        ),
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure).toBeInstanceOf(SanityQueryError);
      }
    });
  });

  // ─── getPlayersImageState ────────────────────────────────────────────────────

  describe("getPlayersImageState", () => {
    it("returns a Map keyed by psdId with image state", async () => {
      mockFetch.mockResolvedValueOnce([
        {
          psdId: "p1",
          psdImageUrl: "https://example.com/img.jpg",
          hasPsdImage: true,
        },
        { psdId: "p2", psdImageUrl: null, hasPsdImage: false },
      ]);

      const result = await run(
        Effect.gen(function* () {
          const projection = yield* SanityProjectionService;
          return yield* projection.getPlayersImageState();
        }),
      );

      expect(result).toBeInstanceOf(Map);
      expect(result.size).toBe(2);
      expect(result.get("p1")).toEqual({
        psdImageUrl: "https://example.com/img.jpg",
        hasPsdImage: true,
      });
      expect(result.get("p2")).toEqual({
        psdImageUrl: null,
        hasPsdImage: false,
      });
      expect(mockFetch).toHaveBeenCalledWith(
        `*[_type == "player" && defined(psdId) && psdId != ""] { psdId, psdImageUrl, "hasPsdImage": defined(psdImage) }`,
      );
    });

    it("returns empty Map when no players exist", async () => {
      mockFetch.mockResolvedValueOnce([]);

      const result = await run(
        Effect.gen(function* () {
          const projection = yield* SanityProjectionService;
          return yield* projection.getPlayersImageState();
        }),
      );

      expect(result.size).toBe(0);
    });

    it("fails with SanityQueryError on client error", async () => {
      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      const result = await Effect.runPromise(
        Effect.result(
          Effect.gen(function* () {
            const projection = yield* SanityProjectionService;
            return yield* projection.getPlayersImageState();
          }).pipe(Effect.provide(makeTestLayer())),
        ),
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure).toBeInstanceOf(SanityQueryError);
      }
    });
  });

  // ─── getActivePlayerPsdIds ───────────────────────────────────────────────────

  describe("getActivePlayerPsdIds", () => {
    it("returns PSD IDs of non-archived players", async () => {
      mockFetch.mockResolvedValueOnce([{ psdId: "100" }, { psdId: "200" }]);

      const result = await run(
        Effect.gen(function* () {
          const projection = yield* SanityProjectionService;
          return yield* projection.getActivePlayerPsdIds();
        }),
      );

      expect(result).toEqual(["100", "200"]);
      expect(mockFetch).toHaveBeenCalledWith(
        `*[_type == "player" && archived != true && defined(psdId) && psdId != ""] { psdId }`,
      );
    });

    it("returns empty array when no active players", async () => {
      mockFetch.mockResolvedValueOnce([]);

      const result = await run(
        Effect.gen(function* () {
          const projection = yield* SanityProjectionService;
          return yield* projection.getActivePlayerPsdIds();
        }),
      );

      expect(result).toEqual([]);
    });
  });

  // ─── getActiveStaffPsdIds ────────────────────────────────────────────────────

  describe("getActiveStaffPsdIds", () => {
    it("returns PSD IDs of non-archived staff members", async () => {
      mockFetch.mockResolvedValueOnce([
        { psdId: "s1" },
        { psdId: "s2" },
        { psdId: "s3" },
      ]);

      const result = await run(
        Effect.gen(function* () {
          const projection = yield* SanityProjectionService;
          return yield* projection.getActiveStaffPsdIds();
        }),
      );

      expect(result).toEqual(["s1", "s2", "s3"]);
      expect(mockFetch).toHaveBeenCalledWith(
        `*[_type == "staffMember" && archived != true && defined(psdId) && psdId != ""] { psdId }`,
      );
    });

    it("returns empty array when no active staff", async () => {
      mockFetch.mockResolvedValueOnce([]);

      const result = await run(
        Effect.gen(function* () {
          const projection = yield* SanityProjectionService;
          return yield* projection.getActiveStaffPsdIds();
        }),
      );

      expect(result).toEqual([]);
    });
  });

  // ─── getProtectedStaffPsdIds ─────────────────────────────────────────────────

  describe("getProtectedStaffPsdIds", () => {
    it("returns the PSD IDs of staff an active organigram node or responsibility names", async () => {
      mockFetch.mockResolvedValueOnce(["s1", null, "", "s2"]);

      const result = await run(
        Effect.gen(function* () {
          const projection = yield* SanityProjectionService;
          return yield* projection.getProtectedStaffPsdIds();
        }),
      );

      expect(result).toEqual(["s1", "s2"]);
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining(`_type == "staffMember"`),
      );
    });

    it("fails with SanityQueryError on client error", async () => {
      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      const result = await Effect.runPromise(
        Effect.result(
          Effect.gen(function* () {
            const projection = yield* SanityProjectionService;
            return yield* projection.getProtectedStaffPsdIds();
          }).pipe(Effect.provide(makeTestLayer())),
        ),
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure).toBeInstanceOf(SanityQueryError);
        expect(result.failure.message).toBe(
          "Failed to fetch protected staff PSD IDs",
        );
      }
    });
  });

  // ─── getDartsCounts ──────────────────────────────────────────────────────────

  describe("getDartsCounts", () => {
    it("returns the team and waitlist counts", async () => {
      mockFetch.mockResolvedValueOnce({ teams: 12, waitlist: 3 });

      const result = await run(
        Effect.gen(function* () {
          const projection = yield* SanityProjectionService;
          return yield* projection.getDartsCounts();
        }),
      );

      expect(result).toEqual({ teams: 12, waitlist: 3 });
    });

    it("fails with SanityQueryError on client error", async () => {
      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      const result = await Effect.runPromise(
        Effect.result(
          Effect.gen(function* () {
            const projection = yield* SanityProjectionService;
            return yield* projection.getDartsCounts();
          }).pipe(Effect.provide(makeTestLayer())),
        ),
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure.message).toBe("Failed to count darts signups");
      }
    });
  });

  // ─── getTeamPlayerPsdIds ─────────────────────────────────────────────────────

  describe("getTeamPlayerPsdIds", () => {
    const read = (teamPsdId: string) =>
      run(
        Effect.gen(function* () {
          const projection = yield* SanityProjectionService;
          return yield* projection.getTeamPlayerPsdIds(teamPsdId);
        }),
      );

    it("returns the PSD IDs of the players the team references, scoped by a GROQ param", async () => {
      mockFetch.mockResolvedValueOnce(["501", null, "502"]);

      expect(await read("42")).toEqual(["501", "502"]);
      expect(mockFetch).toHaveBeenCalledWith(
        `*[_type == "team" && psdId == $teamPsdId][0].players[]->psdId`,
        { teamPsdId: "42" },
      );
    });

    it("returns an empty array when the team doc is missing (GROQ yields null)", async () => {
      mockFetch.mockResolvedValueOnce(null);

      expect(await read("42")).toEqual([]);
    });
  });

  // ─── getActiveTeamPsdIds ─────────────────────────────────────────────────────

  describe("getActiveTeamPsdIds", () => {
    it("returns PSD IDs of non-archived teams", async () => {
      mockFetch.mockResolvedValueOnce([{ psdId: "t1" }, { psdId: "t2" }]);

      const result = await run(
        Effect.gen(function* () {
          const projection = yield* SanityProjectionService;
          return yield* projection.getActiveTeamPsdIds();
        }),
      );

      expect(result).toEqual(["t1", "t2"]);
      expect(mockFetch).toHaveBeenCalledWith(
        `*[_type == "team" && archived != true && defined(psdId) && psdId != ""] { psdId }`,
      );
    });

    it("returns empty array when no active teams", async () => {
      mockFetch.mockResolvedValueOnce([]);

      const result = await run(
        Effect.gen(function* () {
          const projection = yield* SanityProjectionService;
          return yield* projection.getActiveTeamPsdIds();
        }),
      );

      expect(result).toEqual([]);
    });
  });

  // ─── getStaffGaps ────────────────────────────────────────────────────────────

  describe("getStaffGaps", () => {
    const read = () =>
      run(
        Effect.gen(function* () {
          const projection = yield* SanityProjectionService;
          return yield* projection.getStaffGaps();
        }),
      );

    it("reads all three groups in ONE query and flattens empty roles per team", async () => {
      mockFetch.mockResolvedValueOnce({
        emptyRoles: [
          {
            teamId: "team-a",
            teamName: "U13 A",
            entries: [
              { firstName: "Jan", lastName: "Peeters" },
              { firstName: null, lastName: null },
            ],
          },
        ],
        noPhoto: [{ id: "s1", firstName: "An", lastName: "Smet" }],
        coordinators: [
          {
            id: "n1",
            roleCode: "TVJO",
            title: "TVJO",
            active: false,
            memberCount: 2,
          },
        ],
        missingRoleCodes: ["JC-BB"],
      });

      const result = await read();

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        emptyRoles: [
          { teamId: "team-a", teamName: "U13 A", memberName: "Jan Peeters" },
          { teamId: "team-a", teamName: "U13 A", memberName: null },
        ],
        noPhoto: [{ id: "s1", name: "An Smet" }],
        coordinators: [
          {
            id: "n1",
            roleCode: "TVJO",
            title: "TVJO",
            active: false,
            memberCount: 2,
          },
        ],
        missingRoleCodes: ["JC-BB"],
      });
    });

    it("reports only an EMPTY role — never 'andere' — on active PSD teams", async () => {
      mockFetch.mockResolvedValueOnce({
        emptyRoles: [],
        noPhoto: [],
        coordinators: [],
        missingRoleCodes: [],
      });
      await read();
      const [query, params] = mockFetch.mock.calls[0] as [string, unknown];
      expect(query).toContain(`staff[!defined(role) || role == ""]`);
      expect(query).not.toContain("andere");
      expect(query).toContain(
        `archived != true && defined(psdId) && psdId != ""`,
      );
      expect(query).toContain("!defined(photo) && !defined(psdImage)");
      // A coordinator counts only live members — an archived or dangling
      // reference leaves the box as empty as the web's TeamCard sees it.
      expect(query).toContain(
        "members[defined(@->_id) && @->archived != true]",
      );
      expect(query).toContain(
        `$coordinatorCodes[!(@ in *[_type == "organigramNode"].roleCode)]`,
      );
      expect(params).toEqual({
        coordinatorCodes: ["TVJO", "JC-OB", "JC-MB", "JC-BB"],
      });
    });

    it("fails with SanityQueryError on client error", async () => {
      mockFetch.mockRejectedValueOnce(new Error("boom"));
      const result = await Effect.runPromise(
        Effect.result(
          Effect.gen(function* () {
            const projection = yield* SanityProjectionService;
            return yield* projection.getStaffGaps();
          }).pipe(Effect.provide(makeTestLayer())),
        ),
      );
      expect(result._tag).toBe("Failure");
    });
  });

  // ─── getBirthdayPeople ───────────────────────────────────────────────────────

  describe("getBirthdayPeople", () => {
    it("reads once, labels by team then role, and drops nameless rows (#3570)", async () => {
      mockFetch.mockResolvedValueOnce([
        {
          firstName: "An",
          lastName: "Smet",
          birthDate: "2012-10-22",
          // Raw PSD name as stored, read in the #3598 test run
          team: { name: "KCVVE  U11 ", age: "U11" },
          role: "T1",
        },
        {
          firstName: "Bo",
          lastName: "Maes",
          birthDate: "2019-10-21",
          team: { name: "KCVVE U8 Groen", age: "U8" },
          role: null,
        },
        {
          // Only `age: "A"` turns the " A" suffix into "A-Ploeg" — proves age is passed
          firstName: "Jo",
          lastName: "Claes",
          birthDate: "1998-10-23",
          team: { name: "KCVVE A", age: "A" },
          role: null,
        },
        {
          firstName: "Marc",
          lastName: "Peeters",
          birthDate: "1975-04-12",
          team: null,
          role: "Voorzitter",
        },
        {
          firstName: null,
          lastName: null,
          birthDate: "1980-01-01",
          team: null,
          role: null,
        },
      ]);

      const result = await run(
        Effect.gen(function* () {
          return yield* (yield* SanityProjectionService).getBirthdayPeople();
        }),
      );

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const query = mockFetch.mock.calls[0]![0] as string;
      expect(query).toContain("archived != true");
      expect(query).toContain("showInNavigation != false");
      expect(result).toEqual([
        { name: "An Smet", birthDate: "2012-10-22", label: "U11" },
        { name: "Bo Maes", birthDate: "2019-10-21", label: "U8 Groen" },
        { name: "Jo Claes", birthDate: "1998-10-23", label: "A-Ploeg" },
        { name: "Marc Peeters", birthDate: "1975-04-12", label: "Voorzitter" },
      ]);
    });
  });

  // ─── findDartsSignup (#3812) ─────────────────────────────────────────────────

  describe("findDartsSignup", () => {
    const find = (teamName: string, captainEmail = "Jan@Example.com") =>
      run(
        Effect.gen(function* () {
          const projection = yield* SanityProjectionService;
          return yield* projection.findDartsSignup({ teamName, captainEmail });
        }),
      );

    it("finds the same team by the same captain, ignoring case and spacing, with its place", async () => {
      mockFetch
        .mockResolvedValueOnce([
          {
            teamName: "De  Pijlenjagers ",
            waitlist: null,
            submittedAt: "2026-11-21T10:00:00Z",
          },
        ])
        .mockResolvedValueOnce(3);

      expect(await find("de pijlenjagers")).toEqual({
        waitlist: false,
        number: 3,
      });
      expect(mockFetch.mock.calls[0]![1]).toEqual({ email: "jan@example.com" });
      expect(mockFetch.mock.calls[1]![1]).toEqual({
        waitlist: false,
        at: "2026-11-21T10:00:00Z",
      });
    });

    it("finds nothing when the same captain signed up another team", async () => {
      mockFetch.mockResolvedValueOnce([
        {
          teamName: "Andere Ploeg",
          waitlist: false,
          submittedAt: "2026-11-21T10:00:00Z",
        },
      ]);

      expect(await find("De Pijlenjagers")).toBeNull();
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it("reports a wachtlijst signup as such", async () => {
      mockFetch
        .mockResolvedValueOnce([
          {
            teamName: "De Pijlenjagers",
            waitlist: true,
            submittedAt: "2026-11-21T10:00:00Z",
          },
        ])
        .mockResolvedValueOnce(2);

      expect(await find("De Pijlenjagers")).toEqual({
        waitlist: true,
        number: 2,
      });
    });
  });

  // ─── getFormRoutingConfig (#3876) ────────────────────────────────────────────

  describe("getFormRoutingConfig", () => {
    const get = () =>
      Effect.runPromise(
        Effect.result(
          Effect.provide(
            Effect.gen(function* () {
              const projection = yield* SanityProjectionService;
              return yield* projection.getFormRoutingConfig();
            }),
            makeTestLayer(),
          ),
        ),
      );

    const roles = {
      speler: null,
      jeugdspeler: null,
      vrijwilliger: "vrijwilligers@example.com",
      trainer: null,
      scheidsrechter: null,
    };

    it("returns the decoded config, null for a missing singleton", async () => {
      mockFetch.mockResolvedValueOnce(roles).mockResolvedValueOnce(null);

      expect(await get()).toMatchObject({ _tag: "Success", success: roles });
      expect(await get()).toMatchObject({ _tag: "Success", success: null });
    });

    it("fails with SanityQueryError, never a TypeError, on a non-string role value", async () => {
      mockFetch.mockResolvedValueOnce({
        ...roles,
        vrijwilliger: { leak: "secret@example.com" },
      });

      const result = await get();

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure).toBeInstanceOf(SanityQueryError);
        expect(result.failure.message).toContain("vrijwilliger");
        expect(result.failure.message).not.toContain("secret@example.com");
      }
    });
  });
};
