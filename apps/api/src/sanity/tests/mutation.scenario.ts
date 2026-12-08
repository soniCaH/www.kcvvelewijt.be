import { describe, it, expect, vi, beforeEach } from "vitest";
import { Effect, Fiber, Layer } from "effect";
import { TestClock } from "effect/testing";
import {
  PSD_PLACEHOLDER_IMAGE_SHA1,
  SanityMutationService,
  SanityMutationError,
} from "../mutation";
import { SanityClientService } from "../client";
import { makeTestEnvLayer } from "../../test-helpers/env-layer";
import {
  fakeHttpClient,
  type FakeAnswer,
} from "../../test-helpers/fake-http-client";
import { PsdGateService } from "../../psd/gate";
import { GateLogic } from "../../psd/gate-logic";

/**
 * The real `SanityMutationService` (#3986). Fake only at the edges: Sanity's
 * client is a set of spies, PSD and Sanity's asset API answer through a fake
 * `HttpClient`, the gate is in memory and time is a `TestClock`. No test
 * replaces the global `fetch` or the timers. Run on Node (`mutation.test.ts`)
 * and in real workerd (`mutation.workerd.test.ts`).
 */
export const sanityMutationScenarios = () => {
  // ─── Fake Sanity client ──────────────────────────────────────────────────────
  const mockSet = vi.fn().mockReturnThis();
  const mockCommit = vi.fn().mockResolvedValue(undefined);
  const mockCreateIfNotExists = vi.fn().mockReturnThis();
  const mockCreate = vi.fn().mockResolvedValue(undefined);

  // The transaction object needs to support chaining: tx.createIfNotExists().patch().commit()
  // AND reassignment: tx = tx.patch(...) in a loop, then tx.commit()
  const makeTxObject = (): Record<string, unknown> => {
    const tx: Record<string, unknown> = {};
    tx.createIfNotExists = mockCreateIfNotExists.mockImplementation(() => tx);
    tx.patch = vi.fn(
      (
        _id: string,
        fn: (p: {
          set: typeof mockSet;
          ifRevisionId: () => { set: typeof mockSet };
        }) => unknown,
      ) => {
        fn({ set: mockSet, ifRevisionId: () => ({ set: mockSet }) });
        return tx;
      },
    );
    tx.commit = mockCommit;
    return tx;
  };

  const mockTransaction = vi.fn(() => makeTxObject());

  const mockClientPatch = vi.fn((_id: string) => ({
    set: vi.fn((_fields: Record<string, unknown>) => ({
      commit: mockCommit,
    })),
    unset: vi.fn((_fields: string[]) => ({
      commit: mockCommit,
    })),
  }));

  const mockGetDocument = vi.fn().mockResolvedValue(null);
  // Reference count of an asset (`count(*[references($assetId)])`).
  const mockClientFetch = vi.fn().mockResolvedValue(0);
  const mockClientDelete = vi.fn().mockResolvedValue(undefined);

  // ─── Test layer ──────────────────────────────────────────────────────────────

  const sanityClient = SanityClientService.layerTest({
    transaction: mockTransaction as never,
    patch: mockClientPatch as never,
    create: mockCreate as never,
    getDocument: mockGetDocument as never,
    fetch: mockClientFetch as never,
    delete: mockClientDelete as never,
  });

  const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
  const PSD_HOST = "kcvv.prosoccerdata.com";

  const imageReply = () =>
    new Response(JPEG, {
      status: 200,
      headers: { "content-type": "image/jpeg" },
    });
  const uploadReply = (id: string) => Response.json({ document: { _id: id } });

  type Reply = () => FakeAnswer | Promise<FakeAnswer>;

  /** PSD's portrait host answers with `image`, Sanity's asset API with `upload`.
   * A call a test gave no answer for fails the test. */
  const routes =
    (answers: { image?: Reply; upload?: Reply }) =>
    (url: URL): FakeAnswer | Promise<FakeAnswer> => {
      const byHost: Record<string, Reply | undefined> = {
        [PSD_HOST]: answers.image,
        [`test-project.api.sanity.io`]: answers.upload,
      };
      const answer = byHost[url.hostname];
      if (!answer) throw new Error(`unexpected HTTP call: ${url}`);
      return answer();
    };

  const noHttp = fakeHttpClient(routes({}));

  const makeTestLayer = (
    options: {
      gate?: Layer.Layer<PsdGateService>;
      http?: Pick<ReturnType<typeof fakeHttpClient>, "layer">;
    } = {},
  ) =>
    SanityMutationService.layerWithoutDependencies.pipe(
      Layer.provide(
        Layer.mergeAll(
          options.gate ?? PsdGateService.layerMemory(),
          sanityClient,
          (options.http ?? noHttp).layer,
        ),
      ),
      Layer.provideMerge(
        makeTestEnvLayer({
          PSD_CACHE: {
            get: vi.fn().mockResolvedValue(null),
            put: vi.fn().mockResolvedValue(undefined),
          } as unknown as KVNamespace,
          SANITY_PROJECT_ID: "test-project",
          SANITY_WEBHOOK_SECRET: "",
        }),
      ),
      Layer.provideMerge(TestClock.layer()),
    );

  const run = <A>(
    effect: Effect.Effect<A, SanityMutationError, SanityMutationService>,
    options: Parameters<typeof makeTestLayer>[0] = {},
  ) => {
    return Effect.runPromise(Effect.provide(effect, makeTestLayer(options)));
  };

  beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks keeps implementations — reset the ones tests override.
    mockGetDocument.mockResolvedValue(null);
    mockClientFetch.mockResolvedValue(0);
    mockClientDelete.mockResolvedValue(undefined);
  });

  // ─── upsertStaff ────────────────────────────────────────────────────────────

  describe("upsertStaff", () => {
    it("carries birthDate into the patch (#3570)", async () => {
      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.upsertStaff({
            psdId: "9",
            firstName: "Marc",
            lastName: "Peeters",
            birthDate: "1975-04-12",
            functionTitle: "T1",
          });
        }),
      );

      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({ psdId: "9", birthDate: "1975-04-12" }),
      );
    });
  });

  // ─── upsertPlayer ───────────────────────────────────────────────────────────

  describe("upsertPlayer", () => {
    it("creates a transaction with createIfNotExists + patch for player doc", async () => {
      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.upsertPlayer({
            psdId: "123",
            firstName: "Jan",
            lastName: "Janssens",
            birthDate: "1995-03-15",
            keeper: false,
            positionPsd: "MV",
          });
        }),
      );

      expect(mockTransaction).toHaveBeenCalledOnce();
      expect(mockCreateIfNotExists).toHaveBeenCalledWith(
        expect.objectContaining({
          _id: "player-psd-123",
          _type: "player",
          psdId: "123",
        }),
      );
      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({
          psdId: "123",
          firstName: "Jan",
          lastName: "Janssens",
          birthDate: "1995-03-15",
          keeper: false,
          positionPsd: "MV",
          archived: false,
        }),
      );
      const payload = mockSet.mock.calls[0]![0] as Record<string, unknown>;
      expect(payload).not.toHaveProperty("nationality");
      expect(payload).not.toHaveProperty("height");
      expect(payload).not.toHaveProperty("weight");
      expect(mockCommit).toHaveBeenCalled();
    });

    it("fails with SanityMutationError when transaction fails", async () => {
      mockCommit.mockRejectedValueOnce(new Error("Network error"));

      const result = await Effect.runPromise(
        Effect.result(
          Effect.gen(function* () {
            const mutation = yield* SanityMutationService;
            yield* mutation.upsertPlayer({
              psdId: "123",
              firstName: "Jan",
              lastName: "Janssens",
              birthDate: null,
              keeper: false,
              positionPsd: null,
            });
          }).pipe(Effect.provide(makeTestLayer())),
        ),
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure).toBeInstanceOf(SanityMutationError);
      }
    });
  });

  // ─── upsertTeam ─────────────────────────────────────────────────────────────

  describe("upsertTeam", () => {
    it("creates a transaction with slug, player refs, and staff as objects", async () => {
      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.upsertTeam({
            psdId: "42",
            name: "Eerste Elftal A",
            slug: "eerste-elftal-a",
            age: "A",
            gender: "mannen",
            footbelId: 183904,
            playerPsdIds: ["100", "200"],
            staffPsdIds: ["300"],
          });
        }),
      );

      expect(mockCreateIfNotExists).toHaveBeenCalledWith(
        expect.objectContaining({
          _id: "team-psd-42",
          _type: "team",
          psdId: "42",
        }),
      );
      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({
          psdId: "42",
          name: "Eerste Elftal A",
          slug: { _type: "slug", current: "eerste-elftal-a" },
          age: "A",
          gender: "mannen",
          footbelId: 183904,
          players: [
            { _type: "reference", _ref: "player-psd-100", _key: "100" },
            { _type: "reference", _ref: "player-psd-200", _key: "200" },
          ],
          staff: [
            {
              _key: "300",
              _type: "object",
              member: { _type: "reference", _ref: "staffMember-psd-300" },
            },
          ],
          archived: false,
        }),
      );
    });

    it("preserves existing editorial role values on staff objects", async () => {
      mockGetDocument.mockResolvedValueOnce({
        _id: "team-psd-42",
        _type: "team",
        staff: [
          {
            _key: "300",
            _type: "object",
            member: { _type: "reference", _ref: "staffMember-psd-300" },
            role: "trainer",
          },
          {
            _key: "301",
            _type: "object",
            member: { _type: "reference", _ref: "staffMember-psd-301" },
            role: "afgevaardigde",
          },
        ],
      });

      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.upsertTeam({
            psdId: "42",
            name: "Eerste Elftal A",
            slug: "eerste-elftal-a",
            age: "A",
            gender: "mannen",
            footbelId: 183904,
            playerPsdIds: [],
            staffPsdIds: ["300", "301"],
          });
        }),
      );

      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({
          staff: [
            {
              _key: "300",
              _type: "object",
              member: { _type: "reference", _ref: "staffMember-psd-300" },
              role: "trainer",
            },
            {
              _key: "301",
              _type: "object",
              member: { _type: "reference", _ref: "staffMember-psd-301" },
              role: "afgevaardigde",
            },
          ],
        }),
      );
    });

    it("keeps the editorial order of staff and players, appending newcomers (#2892)", async () => {
      // The editor ordered staff T1 → T2 → afgevaardigde in Studio, and players
      // defenders → midfield → attackers. PSD reports its own order, plus one
      // new signing (203) and one new staff member (303), and no longer reports
      // the departed player 201.
      mockGetDocument.mockResolvedValueOnce({
        _id: "team-psd-42",
        _type: "team",
        staff: [
          {
            _key: "302",
            _type: "object",
            member: { _type: "reference", _ref: "staffMember-psd-302" },
            role: "trainer",
          },
          {
            _key: "300",
            _type: "object",
            member: { _type: "reference", _ref: "staffMember-psd-300" },
          },
        ],
        players: [
          { _type: "reference", _ref: "player-psd-202", _key: "202" },
          { _type: "reference", _ref: "player-psd-200", _key: "200" },
          { _type: "reference", _ref: "player-psd-201", _key: "201" },
        ],
      });

      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.upsertTeam({
            psdId: "42",
            name: "Eerste Elftal A",
            slug: "eerste-elftal-a",
            age: "A",
            gender: "mannen",
            footbelId: 183904,
            // PSD's own order — deliberately different from the stored order.
            playerPsdIds: ["200", "202", "203"],
            staffPsdIds: ["300", "302", "303"],
          });
        }),
      );

      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({
          // 302 before 300, as the editor left it; 303 appended; role kept.
          staff: [
            {
              _key: "302",
              _type: "object",
              member: { _type: "reference", _ref: "staffMember-psd-302" },
              role: "trainer",
            },
            {
              _key: "300",
              _type: "object",
              member: { _type: "reference", _ref: "staffMember-psd-300" },
            },
            {
              _key: "303",
              _type: "object",
              member: { _type: "reference", _ref: "staffMember-psd-303" },
            },
          ],
          // 202 before 200, as the editor left it; departed 201 dropped without
          // disturbing the rest; new signing 203 appended.
          players: [
            { _type: "reference", _ref: "player-psd-202", _key: "202" },
            { _type: "reference", _ref: "player-psd-200", _key: "200" },
            { _type: "reference", _ref: "player-psd-203", _key: "203" },
          ],
        }),
      );
    });

    it("keeps an editor-added staff row in place, whatever Studio keyed it (#2892 review)", async () => {
      // Studio assigns its own random `_key` to a row an editor adds. Matching on
      // `_key` first would read that row as unknown and shove it to the end on the
      // next sync — the regression this fix exists for, in the workflow where an
      // editor is the one acting. The reference is the identity.
      mockGetDocument.mockResolvedValueOnce({
        _id: "team-psd-42",
        _type: "team",
        staff: [
          {
            _key: "a3f9c1e07b24",
            _type: "object",
            member: { _type: "reference", _ref: "staffMember-psd-301" },
            role: "trainer",
          },
          {
            _key: "300",
            _type: "object",
            member: { _type: "reference", _ref: "staffMember-psd-300" },
          },
        ],
      });

      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.upsertTeam({
            psdId: "42",
            name: "Eerste Elftal A",
            slug: "eerste-elftal-a",
            age: "A",
            gender: "mannen",
            footbelId: 183904,
            playerPsdIds: [],
            staffPsdIds: ["300", "301"],
          });
        }),
      );

      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({
          staff: [
            {
              _key: "301",
              _type: "object",
              member: { _type: "reference", _ref: "staffMember-psd-301" },
              role: "trainer",
            },
            {
              _key: "300",
              _type: "object",
              member: { _type: "reference", _ref: "staffMember-psd-300" },
            },
          ],
        }),
      );
    });

    it("uses PSD order on a team that does not exist yet (#2892)", async () => {
      // No stored document means no editorial order to protect.
      mockGetDocument.mockResolvedValueOnce(undefined);

      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.upsertTeam({
            psdId: "99",
            name: "Nieuwe Ploeg",
            slug: "nieuwe-ploeg",
            age: "U13",
            gender: "mannen",
            footbelId: null,
            playerPsdIds: ["500", "501"],
            staffPsdIds: ["600"],
          });
        }),
      );

      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({
          players: [
            { _type: "reference", _ref: "player-psd-500", _key: "500" },
            { _type: "reference", _ref: "player-psd-501", _key: "501" },
          ],
          staff: [
            {
              _key: "600",
              _type: "object",
              member: { _type: "reference", _ref: "staffMember-psd-600" },
            },
          ],
        }),
      );
    });

    it("omits footbelId when null", async () => {
      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.upsertTeam({
            psdId: "42",
            name: "Team B",
            slug: "team-b",
            age: "U17",
            gender: "mannen",
            footbelId: null,
            playerPsdIds: [],
            staffPsdIds: [],
          });
        }),
      );

      expect(mockSet).toHaveBeenCalledWith(
        expect.not.objectContaining({ footbelId: expect.anything() }),
      );
    });
  });

  // ─── no-op upserts (#3709) ──────────────────────────────────────────────────
  //
  // A patch that changes nothing still fires the Sanity revalidate webhook, which
  // busts a whole cache tag. So an upsert whose PSD fields already hold the
  // stored values must send no mutation at all.

  describe("upserts skip a write that changes nothing (#3709)", () => {
    const player = {
      psdId: "123",
      firstName: "Jan",
      lastName: "Janssens",
      birthDate: "1995-03-15",
      keeper: false,
      positionPsd: null,
    };
    // As Sanity returns it: system fields, editorial fields, and no key at all
    // for a field written as null.
    const storedPlayer = {
      _id: "player-psd-123",
      _type: "player",
      _rev: "r1",
      _updatedAt: "2026-09-23T02:00:57Z",
      psdId: "123",
      firstName: "Jan",
      lastName: "Janssens",
      birthDate: "1995-03-15",
      keeper: false,
      archived: false,
      bio: "editorial",
    };

    const upsertPlayer = (doc: typeof player) =>
      run(
        Effect.gen(function* () {
          yield* (yield* SanityMutationService).upsertPlayer(doc);
        }),
      );

    it("sends no mutation when every player field already holds its value", async () => {
      mockGetDocument.mockResolvedValueOnce(storedPlayer);
      await upsertPlayer(player);
      expect(mockTransaction).not.toHaveBeenCalled();
    });

    it("writes when one player field changed", async () => {
      mockGetDocument.mockResolvedValueOnce(storedPlayer);
      await upsertPlayer({ ...player, lastName: "Peeters" });
      expect(mockTransaction).toHaveBeenCalledOnce();
      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({ lastName: "Peeters" }),
      );
    });

    it("writes when the stored player is archived", async () => {
      mockGetDocument.mockResolvedValueOnce({
        ...storedPlayer,
        archived: true,
      });
      await upsertPlayer(player);
      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({ archived: false }),
      );
    });

    it("writes when a stored value must become null", async () => {
      mockGetDocument.mockResolvedValueOnce({
        ...storedPlayer,
        positionPsd: "MV",
      });
      await upsertPlayer(player);
      expect(mockTransaction).toHaveBeenCalledOnce();
    });

    it("sends no mutation for an unchanged staff member", async () => {
      mockGetDocument.mockResolvedValueOnce({
        _id: "staffMember-psd-9",
        _rev: "r1",
        psdId: "9",
        firstName: "Marc",
        lastName: "Peeters",
        birthDate: "1975-04-12",
        archived: false,
      });
      await run(
        Effect.gen(function* () {
          yield* (yield* SanityMutationService).upsertStaff({
            psdId: "9",
            firstName: "Marc",
            lastName: "Peeters",
            birthDate: "1975-04-12",
            functionTitle: null,
          });
        }),
      );
      expect(mockTransaction).not.toHaveBeenCalled();
    });

    const team = {
      psdId: "42",
      name: "Eerste Elftal A",
      slug: "eerste-elftal-a",
      age: "A",
      gender: "mannen",
      footbelId: null,
      playerPsdIds: ["100", "200"],
      staffPsdIds: ["300"],
    };
    // Same content as the sync writes, keys in Sanity's own order.
    const storedTeam = {
      _id: "team-psd-42",
      _type: "team",
      _rev: "r7",
      archived: false,
      age: "A",
      gender: "mannen",
      name: "Eerste Elftal A",
      psdId: "42",
      slug: { current: "eerste-elftal-a", _type: "slug" },
      players: [
        { _key: "100", _ref: "player-psd-100", _type: "reference" },
        { _key: "200", _ref: "player-psd-200", _type: "reference" },
      ],
      staff: [
        {
          _key: "300",
          _type: "object",
          member: { _ref: "staffMember-psd-300", _type: "reference" },
          role: "T1",
        },
      ],
    };

    const upsertTeam = () =>
      run(
        Effect.gen(function* () {
          yield* (yield* SanityMutationService).upsertTeam(team);
        }),
      );

    it("sends no mutation for an unchanged team", async () => {
      mockGetDocument.mockResolvedValueOnce(storedTeam);
      await upsertTeam();
      expect(mockTransaction).not.toHaveBeenCalled();
    });

    it("writes a team whose membership changed", async () => {
      mockGetDocument.mockResolvedValueOnce({
        ...storedTeam,
        players: storedTeam.players.slice(0, 1),
      });
      await upsertTeam();
      expect(mockTransaction).toHaveBeenCalledOnce();
    });
  });

  // ─── archivePlayers ─────────────────────────────────────────────────────────

  describe("archivePlayers", () => {
    it("creates a transaction that patches archived: true for each player", async () => {
      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.archivePlayers(["100", "200"]);
        }),
      );

      expect(mockTransaction).toHaveBeenCalledOnce();

      const tx = mockTransaction.mock.results[0]!.value;
      expect(tx.patch).toHaveBeenCalledTimes(2);
      expect(tx.patch).toHaveBeenCalledWith(
        "player-psd-100",
        expect.any(Function),
      );
      expect(tx.patch).toHaveBeenCalledWith(
        "player-psd-200",
        expect.any(Function),
      );
      expect(mockSet).toHaveBeenCalledWith({ archived: true });

      expect(mockCommit).toHaveBeenCalled();
    });

    it("does nothing when psdIds array is empty", async () => {
      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.archivePlayers([]);
        }),
      );

      // archivePlayers returns early before calling client.transaction() when psdIds is empty
      expect(mockCommit).not.toHaveBeenCalled();
    });

    it("fails with SanityMutationError when commit fails", async () => {
      mockCommit.mockRejectedValueOnce(new Error("Sanity down"));

      const result = await Effect.runPromise(
        Effect.result(
          Effect.gen(function* () {
            const mutation = yield* SanityMutationService;
            yield* mutation.archivePlayers(["100"]);
          }).pipe(Effect.provide(makeTestLayer())),
        ),
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure).toBeInstanceOf(SanityMutationError);
      }
    });
  });

  // ─── archiveStaff / archiveTeams ────────────────────────────────────────────

  describe("archiveStaff / archiveTeams", () => {
    it("archives staff members by their staffMember-psd document ids", async () => {
      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.archiveStaff(["7"]);
        }),
      );

      const tx = mockTransaction.mock.results[0]!.value;
      expect(tx.patch).toHaveBeenCalledWith(
        "staffMember-psd-7",
        expect.any(Function),
      );
      expect(mockSet).toHaveBeenCalledWith({ archived: true });
      expect(mockCommit).toHaveBeenCalledOnce();
    });

    it("archives teams by their team-psd document ids", async () => {
      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.archiveTeams(["9"]);
        }),
      );

      const tx = mockTransaction.mock.results[0]!.value;
      expect(tx.patch).toHaveBeenCalledWith("team-psd-9", expect.any(Function));
      expect(mockCommit).toHaveBeenCalledOnce();
    });
  });

  // ─── writeMembershipApplication / writeDartsSignup ──────────────────────────

  describe("writeMembershipApplication", () => {
    const application = {
      role: "player",
      firstName: "Jan",
      lastName: "Peeters",
      birthDate: "2015-04-02",
      email: "jan@example.com",
      isMinor: true,
      parentalConsent: true,
      medicalCertAcknowledged: true,
      privacyAccepted: true,
      submittedAt: "2026-01-02T03:04:05.000Z",
    };

    it("creates a new membershipApplication and leaves the optional fields out", async () => {
      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.writeMembershipApplication(application);
        }),
      );

      expect(mockCreate).toHaveBeenCalledWith({
        _type: "membershipApplication",
        status: "new",
        ...application,
      });
    });

    it("keeps the optional fields it is given", async () => {
      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.writeMembershipApplication({
            ...application,
            gender: "M",
            municipality: "Elewijt",
            priorClub: "FC Zemst",
            remark: "Graag U9",
            parentEmail: "ouder@example.com",
          });
        }),
      );

      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          gender: "M",
          municipality: "Elewijt",
          priorClub: "FC Zemst",
          remark: "Graag U9",
          parentEmail: "ouder@example.com",
        }),
      );
    });

    it("fails with SanityMutationError when the create fails", async () => {
      mockCreate.mockRejectedValueOnce(new Error("Sanity down"));

      const result = await Effect.runPromise(
        Effect.result(
          Effect.gen(function* () {
            const mutation = yield* SanityMutationService;
            yield* mutation.writeMembershipApplication(application);
          }).pipe(Effect.provide(makeTestLayer())),
        ),
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure).toBeInstanceOf(SanityMutationError);
        expect(result.failure.message).toBe(
          "Failed to write membership application",
        );
      }
    });
  });

  describe("writeDartsSignup", () => {
    const signup = {
      teamName: "Elewijt Darts",
      captainName: "Piet",
      captainEmail: "piet@example.com",
      captainPhone: "0470 00 00 00",
      waitlist: false,
      submittedAt: "2026-01-02T03:04:05.000Z",
    };

    it("creates an unpaid dartsSignup", async () => {
      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.writeDartsSignup({ ...signup, remark: "Vroeg" });
        }),
      );

      expect(mockCreate).toHaveBeenCalledWith({
        _type: "dartsSignup",
        ...signup,
        remark: "Vroeg",
        paid: false,
      });
    });

    it("fails with SanityMutationError when the create fails", async () => {
      mockCreate.mockRejectedValueOnce(new Error("Sanity down"));

      const result = await Effect.runPromise(
        Effect.result(
          Effect.gen(function* () {
            const mutation = yield* SanityMutationService;
            yield* mutation.writeDartsSignup(signup);
          }).pipe(Effect.provide(makeTestLayer())),
        ),
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure.message).toBe("Failed to write darts signup");
      }
    });
  });

  // ─── uploadPlayerImage ──────────────────────────────────────────────────────

  /** The digest of the next image reads as `bytes`. */
  const digestOf = (bytes: Uint8Array) =>
    vi
      .spyOn(crypto.subtle, "digest")
      .mockResolvedValueOnce(bytes.buffer as ArrayBuffer);

  const PLACEHOLDER_HASH = Uint8Array.from({ length: 20 }, (_, i) =>
    parseInt(PSD_PLACEHOLDER_IMAGE_SHA1.slice(i * 2, i * 2 + 2), 16),
  );

  const failureOf = <A, E>(
    effect: Effect.Effect<A, E, SanityMutationService>,
    options: Parameters<typeof makeTestLayer>[0] = {},
  ) =>
    Effect.runPromise(
      Effect.result(effect).pipe(Effect.provide(makeTestLayer(options))),
    );

  const uploadPlayer = (psdUrl: string, stableUrl = psdUrl, psdId = "123") =>
    Effect.gen(function* () {
      const mutation = yield* SanityMutationService;
      yield* mutation.uploadPlayerImage(psdId, psdUrl, stableUrl);
    });

  describe("uploadPlayerImage", () => {
    it("uploads image and patches player doc on success", async () => {
      const http = fakeHttpClient(
        routes({
          image: imageReply,
          upload: () => uploadReply("image-abc123"),
        }),
      );

      await run(
        uploadPlayer(
          "https://kcvv.prosoccerdata.com/img/player.jpg?profileAccessKey=abc",
          "https://kcvv.prosoccerdata.com/img/player.jpg?v=1",
          "42",
        ),
        { http },
      );

      // PSD image was fetched, then Sanity's asset API got the bytes
      expect(http.calls.map(String)).toEqual([
        "https://kcvv.prosoccerdata.com/img/player.jpg?profileAccessKey=abc",
        "https://test-project.api.sanity.io/v2024-01-01/assets/images/test?filename=player-psd-42.jpg",
      ]);
      const [, upload] = http.requests;
      expect(upload!.method).toBe("POST");
      expect(upload!.headers["authorization"]).toBe("Bearer test-token");
      expect(upload!.headers["content-type"]).toBe("image/jpeg");
      // A third party gets no trace headers.
      expect(upload!.headers["traceparent"]).toBeUndefined();

      // Player doc was patched with psdImage and psdImageUrl
      expect(mockClientPatch).toHaveBeenCalledWith("player-psd-42");
      const setFn = mockClientPatch.mock.results[0]!.value.set;
      expect(setFn).toHaveBeenCalledWith({
        psdImage: {
          _type: "image",
          asset: { _type: "reference", _ref: "image-abc123" },
        },
        psdImageUrl: "https://kcvv.prosoccerdata.com/img/player.jpg?v=1",
      });
    });

    it("rejects non-HTTPS image URLs", async () => {
      const result = await failureOf(uploadPlayer("http://evil.com/img.jpg"));

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure).toBeInstanceOf(SanityMutationError);
        expect(result.failure.message).toContain("not allowed");
      }
    });

    it("rejects image URLs from wrong host", async () => {
      const result = await failureOf(
        uploadPlayer("https://wrong-host.com/img.jpg"),
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure).toBeInstanceOf(SanityMutationError);
        expect(result.failure.message).toContain("not allowed");
      }
    });

    it("skips upload and patch when bytes match the PSD placeholder SHA-1 (#1895)", async () => {
      // The digest is read as the placeholder's, whatever the bytes are.
      const digestSpy = digestOf(PLACEHOLDER_HASH);
      const http = fakeHttpClient(routes({ image: imageReply }));
      const patchCallsBefore = mockClientPatch.mock.calls.length;

      await run(
        uploadPlayer(
          "https://kcvv.prosoccerdata.com/img/placeholder.jpg?profileAccessKey=abc",
          "https://kcvv.prosoccerdata.com/img/placeholder.jpg?v=1",
          "42",
        ),
        { http },
      );

      expect(digestSpy).toHaveBeenCalledTimes(1);
      expect(digestSpy).toHaveBeenCalledWith("SHA-1", expect.any(ArrayBuffer));
      // Exactly one call (PSD) — Sanity upload was never invoked
      expect(http.calls).toHaveLength(1);
      // psdImage patch was NOT issued
      expect(mockClientPatch.mock.calls.length).toBe(patchCallsBefore);

      digestSpy.mockRestore();
    });

    it("fails with SanityMutationError when the image cannot be hashed", async () => {
      vi.spyOn(crypto.subtle, "digest").mockRejectedValueOnce(
        new Error("digest unavailable"),
      );
      const http = fakeHttpClient(routes({ image: imageReply }));

      const result = await failureOf(
        uploadPlayer(
          "https://kcvv.prosoccerdata.com/img/player.jpg?profileAccessKey=abc",
        ),
        { http },
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure.message).toContain("Failed to hash image bytes");
      }
      // Only PSD was called: nothing was uploaded.
      expect(http.calls).toHaveLength(1);
    });

    it("uploads + patches when bytes do NOT match the PSD placeholder SHA-1", async () => {
      // The real digest of these bytes is not the placeholder's.
      const http = fakeHttpClient(
        routes({
          image: imageReply,
          upload: () => uploadReply("image-real-bytes"),
        }),
      );

      await run(
        uploadPlayer(
          "https://kcvv.prosoccerdata.com/img/real.jpg?profileAccessKey=xyz",
          "https://kcvv.prosoccerdata.com/img/real.jpg?v=1",
          "99",
        ),
        { http },
      );

      // PSD fetch + Sanity upload both happened
      expect(http.calls).toHaveLength(2);
      // psdImage patch fired with the new asset _id
      expect(mockClientPatch).toHaveBeenCalledWith("player-psd-99");
      const lastPatchResult =
        mockClientPatch.mock.results[mockClientPatch.mock.results.length - 1]!
          .value.set;
      expect(lastPatchResult).toHaveBeenCalledWith(
        expect.objectContaining({
          psdImage: {
            _type: "image",
            asset: { _type: "reference", _ref: "image-real-bytes" },
          },
        }),
      );
    });

    it("takes the upload-failure path and writes no reference when the response has no document._id (#3876)", async () => {
      const http = fakeHttpClient(
        routes({
          image: imageReply,
          upload: () => Response.json({ document: {} }),
        }),
      );

      const result = await failureOf(
        uploadPlayer(
          "https://kcvv.prosoccerdata.com/img/real.jpg?profileAccessKey=xyz",
          "https://kcvv.prosoccerdata.com/img/real.jpg?v=1",
          "99",
        ),
        { http },
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure).toBeInstanceOf(SanityMutationError);
        expect(result.failure.message).toContain("Failed to upload image");
      }
      expect(mockClientPatch).not.toHaveBeenCalled();
    });

    it("fails with SanityMutationError and the status when Sanity refuses the upload", async () => {
      const http = fakeHttpClient(
        routes({
          image: imageReply,
          upload: () => new Response("bad token", { status: 401 }),
        }),
      );

      const result = await failureOf(
        uploadPlayer(
          "https://kcvv.prosoccerdata.com/img/real.jpg?profileAccessKey=xyz",
        ),
        { http },
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure.message).toContain("Failed to upload image");
        expect(String(result.failure.cause)).toContain("401 bad token");
      }
      expect(mockClientPatch).not.toHaveBeenCalled();
    });

    it("skips a member PSD has no portrait for (404) without failing", async () => {
      const http = fakeHttpClient(
        routes({ image: () => new Response("", { status: 404 }) }),
      );

      await run(
        uploadPlayer(
          "https://kcvv.prosoccerdata.com/img/gone.jpg?profileAccessKey=xyz",
        ),
        { http },
      );

      expect(http.calls).toHaveLength(1);
      expect(mockClientPatch).not.toHaveBeenCalled();
    });

    it("fails when PSD answers with an error status", async () => {
      const http = fakeHttpClient(
        routes({ image: () => new Response("", { status: 503 }) }),
      );

      const result = await failureOf(
        uploadPlayer(
          "https://kcvv.prosoccerdata.com/img/down.jpg?profileAccessKey=xyz",
        ),
        { http },
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure.message).toContain("PSD image fetch failed: 503");
      }
    });

    it("fails with SanityMutationError when the PSD call never reaches PSD", async () => {
      const http = fakeHttpClient(() => {
        throw new Error("connection refused");
      });

      const result = await failureOf(
        uploadPlayer(
          "https://kcvv.prosoccerdata.com/img/down.jpg?profileAccessKey=xyz",
        ),
        { http },
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure.message).toContain(
          "Failed to download PSD image",
        );
      }
    });

    it("keeps the portrait's profileAccessKey out of a failed download's message and cause", async () => {
      const http = fakeHttpClient(() => {
        throw new Error("connection refused");
      });

      const result = await failureOf(
        uploadPlayer(
          "https://kcvv.prosoccerdata.com/img/down.jpg?profileAccessKey=SECRETKEY123",
        ),
        { http },
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        // `syncMemberImage` logs the message and `String(cause)`.
        const logged = `${result.failure.message} ${String(result.failure.cause)}`;
        expect(logged).not.toContain("SECRETKEY123");
      }
    });

    describe("a stalled response body (#3884)", () => {
      const PSD_IMAGE =
        "https://kcvv.prosoccerdata.com/img/stall.jpg?profileAccessKey=abc";

      /** Runs the upload, lets it reach the stall, then moves the test clock to
       * just before and onto the 10 s limit. Nothing waits in real time. */
      const atTenSeconds = (http: ReturnType<typeof fakeHttpClient>) =>
        Effect.runPromise(
          Effect.gen(function* () {
            const fiber = yield* Effect.forkChild(
              Effect.result(uploadPlayer(PSD_IMAGE, PSD_IMAGE, "77")),
            );
            yield* TestClock.adjust(9_999);
            const before = fiber.pollUnsafe();
            yield* TestClock.adjust(1);
            return { before, after: yield* Fiber.join(fiber) };
          }).pipe(Effect.provide(makeTestLayer({ http }))),
        );

      it("fails the Sanity upload with a SanityMutationError after 10 s, not before", async () => {
        digestOf(new Uint8Array(20));
        const http = fakeHttpClient(
          routes({
            image: imageReply,
            upload: () => new Response(new ReadableStream()),
          }),
        );

        const { before, after } = await atTenSeconds(http);

        expect(before).toBeUndefined();
        expect(after._tag).toBe("Failure");
        if (after._tag === "Failure") {
          expect(after.failure).toBeInstanceOf(SanityMutationError);
          expect(after.failure.message).toContain("Failed to upload image");
        }
      });

      it("fails the Sanity upload when it never answers", async () => {
        digestOf(new Uint8Array(20));
        const http = fakeHttpClient(
          routes({ image: imageReply, upload: () => "hang" }),
        );

        const { before, after } = await atTenSeconds(http);

        expect(before).toBeUndefined();
        expect(after._tag).toBe("Failure");
        if (after._tag === "Failure") {
          expect(after.failure.message).toContain("Failed to upload image");
        }
      });

      it("fails the PSD image download when its body stalls", async () => {
        const http = fakeHttpClient(
          routes({
            image: () =>
              new Response(new ReadableStream(), {
                status: 200,
                headers: { "content-type": "image/jpeg" },
              }),
          }),
        );

        const { before, after } = await atTenSeconds(http);

        expect(before).toBeUndefined();
        expect(after._tag).toBe("Failure");
        if (after._tag === "Failure") {
          expect(after.failure).toBeInstanceOf(SanityMutationError);
          expect(after.failure.message).toContain(
            "Failed to download PSD image",
          );
        }
        expect(http.calls).toHaveLength(1);
      });
    });

    it("rejects invalid URLs", async () => {
      const result = await failureOf(uploadPlayer("not-a-url"));

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure).toBeInstanceOf(SanityMutationError);
        expect(result.failure.message).toContain("Invalid image URL");
      }
    });
  });

  // ─── Portrait lifecycle (#3469) ─────────────────────────────────────────────

  const PSD_URL =
    "https://kcvv.prosoccerdata.com/img/player.jpg?profileAccessKey=abc";
  const STABLE_URL = "https://kcvv.prosoccerdata.com/img/player.jpg?v=2";

  const storedImage = (assetRef: string) => ({
    _id: "player-psd-42",
    psdImageUrl: "https://kcvv.prosoccerdata.com/img/player.jpg?v=1",
    psdImage: { _type: "image", asset: { _type: "reference", _ref: assetRef } },
  });

  const lastPatchObject = () =>
    mockClientPatch.mock.results[mockClientPatch.mock.results.length - 1]!
      .value;

  describe("portrait download takes a gate token (#3469)", () => {
    it("calls acquireToken before the PSD call", async () => {
      const order: string[] = [];
      const logic = new GateLogic({ ratePerSecond: 1e9 });
      vi.spyOn(logic, "acquireToken").mockImplementation(async () => {
        order.push("acquireToken");
      });
      const http = fakeHttpClient((url) => {
        order.push(`http:${url.origin}${url.pathname}`);
        return url.hostname === PSD_HOST
          ? imageReply()
          : uploadReply("image-new");
      });

      await run(uploadPlayer(PSD_URL, STABLE_URL, "42"), {
        gate: PsdGateService.layerMemory(logic),
        http,
      });

      expect(order[0]).toBe("acquireToken");
      expect(order[1]).toBe(
        "http:https://kcvv.prosoccerdata.com/img/player.jpg",
      );
    });
  });

  describe("unsetPlayerImage / unsetStaffImage (#3469)", () => {
    it("unsets psdImage + psdImageUrl and deletes the asset nothing references", async () => {
      mockGetDocument.mockResolvedValueOnce(storedImage("image-old"));
      mockClientFetch.mockResolvedValueOnce(0);

      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.unsetPlayerImage("42");
        }),
      );

      expect(mockClientPatch).toHaveBeenCalledWith("player-psd-42");
      expect(lastPatchObject().unset).toHaveBeenCalledWith([
        "psdImage",
        "psdImageUrl",
      ]);
      expect(mockClientFetch).toHaveBeenCalledWith(
        "count(*[references($assetId)])",
        { assetId: "image-old" },
        { perspective: "raw" },
      );
      expect(mockClientDelete).toHaveBeenCalledWith("image-old");
    });

    it("keeps the asset when another document still references it", async () => {
      mockGetDocument.mockResolvedValueOnce(storedImage("image-old"));
      mockClientFetch.mockResolvedValueOnce(1);

      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.unsetPlayerImage("42");
        }),
      );

      expect(lastPatchObject().unset).toHaveBeenCalled();
      expect(mockClientDelete).not.toHaveBeenCalled();
    });

    it("keeps the asset a draft-only document still references (#3469 x #3477)", async () => {
      mockGetDocument.mockResolvedValueOnce(storedImage("image-old"));
      // The client defaults to the `published` perspective (#3477): a reference
      // that lives only in a `drafts.*` document is invisible unless the count
      // asks for `raw`.
      mockClientFetch.mockImplementationOnce(
        async (
          _query: string,
          _params: unknown,
          options?: { perspective?: string },
        ) => (options?.perspective === "raw" ? 1 : 0),
      );

      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.unsetPlayerImage("42");
        }),
      );

      expect(mockClientDelete).not.toHaveBeenCalled();
    });

    it("makes no patch when psdImageUrl is already unset", async () => {
      mockGetDocument.mockResolvedValueOnce({ _id: "player-psd-42" });

      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.unsetPlayerImage("42");
        }),
      );

      expect(mockClientPatch).not.toHaveBeenCalled();
      expect(mockClientDelete).not.toHaveBeenCalled();
    });

    it("succeeds when the asset delete fails", async () => {
      mockGetDocument.mockResolvedValueOnce(storedImage("image-old"));
      mockClientDelete.mockRejectedValueOnce(new Error("409 still referenced"));

      await expect(
        run(
          Effect.gen(function* () {
            const mutation = yield* SanityMutationService;
            yield* mutation.unsetPlayerImage("42");
          }),
        ),
      ).resolves.toBeUndefined();
      expect(mockClientDelete).toHaveBeenCalled();
    });

    it("fails with SanityMutationError when the unset patch fails", async () => {
      mockGetDocument.mockResolvedValueOnce(storedImage("image-old"));
      mockCommit.mockRejectedValueOnce(new Error("Network error"));

      const result = await Effect.runPromise(
        Effect.result(
          Effect.gen(function* () {
            const mutation = yield* SanityMutationService;
            yield* mutation.unsetPlayerImage("42");
          }).pipe(Effect.provide(makeTestLayer())),
        ),
      );

      expect(result._tag).toBe("Failure");
      expect(mockClientDelete).not.toHaveBeenCalled();
    });

    it("targets the staffMember document for staff", async () => {
      mockGetDocument.mockResolvedValueOnce({
        ...storedImage("image-old"),
        _id: "staffMember-psd-8",
      });

      await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutationService;
          yield* mutation.unsetStaffImage("8");
        }),
      );

      expect(mockGetDocument).toHaveBeenCalledWith("staffMember-psd-8");
      expect(mockClientPatch).toHaveBeenCalledWith("staffMember-psd-8");
    });
  });

  describe("superseded portrait assets (#3469)", () => {
    const replaced = () =>
      fakeHttpClient(
        routes({ image: imageReply, upload: () => uploadReply("image-new") }),
      );

    it("deletes the previous asset after a re-upload when nothing references it", async () => {
      mockGetDocument.mockResolvedValueOnce(storedImage("image-old"));
      mockClientFetch.mockResolvedValueOnce(0);

      await run(uploadPlayer(PSD_URL, STABLE_URL, "42"), { http: replaced() });

      expect(mockClientFetch).toHaveBeenCalledWith(
        "count(*[references($assetId)])",
        { assetId: "image-old" },
        { perspective: "raw" },
      );
      expect(mockClientDelete).toHaveBeenCalledExactlyOnceWith("image-old");
    });

    it("keeps the previous asset when it is still referenced", async () => {
      mockGetDocument.mockResolvedValueOnce(storedImage("image-old"));
      mockClientFetch.mockResolvedValueOnce(2);

      await run(uploadPlayer(PSD_URL, STABLE_URL, "42"), { http: replaced() });

      expect(mockClientDelete).not.toHaveBeenCalled();
    });

    it("never deletes the asset it just uploaded (Sanity dedups identical bytes)", async () => {
      mockGetDocument.mockResolvedValueOnce(storedImage("image-same"));
      const http = fakeHttpClient(
        routes({ image: imageReply, upload: () => uploadReply("image-same") }),
      );

      await run(uploadPlayer(PSD_URL, STABLE_URL, "42"), { http });

      expect(mockClientFetch).not.toHaveBeenCalled();
      expect(mockClientDelete).not.toHaveBeenCalled();
    });

    it("still succeeds when deleting the previous asset fails", async () => {
      mockGetDocument.mockResolvedValueOnce(storedImage("image-old"));
      mockClientDelete.mockRejectedValueOnce(new Error("boom"));

      await expect(
        run(uploadPlayer(PSD_URL, STABLE_URL, "42"), { http: replaced() }),
      ).resolves.toBeUndefined();
    });

    it("treats the PSD placeholder as no portrait: unsets a stored image", async () => {
      mockGetDocument.mockResolvedValueOnce(storedImage("image-old"));
      const digestSpy = digestOf(PLACEHOLDER_HASH);
      const http = fakeHttpClient(routes({ image: imageReply }));

      await run(uploadPlayer(PSD_URL, STABLE_URL, "42"), { http });

      expect(http.calls).toHaveLength(1);
      expect(lastPatchObject().unset).toHaveBeenCalledWith([
        "psdImage",
        "psdImageUrl",
      ]);
      expect(mockClientDelete).toHaveBeenCalledWith("image-old");
      digestSpy.mockRestore();
    });
  });

  // ─── uploadStaffImage (#2895) — mirrors uploadPlayerImage's own tests ───────

  const uploadStaff = (psdUrl: string, stableUrl: string, psdId: string) =>
    Effect.gen(function* () {
      const mutation = yield* SanityMutationService;
      yield* mutation.uploadStaffImage(psdId, psdUrl, stableUrl);
    });

  describe("uploadStaffImage", () => {
    it("uploads image and patches staffMember doc on success", async () => {
      const http = fakeHttpClient(
        routes({
          image: imageReply,
          upload: () => uploadReply("image-staff-abc"),
        }),
      );

      await run(
        uploadStaff(
          "https://kcvv.prosoccerdata.com/img/staff.jpg?profileAccessKey=abc",
          "https://kcvv.prosoccerdata.com/img/staff.jpg?v=1",
          "8001",
        ),
        { http },
      );

      // PSD image was fetched
      expect(http.calls.map(String)[0]).toBe(
        "https://kcvv.prosoccerdata.com/img/staff.jpg?profileAccessKey=abc",
      );

      // staffMember doc was patched with psdImage and psdImageUrl — never `photo`
      expect(mockClientPatch).toHaveBeenCalledWith("staffMember-psd-8001");
      const setFn = mockClientPatch.mock.results[0]!.value.set;
      expect(setFn).toHaveBeenCalledWith({
        psdImage: {
          _type: "image",
          asset: { _type: "reference", _ref: "image-staff-abc" },
        },
        psdImageUrl: "https://kcvv.prosoccerdata.com/img/staff.jpg?v=1",
      });
      expect(setFn).not.toHaveBeenCalledWith(
        expect.objectContaining({ photo: expect.anything() }),
      );
    });

    it("skips upload and patch when bytes match the PSD placeholder SHA-1", async () => {
      const digestSpy = digestOf(PLACEHOLDER_HASH);
      const http = fakeHttpClient(routes({ image: imageReply }));
      const patchCallsBefore = mockClientPatch.mock.calls.length;

      await run(
        uploadStaff(
          "https://kcvv.prosoccerdata.com/img/placeholder.jpg?profileAccessKey=abc",
          "https://kcvv.prosoccerdata.com/img/placeholder.jpg?v=1",
          "8001",
        ),
        { http },
      );

      expect(digestSpy).toHaveBeenCalledTimes(1);
      // Exactly one call (PSD) — Sanity upload was never invoked
      expect(http.calls).toHaveLength(1);
      // psdImage patch was NOT issued — the staff-detail name fallback renders
      expect(mockClientPatch.mock.calls.length).toBe(patchCallsBefore);

      digestSpy.mockRestore();
    });

    it("uploads + patches when bytes do NOT match the PSD placeholder SHA-1", async () => {
      const http = fakeHttpClient(
        routes({
          image: imageReply,
          upload: () => uploadReply("image-staff-real"),
        }),
      );

      await run(
        uploadStaff(
          "https://kcvv.prosoccerdata.com/img/real.jpg?profileAccessKey=xyz",
          "https://kcvv.prosoccerdata.com/img/real.jpg?v=1",
          "9002",
        ),
        { http },
      );

      expect(http.calls).toHaveLength(2);
      expect(mockClientPatch).toHaveBeenCalledWith("staffMember-psd-9002");
      const lastPatchResult =
        mockClientPatch.mock.results[mockClientPatch.mock.results.length - 1]!
          .value.set;
      expect(lastPatchResult).toHaveBeenCalledWith(
        expect.objectContaining({
          psdImage: {
            _type: "image",
            asset: { _type: "reference", _ref: "image-staff-real" },
          },
        }),
      );
    });

    it("rejects image URLs from wrong host, same as uploadPlayerImage", async () => {
      const result = await failureOf(
        uploadStaff(
          "https://wrong-host.com/img.jpg",
          "https://wrong-host.com/img.jpg",
          "123",
        ),
      );

      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure).toBeInstanceOf(SanityMutationError);
        expect(result.failure.message).toContain("not allowed");
      }
    });
  });
};
