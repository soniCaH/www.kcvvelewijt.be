/**
 * The short link read over `SanityService.layerTest` (#3573, #3995): the rows
 * are typed by Sanity typegen, and a handler checks what the query sends.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { SHORT_LINKS_QUERY, findShortLinks } from "../short-link.repository";
import {
  SanityService,
  type GroqCacheOptions,
} from "../../sanity/sanity-service";
import type { SHORT_LINKS_QUERY_RESULT } from "../../sanity/sanity.types";

const rows: SHORT_LINKS_QUERY_RESULT = [
  { name: "stage", target: "/nieuws/herfststage-2026" },
  { name: "tornooi", target: "https://www.tournify.nl/live/kcvvelewijt2025" },
];

describe("findShortLinks", () => {
  it.effect(
    "reads the whole list in one query, under the short-link tag with a daily safety net",
    () =>
      Effect.gen(function* () {
        const sent: Array<GroqCacheOptions | undefined> = [];
        const links = yield* findShortLinks().pipe(
          Effect.provide(
            SanityService.layerTest({
              [SHORT_LINKS_QUERY]: (_params, cache) => {
                sent.push(cache);
                return Effect.succeed(rows);
              },
            }),
          ),
        );

        expect(links).toEqual(rows);
        expect(sent).toEqual([{ revalidate: 86400, tags: ["shortLinks"] }]);
        expect(SHORT_LINKS_QUERY).toContain('_type == "shortLink"');
      }),
  );
});
