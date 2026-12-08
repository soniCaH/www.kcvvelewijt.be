/**
 * `findRelatedArticles` over `SanityService.layerTest` (#3990): the rows are
 * typed by Sanity typegen, and a handler checks what the query sends.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
  findRelatedArticles,
  RELATED_ARTICLES_QUERY,
} from "../article.repository";
import {
  SanityService,
  type GroqCacheOptions,
} from "../../sanity/sanity-service";
import type { RELATED_ARTICLES_QUERY_RESULT } from "../../sanity/sanity.types";

const row: RELATED_ARTICLES_QUERY_RESULT[number] = {
  id: "article-1",
  title: "Zege tegen Perk",
  slug: "zege-tegen-perk",
  publishedAt: "2026-09-01T10:00:00Z",
  featured: false,
  tags: ["A-Ploeg"],
  coverImageUrl: null,
};

describe("findRelatedArticles", () => {
  it.effect(
    "returns the rows as article VMs, tagged articles, for the given document",
    () =>
      Effect.gen(function* () {
        const sent: Array<
          [Record<string, unknown>, GroqCacheOptions | undefined]
        > = [];
        const articles = yield* findRelatedArticles("doc-123").pipe(
          Effect.provide(
            SanityService.layerTest({
              [RELATED_ARTICLES_QUERY]: (params, cache) => {
                sent.push([params, cache]);
                return Effect.succeed([row]);
              },
            }),
          ),
        );

        expect(articles.map((a) => a.id)).toEqual(["article-1"]);
        expect(sent).toEqual([
          [{ documentId: "doc-123" }, { revalidate: 900, tags: ["articles"] }],
        ]);
      }),
  );
});
