import { describe, it, expect, vi } from "vitest";
import { Effect, Layer } from "effect";
import {
  handleSearch as handleSearchWith,
  MIN_SCORE,
  LLM_SCORE_THRESHOLD,
} from "../search-handler";
import {
  EmbeddingService,
  EmbeddingError,
  type EmbeddingServiceInterface,
} from "../embedding";
import {
  VectorizeService,
  VectorizeError,
  type VectorizeServiceInterface,
  type VectorizeMatch,
} from "../vectorize";
import {
  AiAnswerService,
  AiAnswerError,
  type AiAnswerServiceInterface,
} from "../ai-answer";

/** `handleSearch` over services given as layers: the group reads them once, a test does the same here. */
const handleSearch = (request: Parameters<typeof handleSearchWith>[1]) =>
  Effect.gen(function* () {
    return yield* handleSearchWith(
      {
        embedding: yield* EmbeddingService,
        vectorize: yield* VectorizeService,
        aiAnswer: yield* AiAnswerService,
      },
      request,
    );
  });

const FAKE_VECTOR = Array(1024).fill(0.1);

const makeEmbeddingMock = (): EmbeddingServiceInterface => {
  return { embed: () => Effect.succeed(FAKE_VECTOR) };
};

const makeVectorizeMock = (
  matches: VectorizeMatch[],
): VectorizeServiceInterface => {
  return {
    upsert: () => Effect.succeed(undefined),
    query: () => Effect.succeed(matches),
    getByIds: () => Effect.succeed([]),
    deleteByIds: () => Effect.succeed(undefined as void),
  };
};

const makeAiAnswerMock = (answer?: string): AiAnswerServiceInterface => {
  return {
    generateAnswer: () => Effect.succeed(answer),
    guessTeam: () => Effect.succeed(null),
  };
};

const provideAllServices = <A, E>(
  effect: Effect.Effect<
    A,
    E,
    EmbeddingService | VectorizeService | AiAnswerService
  >,
  opts: {
    matches?: VectorizeMatch[];
    aiAnswer?: string;
    aiService?: AiAnswerServiceInterface;
  } = {},
) => {
  return effect.pipe(
    Effect.provide(Layer.succeed(EmbeddingService, makeEmbeddingMock())),
    Effect.provide(
      Layer.succeed(VectorizeService, makeVectorizeMock(opts.matches ?? [])),
    ),
    Effect.provide(
      Layer.succeed(
        AiAnswerService,
        opts.aiService ?? makeAiAnswerMock(opts.aiAnswer),
      ),
    ),
  );
};

const makeHit = (id: string, score: number): VectorizeMatch => ({
  id,
  score,
  metadata: {
    slug: id,
    type: "responsibility",
    title: id,
    excerpt: `Excerpt for ${id}`,
  },
});

describe("handleSearch", () => {
  it("returns ranked results", async () => {
    const result = await Effect.runPromise(
      provideAllServices(
        handleSearch({ query: "wie regelt de kantine", limit: 5 }),
        {
          matches: [
            {
              id: "doc-abc",
              score: 0.95,
              metadata: {
                slug: "kantine-evenementen",
                type: "responsibility",
                title: "Kantine",
                excerpt: "De kantine...",
              },
            },
          ],
          aiAnswer: "De kantine wordt beheerd door...",
        },
      ),
    );

    expect(result.results).toHaveLength(1);
    expect(result.results[0]!.slug).toBe("kantine-evenementen");
    expect(result.results[0]!.score).toBe(0.95);
  });

  it("drops a vector whose type the response contract no longer admits", async () => {
    const result = await Effect.runPromise(
      provideAllServices(handleSearch({ query: "transfers", limit: 5 }), {
        matches: [
          makeHit("kept", 0.9),
          {
            id: "path-legacy",
            score: 0.88,
            metadata: {
              slug: "legacy",
              type: "responsibilityPath",
              title: "Legacy",
              excerpt: "Retired type still in the index",
            },
          },
        ],
      }),
    );

    expect(result.results.map((r) => r.id)).toEqual(["kept"]);
  });

  it("drops a vector that carries no type at all", async () => {
    const result = await Effect.runPromise(
      provideAllServices(handleSearch({ query: "transfers", limit: 5 }), {
        matches: [
          makeHit("kept", 0.9),
          {
            id: "no-type",
            score: 0.88,
            metadata: {
              slug: "untyped",
              title: "Untyped",
              excerpt: "Metadata never wrote a type",
            },
          },
        ],
      }),
    );

    expect(result.results.map((r) => r.id)).toEqual(["kept"]);
  });

  it("returns empty results when no matches", async () => {
    const result = await Effect.runPromise(
      provideAllServices(handleSearch({ query: "unknown", limit: 5 })),
    );
    expect(result.results).toHaveLength(0);
  });

  it(`filters results below MIN_SCORE (${MIN_SCORE})`, async () => {
    const result = await Effect.runPromise(
      provideAllServices(handleSearch({ query: "vague", limit: 5 }), {
        matches: [
          makeHit("low", MIN_SCORE - 0.2),
          makeHit("high", MIN_SCORE + 0.3),
        ],
      }),
    );

    expect(result.results.map((r) => r.id)).not.toContain("low");
    expect(result.results.map((r) => r.id)).toContain("high");
  });

  it("applies exact MIN_SCORE boundary: excludes 0.349, includes 0.35 and 0.351", async () => {
    const result = await Effect.runPromise(
      provideAllServices(handleSearch({ query: "test", limit: 10 }), {
        matches: [
          makeHit("below", 0.349),
          makeHit("at", 0.35),
          makeHit("above", 0.351),
        ],
      }),
    );

    const ids = result.results.map((r) => r.id);
    expect(ids, `MIN_SCORE is ${MIN_SCORE}`).not.toContain("below");
    expect(ids, `MIN_SCORE is ${MIN_SCORE}`).toContain("at");
    expect(ids, `MIN_SCORE is ${MIN_SCORE}`).toContain("above");
  });

  it("propagates EmbeddingError when embed fails", async () => {
    const result = await Effect.runPromise(
      Effect.result(
        handleSearch({ query: "test", limit: 5 }).pipe(
          Effect.provide(
            Layer.succeed(EmbeddingService, {
              embed: () =>
                Effect.fail(
                  new EmbeddingError({ message: "AI service unavailable" }),
                ),
            }),
          ),
          Effect.provide(
            Layer.succeed(VectorizeService, makeVectorizeMock([])),
          ),
          Effect.provide(Layer.succeed(AiAnswerService, makeAiAnswerMock())),
        ),
      ),
    );
    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("EmbeddingError");
    }
  });

  it("propagates VectorizeError when query fails", async () => {
    const result = await Effect.runPromise(
      Effect.result(
        handleSearch({ query: "test", limit: 5 }).pipe(
          Effect.provide(Layer.succeed(EmbeddingService, makeEmbeddingMock())),
          Effect.provide(
            Layer.succeed(VectorizeService, {
              upsert: () => Effect.succeed(undefined),
              query: () =>
                Effect.fail(
                  new VectorizeError({ message: "Vectorize unavailable" }),
                ),
              getByIds: () => Effect.succeed([]),
              deleteByIds: () => Effect.succeed(undefined as void),
            }),
          ),
          Effect.provide(Layer.succeed(AiAnswerService, makeAiAnswerMock())),
        ),
      ),
    );
    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure._tag).toBe("VectorizeError");
    }
  });

  it("does not let gallery matches eat the limit", async () => {
    const gallery = (id: string, score: number): VectorizeMatch => ({
      id,
      score,
      metadata: { slug: id, type: "gallery", title: id, excerpt: "" },
    });
    // The top 2 are galleries, which the response does not admit; a limit of
    // 2 must still return the 2 admitted hits behind them.
    const result = await Effect.runPromise(
      provideAllServices(handleSearch({ query: "stage", limit: 2 }), {
        matches: [
          gallery("g1", 0.9),
          gallery("g2", 0.8),
          makeHit("a", 0.7),
          makeHit("b", 0.6),
          makeHit("c", 0.5),
        ],
      }),
    );

    expect(result.results.map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("passes type filter to Vectorize query", async () => {
    const captured: { filter?: Record<string, string> } = {};
    const capturingVectorize: VectorizeServiceInterface = {
      upsert: () => Effect.succeed(undefined),
      query: (_vec, opts) =>
        Effect.sync(() => {
          captured.filter = opts.filter;
          return [];
        }),
      getByIds: () => Effect.succeed([]),
      deleteByIds: () => Effect.succeed(undefined as void),
    };

    await Effect.runPromise(
      handleSearch({ query: "test", type: "responsibility", limit: 5 }).pipe(
        Effect.provide(Layer.succeed(EmbeddingService, makeEmbeddingMock())),
        Effect.provide(Layer.succeed(VectorizeService, capturingVectorize)),
        Effect.provide(Layer.succeed(AiAnswerService, makeAiAnswerMock())),
      ),
    );

    expect(captured.filter?.["type"]).toBe("responsibility");
  });
});

describe("handleSearch — LLM answer", () => {
  it("includes answer when top score >= LLM_SCORE_THRESHOLD", async () => {
    const generateAnswer = vi.fn(() =>
      Effect.succeed(
        "De kantine wordt beheerd door de kantineverantwoordelijke." as
          string | undefined,
      ),
    );

    const result = await Effect.runPromise(
      provideAllServices(
        handleSearch({ query: "wie regelt de kantine", limit: 5 }),
        {
          matches: [
            makeHit("kantine", LLM_SCORE_THRESHOLD),
            makeHit("bar", MIN_SCORE + 0.05),
          ],
          aiService: { ...makeAiAnswerMock(), generateAnswer },
        },
      ),
    );

    expect(result.answer).toBe(
      "De kantine wordt beheerd door de kantineverantwoordelijke.",
    );
    expect(generateAnswer).toHaveBeenCalledOnce();
    expect(generateAnswer).toHaveBeenCalledWith(
      "wie regelt de kantine",
      expect.stringContaining("kantine"),
    );
  });

  it("omits answer when top score < LLM_SCORE_THRESHOLD", async () => {
    const generateAnswer = vi.fn(() =>
      Effect.succeed("should not appear" as string | undefined),
    );

    const result = await Effect.runPromise(
      provideAllServices(handleSearch({ query: "vague question", limit: 5 }), {
        matches: [makeHit("low", LLM_SCORE_THRESHOLD - 1e-6)],
        aiService: { ...makeAiAnswerMock(), generateAnswer },
      }),
    );

    expect(result.answer).toBeUndefined();
    expect(generateAnswer).not.toHaveBeenCalled();
  });

  it("returns results without answer when AI fails", async () => {
    const generateAnswer = vi.fn(() =>
      Effect.fail(new AiAnswerError({ message: "AI timeout" })),
    );

    const result = await Effect.runPromise(
      provideAllServices(handleSearch({ query: "kantine", limit: 5 }), {
        matches: [makeHit("kantine", LLM_SCORE_THRESHOLD)],
        aiService: { ...makeAiAnswerMock(), generateAnswer },
      }),
    );

    expect(result.results).toHaveLength(1);
    expect(result.answer).toBeUndefined();
    expect(generateAnswer).toHaveBeenCalledOnce();
  });
});
