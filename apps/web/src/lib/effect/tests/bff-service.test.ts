import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { inspect } from "node:util";
import { Effect } from "effect";
import { BffError, BffService } from "../bff-service";
import { isPermanentBffFailure } from "../classify-bff-failure";

// Minimal fixture that satisfies the Match schema from @kcvv/api-contract.
// date/time must be ISO strings because JSON.stringify converts Date objects.
const sampleMatch = {
  id: 1,
  date: "2025-09-01T15:00:00.000Z",
  time: "15:00",
  venue: undefined,
  home_team: {
    id: 10,
    name: "KCVV Elewijt",
    score: undefined,
    logo: undefined,
  },
  away_team: { id: 20, name: "Opponent FC", score: undefined, logo: undefined },
  status: "scheduled",
  competition: "LEAGUE",
};

const sampleRankingTable = {
  competition_id: 222464,
  competition_name: "3de Afdeling Voetb Vl A",
  entries: [
    {
      position: 1,
      team_id: 10,
      team_name: "KCVV Elewijt",
      team_logo: "https://example.com/logo.png",
      played: 5,
      won: 4,
      drawn: 1,
      lost: 0,
      goals_for: 10,
      goals_against: 3,
      goal_difference: 7,
      points: 13,
      form: undefined,
    },
  ],
};

const mockFetchWith = (data: unknown, status = 200) => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify(data), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
    ),
  );
};

/** Like `mockFetchWith`, but the caller controls the raw body text —
 * for reproducing an empty or non-JSON body on a declared-error status. */
const mockFetchWithRawBody = (body: string, status: number) => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(body, { status })),
  );
};

/**
 * Runs `bff.getRanking(1)` against whatever `fetch` stub is currently
 * installed and reports both how the failure classifies (per
 * `isPermanentBffFailure`) and its `_tag`, mirroring
 * `classify-bff-failure.test.ts`'s `runAndCatch` helper — but through the
 * real `BffService.layer` client rather than a synthetic fixture, so it
 * exercises the actual decode path a stale/misconfigured worker hits.
 */
const runRankingAndClassify = async (): Promise<{
  tag: unknown;
  permanent: boolean;
}> => {
  try {
    await Effect.runPromise(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* bff.getRanking(1);
      }).pipe(Effect.provide(BffService.layer)),
    );
  } catch (error) {
    const permanent = isPermanentBffFailure(error);
    // A rejected `runPromise` carries the failure itself: the tag is read off
    // it the same way the classifier reads it.
    const tag = (error as { _tag?: unknown } | undefined)?._tag;
    return { tag, permanent };
  }
  throw new Error("expected getRanking to fail");
};

describe("BffService", () => {
  beforeEach(() => {
    vi.stubEnv("KCVV_API_URL", "http://localhost:3001");
    vi.stubEnv("BFF_SHARED_SECRET", "test-bff-secret");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("getMatches calls /matches/:teamId and returns decoded matches", async () => {
    mockFetchWith([sampleMatch]);

    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* bff.getMatches(1);
      }).pipe(Effect.provide(BffService.layer)),
    );

    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.objectContaining({ href: expect.stringContaining("/matches/1") }),
      expect.any(Object),
    );
    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe(1);
    // Match.date is DateFromStringOrDate — it decodes to a real Date.
    expect(result[0]?.date).toBeInstanceOf(Date);
  });

  it("getNextMatches calls /matches/next", async () => {
    mockFetchWith([sampleMatch]);

    await Effect.runPromise(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* bff.getNextMatches();
      }).pipe(Effect.provide(BffService.layer)),
    );

    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.objectContaining({
        href: expect.stringContaining("/matches/next"),
      }),
      expect.any(Object),
    );
  });

  it("getMatchesWindow calls /matches/window", async () => {
    mockFetchWith([sampleMatch]);

    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* bff.getMatchesWindow();
      }).pipe(Effect.provide(BffService.layer)),
    );

    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.objectContaining({
        href: expect.stringContaining("/matches/window"),
      }),
      expect.any(Object),
    );
    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe(1);
  });

  it("getUpcomingMatches calls /matches/upcoming", async () => {
    mockFetchWith([sampleMatch]);

    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* bff.getUpcomingMatches();
      }).pipe(Effect.provide(BffService.layer)),
    );

    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.objectContaining({
        href: expect.stringContaining("/matches/upcoming"),
      }),
      expect.any(Object),
    );
    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe(1);
  });

  it("getMatchDetail calls /match/:matchId/detail", async () => {
    const sampleDetail = {
      ...sampleMatch,
      hasReport: false,
      lineup: undefined,
    };
    mockFetchWith(sampleDetail);

    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* bff.getMatchDetail(42);
      }).pipe(Effect.provide(BffService.layer)),
    );

    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.objectContaining({
        href: expect.stringContaining("/match/42/detail"),
      }),
      expect.any(Object),
    );
    expect(result.date).toBeInstanceOf(Date);
  });

  it("getRanking calls /ranking/:teamId and returns decoded tables", async () => {
    mockFetchWith([sampleRankingTable]);

    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* bff.getRanking(1);
      }).pipe(Effect.provide(BffService.layer)),
    );

    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.objectContaining({ href: expect.stringContaining("/ranking/1") }),
      expect.any(Object),
    );
    expect(result).toHaveLength(1);
    expect(result[0]?.competition_name).toBe("3de Afdeling Voetb Vl A");
    expect(result[0]?.entries[0]?.team_name).toBe("KCVV Elewijt");
  });

  it("maps a declared 503 to a transient BffError that names its upstream status, with exactly one BFF call", async () => {
    // The typed error reaches the call site un-flattened: anything that
    // flattens it to an opaque UnknownException would fall through to
    // "flattened". A 503 is a status `getMatches` declares (see
    // packages/api-contract/src/api/matches.ts), so this exercises a real
    // round-trip through the client's decode map -- the server-declared
    // status is read back off the response and the body decodes as the
    // matching HttpServiceUnavailable class, which the service maps to a
    // transient `BffError`. This is the only test in the suite that pins that
    // path for a non-404 declared error; see the test
    // below for the 404/HttpNotFound path, and the one after for what
    // happens on a status the endpoint does NOT declare.
    mockFetchWith(
      {
        error: "Service temporarily unavailable",
        _tag: "HttpServiceUnavailable",
      },
      503,
    );

    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* bff.getMatches(1).pipe(
          Effect.catchTag("BffError", (error) =>
            Effect.succeed([error.reason, error.upstreamStatus] as const),
          ),
          Effect.catch(() => Effect.succeed("flattened" as const)),
        );
      }).pipe(Effect.provide(BffService.layer)),
    );

    expect(result).toEqual(["transient", 503]);
    // One read, one BFF call — nothing retries or re-runs on the error path.
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  });

  it("an undeclared status surfaces as a transient BffError, not a decode error", async () => {
    // `getMatches` declares errors for 503/502/404 only (see
    // packages/api-contract/src/api/matches.ts), so a bare 500 -- which none
    // of those cover -- never reaches the declared error union at all. The
    // client's `HttpApiClient` surfaces it as `HttpClientError`
    // (`effect/http`'s one `HttpClientError` tag, reason `StatusCodeError`), not a
    // decode failure. This pins the mechanism the #2440 deploy-order section
    // relies on: an undecodable status surfaces as a `BffError` whose reason is
    // transient, so a page throws for ISR to retry.
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("", { status: 500 })),
    );

    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* bff.getMatches(1).pipe(
          Effect.catchTag("BffError", (error) => Effect.succeed(error.reason)),
          Effect.catch(() => Effect.succeed("flattened" as const)),
        );
      }).pipe(Effect.provide(BffService.layer)),
    );

    expect(result).toBe("transient");
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  });

  it("surfaces a missing match as a typed HttpNotFound at the call site", async () => {
    // The invariant behind `catchTag("HttpNotFound") → notFound()` at
    // wedstrijd/[matchId] (and the empty-array fallbacks at sitemap.ts,
    // ploegen/[slug]/wedstrijden, share, tegenstander).
    //
    // The wire status is 404, matching `HttpNotFound`'s declared status.
    // `packages/api-contract/src/schemas/http-errors.ts` attaches it as
    // `{ httpApiStatus }`, which is the annotation `effect/http-api`
    // actually reads to both serve and decode the
    // response — so the client's decode map has a 404 entry and this
    // resolves through the typed `HttpNotFound` branch below rather than
    // becoming a `BffError`.
    mockFetchWith({ error: "Not found", _tag: "HttpNotFound" }, 404);

    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* bff.getMatchDetail(999).pipe(
          Effect.catchTag("HttpNotFound", () =>
            Effect.succeed("not-found" as const),
          ),
          Effect.catch(() => Effect.succeed("flattened" as const)),
        );
      }).pipe(Effect.provide(BffService.layer)),
    );

    expect(result).toBe("not-found");
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  });

  it("propagates errors as Effect failures (not exceptions)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("", { status: 500 })),
    );

    const exit = await Effect.runPromiseExit(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* bff.getMatches(1);
      }).pipe(Effect.provide(BffService.layer)),
    );

    expect(exit._tag).toBe("Failure");
  });

  it("getRelated calls /related?id=xxx and returns decoded items", async () => {
    const sampleRelated = [
      {
        id: "doc-1",
        slug: "some-article",
        type: "article",
        score: 0.85,
        title: "Related Article",
        excerpt: "A related article excerpt",
      },
      {
        id: "doc-2",
        slug: "some-page",
        type: "page",
        score: 0.72,
        title: "Related Page",
        excerpt: "A related page excerpt",
      },
    ];
    mockFetchWith(sampleRelated);

    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* bff.getRelated("abc-123");
      }).pipe(Effect.provide(BffService.layer)),
    );

    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.objectContaining({
        href: expect.stringContaining("/related"),
      }),
      expect.any(Object),
    );
    expect(result).toHaveLength(2);
    expect(result[0]?.title).toBe("Related Article");
    expect(result[1]?.type).toBe("page");
  });

  it("getRelated passes limit param", async () => {
    mockFetchWith([]);

    await Effect.runPromise(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* bff.getRelated("abc-123", 2);
      }).pipe(Effect.provide(BffService.layer)),
    );

    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.objectContaining({
        href: expect.stringContaining("limit=2"),
      }),
      expect.any(Object),
    );
  });

  it("getPlayerStats calls /statistics/player/:memberId and returns decoded stats", async () => {
    const samplePlayerStats = {
      memberId: 42,
      teams: [
        {
          team: "A-team",
          gamesPlayed: 10,
          gamesWon: 5,
          gamesEqual: 3,
          gamesLost: 2,
          goals: 4,
          assists: 2,
          yellowCards: 1,
          redCards: 0,
          minutes: 900,
        },
      ],
    };
    mockFetchWith(samplePlayerStats);

    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* bff.getPlayerStats(42);
      }).pipe(Effect.provide(BffService.layer)),
    );

    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.objectContaining({
        href: expect.stringContaining("/statistics/player/42"),
      }),
      expect.any(Object),
    );
    expect(result.memberId).toBe(42);
    expect(result.teams).toHaveLength(1);
    expect(result.teams[0]?.goals).toBe(4);
  });

  it("sends the BFF shared secret as x-kcvv-bff-key on every request (#3485)", async () => {
    mockFetchWith([sampleMatch]);

    await Effect.runPromise(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* bff.getMatches(1);
      }).pipe(Effect.provide(BffService.layer)),
    );

    const init = vi.mocked(fetch).mock.calls[0]?.[1];
    expect(new Headers(init?.headers).get("x-kcvv-bff-key")).toBe(
      "test-bff-secret",
    );
  });

  it("maps a declared 502 to a transient BffError that names its upstream status", async () => {
    mockFetchWith({ error: "Bad gateway", _tag: "HttpBadGateway" }, 502);

    const failure = await Effect.runPromise(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* Effect.flip(bff.getMatches(1));
      }).pipe(Effect.provide(BffService.layer)),
    );

    expect(failure).toMatchObject({
      _tag: "BffError",
      reason: "transient",
      upstreamStatus: 502,
    });
  });

  it("a transport failure is transient and names no upstream status", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("down")));

    const failure = await Effect.runPromise(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* Effect.flip(bff.getMatches(1));
      }).pipe(Effect.provide(BffService.layer)),
    );

    expect(failure).toMatchObject({ _tag: "BffError", reason: "transient" });
    expect((failure as BffError).upstreamStatus).toBeUndefined();
  });

  it("keeps the shared secret out of a failure it raises, however it is printed", async () => {
    // The worker's empty 400 is the one failure whose original error (an
    // `HttpClientError` holding the request, and so `x-kcvv-bff-key`) used to
    // be kept as the cause. Node's `inspect` and `JSON.stringify` hide request
    // headers, but they stay reachable on the object: so none is kept.
    mockFetchWithRawBody("", 400);

    const failure = await Effect.runPromise(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* Effect.flip(bff.getRanking(1));
      }).pipe(Effect.provide(BffService.layer)),
    );

    expect(failure).toMatchObject({ _tag: "BffError", reason: "permanent" });
    const everyForm = [
      inspect(failure, { depth: null, showHidden: true }),
      JSON.stringify(failure),
      String(failure),
      (failure as BffError).message,
    ].join("\n");
    expect(everyForm).not.toContain("test-bff-secret");
    expect(everyForm).not.toContain("x-kcvv-bff-key");
    expect(typeof (failure as BffError).cause).toBe("string");
  });

  it("throws when BFF_SHARED_SECRET is missing", async () => {
    vi.stubEnv("BFF_SHARED_SECRET", "");

    await expect(
      Effect.runPromise(
        Effect.gen(function* () {
          const bff = yield* BffService;
          return yield* bff.getMatches(1);
        }).pipe(Effect.provide(BffService.layer)),
      ),
    ).rejects.toThrow(/BFF_SHARED_SECRET is not set/);
  });

  it("throws when KCVV_API_URL is missing", async () => {
    vi.stubEnv("KCVV_API_URL", "   ");

    await expect(
      Effect.runPromise(
        Effect.gen(function* () {
          const bff = yield* BffService;
          return yield* bff.getMatches(1);
        }).pipe(Effect.provide(BffService.layer)),
      ),
    ).rejects.toThrow(/KCVV_API_URL is not set/);
  });

  // #2924: fixing #2440 made `HttpNotFound` (and its 502/503/400 siblings) a
  // genuine decode-map entry keyed on status. A response whose status
  // matches one of those but whose body is NOT the BFF's own `{ error,
  // _tag }` shape — a stale/misconfigured worker's unmatched-route reply,
  // which is a normal state here (apps/api deploys prod-on-merge,
  // staging-on-PR-only) — used to fall through as an untyped, transient
  // `HttpClientError` (pre-#2440). After #2440 it decodes-fails against the
  // declared error schema and surfaces as a bare `SchemaError`, which
  // `BffService` maps to a permanent `BffError`, so `degradeIfPermanent` /
  // `isPermanentBffFailure` swallow it silently and forever instead of
  // throwing for ISR to retry. These cases must go back to transient without
  // making every `SchemaError` transient (that would re-break what #2440 and
  // its predecessors settled — see the two "stays permanent" cases below).
  describe("declared-status responses whose body is not the BFF's own shape (#2924)", () => {
    it("empty-body 404 classifies as transient, not permanent", async () => {
      mockFetchWithRawBody("", 404);

      const { tag, permanent } = await runRankingAndClassify();

      expect(permanent).toBe(false);
      expect(tag).toBe("BffError");
    });

    it("HTML-body 404 classifies as transient, not permanent", async () => {
      mockFetchWithRawBody("<html><body>404 Not Found</body></html>", 404);

      const { tag, permanent } = await runRankingAndClassify();

      expect(permanent).toBe(false);
      expect(tag).toBe("BffError");
    });

    it("empty-body 502 classifies as transient, not permanent (not 404-specific)", async () => {
      mockFetchWithRawBody("", 502);

      const { tag, permanent } = await runRankingAndClassify();

      expect(permanent).toBe(false);
      expect(tag).toBe("BffError");
    });

    it("the worker's empty 400 for a request it refused classifies as permanent, as its JSON 400 did", async () => {
      // The Effect 3 worker answered a refused request with a JSON 400 the
      // client read as `HttpApiDecodeError` (permanent: retrying the same bad
      // request cannot help). The worker now answers an empty 400; it must
      // classify the same way, as a permanent `BffError`.
      mockFetchWithRawBody("", 400);

      const { tag, permanent } = await runRankingAndClassify();
      expect(permanent).toBe(true);
      expect(tag).toBe("BffError");
    });

    it("a 400 whose body is not empty and not the BFF's own (a stale worker, a proxy page) stays transient", async () => {
      mockFetchWithRawBody("<html><body>400 Bad Request</body></html>", 400);

      const { tag, permanent } = await runRankingAndClassify();

      expect(permanent).toBe(false);
      expect(tag).toBe("BffError");
    });

    it("empty-body 500 (an undeclared status) still classifies as transient — unchanged", async () => {
      mockFetchWithRawBody("", 500);

      const { tag, permanent } = await runRankingAndClassify();

      expect(permanent).toBe(false);
      expect(tag).toBe("BffError");
    });

    it("a genuine BFF error body still decodes to its typed class and classifies as permanent — unchanged", async () => {
      mockFetchWith({ error: "Not found", _tag: "HttpNotFound" }, 404);

      const { tag, permanent } = await runRankingAndClassify();

      expect(permanent).toBe(true);
      expect(tag).toBe("HttpNotFound");
    });

    it("a wrong-version body (right _tag, missing the required `error` field) classifies as transient, not permanent", async () => {
      // An older deploy's HttpNotFound body — has the right _tag but not
      // this contract's required `error` field. A `_tag`-presence check
      // alone would wave this through to HttpApiClient's real decode, where
      // it fails and reintroduces the exact silent-permanent-degrade #2924
      // exists to fix. This is the stale-worker scenario just as much as an
      // empty body is: the worker is running an older contract version.
      mockFetchWith({ _tag: "HttpNotFound", message: "not found" }, 404);

      const { tag, permanent } = await runRankingAndClassify();

      expect(permanent).toBe(false);
      expect(tag).toBe("BffError");
    });

    it("a success-status body that fails the success schema stays permanent — unchanged", async () => {
      // 200, but shaped nothing like RankingTableArray. This is a real
      // contract-mismatch SchemaError (this deploy can't decode a genuine BFF
      // response) and must NOT be reclassified by the #2924 fix — only the
      // declared-error-status guard above changes.
      mockFetchWith({ not: "a ranking table" }, 200);

      const { tag, permanent } = await runRankingAndClassify();

      expect(permanent).toBe(true);
      expect(tag).toBe("BffError");
    });
  });

  it("getOpponentHistory calls /matches/opponent/:teamId/:clubId", async () => {
    mockFetchWith({
      opponent: { id: 20, name: "Opponent FC" },
      summary: { wins: 1, draws: 0, losses: 0, goalsFor: 2, goalsAgainst: 0 },
      matches: [],
    });

    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* bff.getOpponentHistory(1, 20);
      }).pipe(Effect.provide(BffService.layer)),
    );

    expect(result.opponent.name).toBe("Opponent FC");
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  });

  it("a BffError says its reason and its cause in its message", () => {
    expect(new BffError({ reason: "transient", cause: "boom" }).message).toBe(
      "BFF read failed (transient): boom",
    );
  });

  describe("layerTest", () => {
    it("answers the reads it is given, and a page test fails one with a BffError", async () => {
      const failing = BffService.layerTest({
        getMatches: () => Effect.succeed([]),
        getRanking: () => Effect.fail(new BffError({ reason: "permanent" })),
      });

      const [matches, ranking] = await Effect.runPromise(
        Effect.gen(function* () {
          const bff = yield* BffService;
          return [
            yield* bff.getMatches(1),
            yield* Effect.flip(bff.getRanking(1)),
          ] as const;
        }).pipe(Effect.provide(failing)),
      );

      expect(matches).toEqual([]);
      expect(ranking).toMatchObject({ _tag: "BffError", reason: "permanent" });
    });

    it("dies with a defect that names a read it was not given an answer for", async () => {
      await expect(
        Effect.runPromise(
          Effect.gen(function* () {
            const bff = yield* BffService;
            return yield* bff.getNextMatches();
          }).pipe(Effect.provide(BffService.layerTest())),
        ),
      ).rejects.toThrow(/no answer for getNextMatches/);
    });
  });
});
