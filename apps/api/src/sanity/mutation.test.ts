import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Effect, Layer } from "effect";
import {
  PSD_PLACEHOLDER_IMAGE_SHA1,
  SanityMutation,
  SanityMutationLive,
  SanityMutationError,
} from "./mutation";
import { makeTestEnvLayer } from "../test-helpers/env-layer";
import { KvCacheService } from "../cache/kv-cache";
import { PsdGateService } from "../psd/gate";
import { GateLogic } from "../psd/gate-logic";

// ─── Mock Sanity client ──────────────────────────────────────────────────────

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

vi.mock("@sanity/client", () => ({
  createClient: () => ({
    transaction: mockTransaction,
    patch: mockClientPatch,
    create: mockCreate,
    getDocument: mockGetDocument,
    fetch: mockClientFetch,
    delete: mockClientDelete,
  }),
}));

// ─── Test layer ──────────────────────────────────────────────────────────────

const makeTestLayer = (
  gate: Layer.Layer<PsdGateService> = PsdGateService.layerMemory(),
) => {
  const envLayer = makeTestEnvLayer({
    PSD_CACHE: {
      get: vi.fn().mockResolvedValue(null),
      put: vi.fn().mockResolvedValue(undefined),
    } as unknown as KVNamespace,
    SANITY_PROJECT_ID: "test-project",
    SANITY_WEBHOOK_SECRET: "",
  });
  return SanityMutationLive.pipe(
    Layer.provide(gate),
    Layer.provide(KvCacheService.layer),
    Layer.provideMerge(envLayer),
  );
};

const run = <A>(
  effect: Effect.Effect<A, SanityMutationError, SanityMutation>,
) => {
  return Effect.runPromise(Effect.provide(effect, makeTestLayer()));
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
        const mutation = yield* SanityMutation;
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
        const mutation = yield* SanityMutation;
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
          const mutation = yield* SanityMutation;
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
        const mutation = yield* SanityMutation;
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
        const mutation = yield* SanityMutation;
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
        const mutation = yield* SanityMutation;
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
        const mutation = yield* SanityMutation;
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
        const mutation = yield* SanityMutation;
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
        const mutation = yield* SanityMutation;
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
        yield* (yield* SanityMutation).upsertPlayer(doc);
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
    mockGetDocument.mockResolvedValueOnce({ ...storedPlayer, archived: true });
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
        yield* (yield* SanityMutation).upsertStaff({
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
        yield* (yield* SanityMutation).upsertTeam(team);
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
        const mutation = yield* SanityMutation;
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
        const mutation = yield* SanityMutation;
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
          const mutation = yield* SanityMutation;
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

// ─── uploadPlayerImage ──────────────────────────────────────────────────────

describe("uploadPlayerImage", () => {
  it("uploads image and patches player doc on success", async () => {
    const imageBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    // First call: PSD image fetch
    fetchSpy.mockResolvedValueOnce(
      new Response(imageBytes, {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      }),
    );

    // Second call: Sanity asset upload
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ document: { _id: "image-abc123" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    await run(
      Effect.gen(function* () {
        const mutation = yield* SanityMutation;
        yield* mutation.uploadPlayerImage(
          "42",
          "https://kcvv.prosoccerdata.com/img/player.jpg?profileAccessKey=abc",
          "https://kcvv.prosoccerdata.com/img/player.jpg?v=1",
        );
      }),
    );

    // PSD image was fetched
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://kcvv.prosoccerdata.com/img/player.jpg?profileAccessKey=abc",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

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

    fetchSpy.mockRestore();
  });

  it("rejects non-HTTPS image URLs", async () => {
    const result = await Effect.runPromise(
      Effect.result(
        Effect.gen(function* () {
          const mutation = yield* SanityMutation;
          yield* mutation.uploadPlayerImage(
            "123",
            "http://evil.com/img.jpg",
            "http://evil.com/img.jpg",
          );
        }).pipe(Effect.provide(makeTestLayer())),
      ),
    );

    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure).toBeInstanceOf(SanityMutationError);
      expect(result.failure.message).toContain("not allowed");
    }
  });

  it("rejects image URLs from wrong host", async () => {
    const result = await Effect.runPromise(
      Effect.result(
        Effect.gen(function* () {
          const mutation = yield* SanityMutation;
          yield* mutation.uploadPlayerImage(
            "123",
            "https://wrong-host.com/img.jpg",
            "https://wrong-host.com/img.jpg",
          );
        }).pipe(Effect.provide(makeTestLayer())),
      ),
    );

    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure).toBeInstanceOf(SanityMutationError);
      expect(result.failure.message).toContain("not allowed");
    }
  });

  it("skips upload and patch when bytes match the PSD placeholder SHA-1 (#1895)", async () => {
    // Build a 20-byte buffer that hex-encodes to PSD_PLACEHOLDER_IMAGE_SHA1
    // so the SHA-1 digest call returns the known placeholder hash.
    const placeholderHashBytes = Uint8Array.from({ length: 20 }, (_, i) =>
      parseInt(PSD_PLACEHOLDER_IMAGE_SHA1.slice(i * 2, i * 2 + 2), 16),
    );
    const digestSpy = vi
      .spyOn(crypto.subtle, "digest")
      .mockResolvedValueOnce(placeholderHashBytes.buffer);

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    // Only one fetch is expected (PSD); the Sanity upload must NOT fire.
    fetchSpy.mockResolvedValueOnce(
      new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      }),
    );

    const patchCallsBefore = mockClientPatch.mock.calls.length;

    await run(
      Effect.gen(function* () {
        const mutation = yield* SanityMutation;
        yield* mutation.uploadPlayerImage(
          "42",
          "https://kcvv.prosoccerdata.com/img/placeholder.jpg?profileAccessKey=abc",
          "https://kcvv.prosoccerdata.com/img/placeholder.jpg?v=1",
        );
      }),
    );

    expect(digestSpy).toHaveBeenCalledTimes(1);
    expect(digestSpy).toHaveBeenCalledWith("SHA-1", expect.any(ArrayBuffer));
    // Exactly one fetch (PSD) — Sanity upload was never invoked
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // psdImage patch was NOT issued
    expect(mockClientPatch.mock.calls.length).toBe(patchCallsBefore);

    digestSpy.mockRestore();
    fetchSpy.mockRestore();
  });

  it("uploads + patches when bytes do NOT match the PSD placeholder SHA-1", async () => {
    // Force the digest to return a non-placeholder hash (all zeros) so the
    // skip branch does not fire and the upload path runs to completion.
    const nonPlaceholderHashBytes = new Uint8Array(20);
    const digestSpy = vi
      .spyOn(crypto.subtle, "digest")
      .mockResolvedValueOnce(nonPlaceholderHashBytes.buffer);

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    fetchSpy.mockResolvedValueOnce(
      new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      }),
    );
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ document: { _id: "image-real-bytes" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    await run(
      Effect.gen(function* () {
        const mutation = yield* SanityMutation;
        yield* mutation.uploadPlayerImage(
          "99",
          "https://kcvv.prosoccerdata.com/img/real.jpg?profileAccessKey=xyz",
          "https://kcvv.prosoccerdata.com/img/real.jpg?v=1",
        );
      }),
    );

    // PSD fetch + Sanity upload both happened
    expect(fetchSpy).toHaveBeenCalledTimes(2);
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

    digestSpy.mockRestore();
    fetchSpy.mockRestore();
  });

  it("takes the upload-failure path and writes no reference when the response has no document._id (#3876)", async () => {
    const digestSpy = vi
      .spyOn(crypto.subtle, "digest")
      .mockResolvedValueOnce(new Uint8Array(20).buffer);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    fetchSpy.mockResolvedValueOnce(
      new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      }),
    );
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ document: {} }), { status: 200 }),
    );

    const result = await Effect.runPromise(
      Effect.result(
        Effect.gen(function* () {
          const mutation = yield* SanityMutation;
          yield* mutation.uploadPlayerImage(
            "99",
            "https://kcvv.prosoccerdata.com/img/real.jpg?profileAccessKey=xyz",
            "https://kcvv.prosoccerdata.com/img/real.jpg?v=1",
          );
        }).pipe(Effect.provide(makeTestLayer())),
      ),
    );

    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure).toBeInstanceOf(SanityMutationError);
      expect(result.failure.message).toContain("Failed to upload image");
    }
    expect(mockClientPatch).not.toHaveBeenCalled();

    digestSpy.mockRestore();
    fetchSpy.mockRestore();
  });

  describe("a stalled response body (#3884)", () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    const PSD_IMAGE =
      "https://kcvv.prosoccerdata.com/img/stall.jpg?profileAccessKey=abc";

    /** Headers arrive at once; the body read only ends when the request's
     * signal aborts, like a body stream cut by `AbortController.abort()`. */
    const stalledBody = (init: RequestInit | undefined) =>
      new Promise<never>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError")),
        );
      });

    const runStalled = async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const outcome = Effect.runPromise(
        Effect.result(
          Effect.gen(function* () {
            const mutation = yield* SanityMutation;
            yield* mutation.uploadPlayerImage("77", PSD_IMAGE, PSD_IMAGE);
          }).pipe(Effect.provide(makeTestLayer())),
        ),
      );
      // Let the run reach the stalled read (the 10 s timer is armed on the
      // way), then jump the fake clock past it. Nothing waits in real time.
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(10_000);
      // A hung run never settles: report that as a plain assertion failure.
      return Promise.race([outcome, Promise.resolve("hung" as const)]);
    };

    it("fails the Sanity upload with a SanityMutationError after 10 s", async () => {
      vi.spyOn(crypto.subtle, "digest").mockResolvedValueOnce(
        new Uint8Array(20).buffer,
      );
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      fetchSpy.mockResolvedValueOnce(
        new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        }),
      );
      fetchSpy.mockImplementationOnce(async (_url, init) => {
        const res = new Response(null, { status: 200 });
        vi.spyOn(res, "json").mockImplementation(() => stalledBody(init));
        return res;
      });

      const result = await runStalled();

      expect(result).not.toBe("hung");
      if (result === "hung") return;
      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure).toBeInstanceOf(SanityMutationError);
        expect(result.failure.message).toContain("Failed to upload image");
      }
    });

    it("fails the Sanity upload when the error body of a non-OK response stalls", async () => {
      vi.spyOn(crypto.subtle, "digest").mockResolvedValueOnce(
        new Uint8Array(20).buffer,
      );
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      fetchSpy.mockResolvedValueOnce(
        new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        }),
      );
      fetchSpy.mockImplementationOnce(async (_url, init) => {
        const res = new Response(null, { status: 500 });
        vi.spyOn(res, "text").mockImplementation(() => stalledBody(init));
        return res;
      });

      const result = await runStalled();

      expect(result).not.toBe("hung");
      if (result === "hung") return;
      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure).toBeInstanceOf(SanityMutationError);
      }
    });

    it("fails the PSD image download when its body stalls", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      fetchSpy.mockImplementationOnce(async (_url, init) => {
        const res = new Response(null, {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        });
        vi.spyOn(res, "arrayBuffer").mockImplementation(() =>
          stalledBody(init),
        );
        return res;
      });

      const result = await runStalled();

      expect(result).not.toBe("hung");
      if (result === "hung") return;
      expect(result._tag).toBe("Failure");
      if (result._tag === "Failure") {
        expect(result.failure).toBeInstanceOf(SanityMutationError);
        expect(result.failure.message).toContain(
          "Failed to download PSD image",
        );
      }
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it("cancels the body of a non-OK PSD response", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      const cancel = vi.fn(async () => undefined);
      fetchSpy.mockImplementationOnce(async () => {
        const res = new Response("nope", { status: 503 });
        vi.spyOn(res.body!, "cancel").mockImplementation(cancel);
        return res;
      });

      const result = await run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutation;
          return yield* Effect.result(
            mutation.uploadPlayerImage("77", PSD_IMAGE, PSD_IMAGE),
          );
        }),
      );

      expect(result._tag).toBe("Failure");
      expect(cancel).toHaveBeenCalledTimes(1);
    });
  });

  it("rejects invalid URLs", async () => {
    const result = await Effect.runPromise(
      Effect.result(
        Effect.gen(function* () {
          const mutation = yield* SanityMutation;
          yield* mutation.uploadPlayerImage("123", "not-a-url", "not-a-url");
        }).pipe(Effect.provide(makeTestLayer())),
      ),
    );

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

const mockUploadResponses = (newAssetId: string) => {
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  fetchSpy.mockResolvedValueOnce(
    new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
      status: 200,
      headers: { "content-type": "image/jpeg" },
    }),
  );
  fetchSpy.mockResolvedValueOnce(
    new Response(JSON.stringify({ document: { _id: newAssetId } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );
  return fetchSpy;
};

const lastPatchObject = () =>
  mockClientPatch.mock.results[mockClientPatch.mock.results.length - 1]!.value;

describe("portrait download takes a gate token (#3469)", () => {
  it("calls acquireToken before the PSD fetch", async () => {
    const order: string[] = [];
    const logic = new GateLogic({ ratePerSecond: 1e9 });
    vi.spyOn(logic, "acquireToken").mockImplementation(async () => {
      order.push("acquireToken");
    });
    const gate = PsdGateService.layerMemory(logic);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    fetchSpy.mockImplementationOnce((async (url: string) => {
      order.push(`fetch:${url.split("?")[0]}`);
      return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      });
    }) as unknown as typeof fetch);
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ document: { _id: "image-new" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    await Effect.runPromise(
      Effect.gen(function* () {
        const mutation = yield* SanityMutation;
        yield* mutation.uploadPlayerImage("42", PSD_URL, STABLE_URL);
      }).pipe(Effect.provide(makeTestLayer(gate))),
    );

    expect(order[0]).toBe("acquireToken");
    expect(order[1]).toBe(
      "fetch:https://kcvv.prosoccerdata.com/img/player.jpg",
    );
    fetchSpy.mockRestore();
  });
});

describe("unsetPlayerImage / unsetStaffImage (#3469)", () => {
  it("unsets psdImage + psdImageUrl and deletes the asset nothing references", async () => {
    mockGetDocument.mockResolvedValueOnce(storedImage("image-old"));
    mockClientFetch.mockResolvedValueOnce(0);

    await run(
      Effect.gen(function* () {
        const mutation = yield* SanityMutation;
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
        const mutation = yield* SanityMutation;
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
        const mutation = yield* SanityMutation;
        yield* mutation.unsetPlayerImage("42");
      }),
    );

    expect(mockClientDelete).not.toHaveBeenCalled();
  });

  it("makes no patch when psdImageUrl is already unset", async () => {
    mockGetDocument.mockResolvedValueOnce({ _id: "player-psd-42" });

    await run(
      Effect.gen(function* () {
        const mutation = yield* SanityMutation;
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
          const mutation = yield* SanityMutation;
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
          const mutation = yield* SanityMutation;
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
        const mutation = yield* SanityMutation;
        yield* mutation.unsetStaffImage("8");
      }),
    );

    expect(mockGetDocument).toHaveBeenCalledWith("staffMember-psd-8");
    expect(mockClientPatch).toHaveBeenCalledWith("staffMember-psd-8");
  });
});

describe("superseded portrait assets (#3469)", () => {
  it("deletes the previous asset after a re-upload when nothing references it", async () => {
    mockGetDocument.mockResolvedValueOnce(storedImage("image-old"));
    mockClientFetch.mockResolvedValueOnce(0);
    const fetchSpy = mockUploadResponses("image-new");

    await run(
      Effect.gen(function* () {
        const mutation = yield* SanityMutation;
        yield* mutation.uploadPlayerImage("42", PSD_URL, STABLE_URL);
      }),
    );

    expect(mockClientFetch).toHaveBeenCalledWith(
      "count(*[references($assetId)])",
      { assetId: "image-old" },
      { perspective: "raw" },
    );
    expect(mockClientDelete).toHaveBeenCalledExactlyOnceWith("image-old");
    fetchSpy.mockRestore();
  });

  it("keeps the previous asset when it is still referenced", async () => {
    mockGetDocument.mockResolvedValueOnce(storedImage("image-old"));
    mockClientFetch.mockResolvedValueOnce(2);
    const fetchSpy = mockUploadResponses("image-new");

    await run(
      Effect.gen(function* () {
        const mutation = yield* SanityMutation;
        yield* mutation.uploadPlayerImage("42", PSD_URL, STABLE_URL);
      }),
    );

    expect(mockClientDelete).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("never deletes the asset it just uploaded (Sanity dedups identical bytes)", async () => {
    mockGetDocument.mockResolvedValueOnce(storedImage("image-same"));
    const fetchSpy = mockUploadResponses("image-same");

    await run(
      Effect.gen(function* () {
        const mutation = yield* SanityMutation;
        yield* mutation.uploadPlayerImage("42", PSD_URL, STABLE_URL);
      }),
    );

    expect(mockClientFetch).not.toHaveBeenCalled();
    expect(mockClientDelete).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("still succeeds when deleting the previous asset fails", async () => {
    mockGetDocument.mockResolvedValueOnce(storedImage("image-old"));
    mockClientDelete.mockRejectedValueOnce(new Error("boom"));
    const fetchSpy = mockUploadResponses("image-new");

    await expect(
      run(
        Effect.gen(function* () {
          const mutation = yield* SanityMutation;
          yield* mutation.uploadPlayerImage("42", PSD_URL, STABLE_URL);
        }),
      ),
    ).resolves.toBeUndefined();
    fetchSpy.mockRestore();
  });

  it("treats the PSD placeholder as no portrait: unsets a stored image", async () => {
    mockGetDocument.mockResolvedValueOnce(storedImage("image-old"));
    const placeholderHashBytes = Uint8Array.from({ length: 20 }, (_, i) =>
      parseInt(PSD_PLACEHOLDER_IMAGE_SHA1.slice(i * 2, i * 2 + 2), 16),
    );
    const digestSpy = vi
      .spyOn(crypto.subtle, "digest")
      .mockResolvedValueOnce(placeholderHashBytes.buffer);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    fetchSpy.mockResolvedValueOnce(
      new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      }),
    );

    await run(
      Effect.gen(function* () {
        const mutation = yield* SanityMutation;
        yield* mutation.uploadPlayerImage("42", PSD_URL, STABLE_URL);
      }),
    );

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(lastPatchObject().unset).toHaveBeenCalledWith([
      "psdImage",
      "psdImageUrl",
    ]);
    expect(mockClientDelete).toHaveBeenCalledWith("image-old");
    digestSpy.mockRestore();
    fetchSpy.mockRestore();
  });
});

// ─── uploadStaffImage (#2895) — mirrors uploadPlayerImage's own tests ───────

describe("uploadStaffImage", () => {
  it("uploads image and patches staffMember doc on success", async () => {
    const imageBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    // First call: PSD image fetch
    fetchSpy.mockResolvedValueOnce(
      new Response(imageBytes, {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      }),
    );

    // Second call: Sanity asset upload
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ document: { _id: "image-staff-abc" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    await run(
      Effect.gen(function* () {
        const mutation = yield* SanityMutation;
        yield* mutation.uploadStaffImage(
          "8001",
          "https://kcvv.prosoccerdata.com/img/staff.jpg?profileAccessKey=abc",
          "https://kcvv.prosoccerdata.com/img/staff.jpg?v=1",
        );
      }),
    );

    // PSD image was fetched
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://kcvv.prosoccerdata.com/img/staff.jpg?profileAccessKey=abc",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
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

    fetchSpy.mockRestore();
  });

  it("skips upload and patch when bytes match the PSD placeholder SHA-1", async () => {
    const placeholderHashBytes = Uint8Array.from({ length: 20 }, (_, i) =>
      parseInt(PSD_PLACEHOLDER_IMAGE_SHA1.slice(i * 2, i * 2 + 2), 16),
    );
    const digestSpy = vi
      .spyOn(crypto.subtle, "digest")
      .mockResolvedValueOnce(placeholderHashBytes.buffer);

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    fetchSpy.mockResolvedValueOnce(
      new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      }),
    );

    const patchCallsBefore = mockClientPatch.mock.calls.length;

    await run(
      Effect.gen(function* () {
        const mutation = yield* SanityMutation;
        yield* mutation.uploadStaffImage(
          "8001",
          "https://kcvv.prosoccerdata.com/img/placeholder.jpg?profileAccessKey=abc",
          "https://kcvv.prosoccerdata.com/img/placeholder.jpg?v=1",
        );
      }),
    );

    expect(digestSpy).toHaveBeenCalledTimes(1);
    // Exactly one fetch (PSD) — Sanity upload was never invoked
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // psdImage patch was NOT issued — the staff-detail name fallback renders
    expect(mockClientPatch.mock.calls.length).toBe(patchCallsBefore);

    digestSpy.mockRestore();
    fetchSpy.mockRestore();
  });

  it("uploads + patches when bytes do NOT match the PSD placeholder SHA-1", async () => {
    const nonPlaceholderHashBytes = new Uint8Array(20);
    const digestSpy = vi
      .spyOn(crypto.subtle, "digest")
      .mockResolvedValueOnce(nonPlaceholderHashBytes.buffer);

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    fetchSpy.mockResolvedValueOnce(
      new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      }),
    );
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ document: { _id: "image-staff-real" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    await run(
      Effect.gen(function* () {
        const mutation = yield* SanityMutation;
        yield* mutation.uploadStaffImage(
          "9002",
          "https://kcvv.prosoccerdata.com/img/real.jpg?profileAccessKey=xyz",
          "https://kcvv.prosoccerdata.com/img/real.jpg?v=1",
        );
      }),
    );

    expect(fetchSpy).toHaveBeenCalledTimes(2);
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

    digestSpy.mockRestore();
    fetchSpy.mockRestore();
  });

  it("rejects image URLs from wrong host, same as uploadPlayerImage", async () => {
    const result = await Effect.runPromise(
      Effect.result(
        Effect.gen(function* () {
          const mutation = yield* SanityMutation;
          yield* mutation.uploadStaffImage(
            "123",
            "https://wrong-host.com/img.jpg",
            "https://wrong-host.com/img.jpg",
          );
        }).pipe(Effect.provide(makeTestLayer())),
      ),
    );

    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure).toBeInstanceOf(SanityMutationError);
      expect(result.failure.message).toContain("not allowed");
    }
  });
});
