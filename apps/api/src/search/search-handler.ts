import { Effect } from "effect";
import { SearchResultType } from "@kcvv/api-contract";
import type { SearchRequest, SearchResponse } from "@kcvv/api-contract";
import type { EmbeddingError, EmbeddingServiceInterface } from "./embedding";
import type { VectorizeError, VectorizeServiceInterface } from "./vectorize";
import type { AiAnswerServiceInterface } from "./ai-answer";

export const MIN_SCORE = 0.35;
export const LLM_SCORE_THRESHOLD = 0.5;

export type SearchError = EmbeddingError | VectorizeError;

/** Whether a search asks the LLM for an answer: only when its best result
 * scores at least LLM_SCORE_THRESHOLD. Results come best-first. */
export const asksForAnswer = (
  results: (typeof SearchResponse.Type)["results"],
): boolean => (results[0]?.score ?? 0) >= LLM_SCORE_THRESHOLD;

/**
 * The types the response contract admits. Vectorize outlives the schema: a
 * retired type's vectors stay until something names them, and one of those
 * rows fails the entire SearchResponse. Drop the row, keep the search.
 *
 * A row with no `type` at all is dropped too — the metadata is the only writer
 * of that slot, so an absent one has no value to stand in for it.
 */
const RESULT_TYPES = new Set<string>(SearchResultType.literals);

const isResultType = (
  value: string | undefined,
): value is typeof SearchResultType.Type =>
  value !== undefined && RESULT_TYPES.has(value);

const TYPE_FILTER: Record<string, string> = {
  responsibility: "responsibility",
  article: "article",
  general: "page",
};

/** The services a search uses: the group reads them once and hands them in (#3956). */
export interface SearchServices {
  readonly embedding: EmbeddingServiceInterface;
  readonly vectorize: VectorizeServiceInterface;
  readonly aiAnswer: AiAnswerServiceInterface;
}

export const handleSearch = (
  { embedding, vectorize, aiAnswer }: SearchServices,
  request: typeof SearchRequest.Type,
): Effect.Effect<typeof SearchResponse.Type, SearchError> =>
  Effect.gen(function* () {
    const vector = yield* embedding.embed(request.query);

    const filter = request.type
      ? { type: TYPE_FILTER[request.type] ?? request.type }
      : undefined;

    // Over-fetch, then slice: the index holds types this response does not
    // admit (galleries, #3338), and `isResultType` drops them AFTER topK, so
    // asking for exactly `limit` would let them eat the limit. 50 is
    // Vectorize's topK ceiling with `returnMetadata: "all"` (20 before
    // 2026-03-16); the contract's `limit` of at most 10 stays below it.
    const matches = yield* vectorize.query(vector, {
      topK: Math.min(request.limit * 2, 50),
      returnMetadata: "all",
      ...(filter ? { filter } : {}),
    });

    const results = matches
      .flatMap((m) => {
        const type = m.metadata?.["type"];
        if (m.score < MIN_SCORE || !isResultType(type)) return [];

        return [
          {
            id: m.id,
            slug: m.metadata?.["slug"] ?? "",
            type,
            score: m.score,
            title: m.metadata?.["title"] ?? "",
            excerpt: m.metadata?.["excerpt"] ?? "",
          },
        ];
      })
      .slice(0, request.limit);

    const answer: string | undefined = asksForAnswer(results)
      ? yield* aiAnswer
          .generateAnswer(
            request.query,
            results
              .slice(0, 3)
              .map((r, i) => `${i + 1}. ${r.title}: ${r.excerpt}`)
              .join("\n"),
          )
          .pipe(Effect.catch(() => Effect.succeed(undefined)))
      : undefined;

    return { results, ...(answer ? { answer } : {}) };
  });
