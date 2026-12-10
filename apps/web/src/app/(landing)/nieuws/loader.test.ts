/**
 * The /nieuws loader over `SanityService.layerTest` (#3991, ADR 0003): the rows
 * are typed by Sanity typegen, and a handler checks what each query sends.
 *
 * A failed tag-list read must degrade to an empty page, not throw (#2863): the
 * tags are a filter facet, not the page's subject, so a failed read keeps the
 * page up with an empty category list. The same holds for the first batch of
 * articles, whose grid has its own retry UI.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { vi } from "vitest";
import { LISTING_INITIAL_TOTAL } from "@/lib/constants";
import {
  ARTICLE_TAGS_QUERY,
  ARTICLES_PAGINATED_QUERY,
} from "@/lib/repositories/article.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type { ARTICLES_PAGINATED_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import { decodeArticlesWindow, loadNewsPage, readArticlesPage } from "./loader";

const row = (id: string): ARTICLES_PAGINATED_QUERY_RESULT[number] => ({
  id,
  title: `Artikel ${id}`,
  lead: "",
  slug: `artikel-${id}`,
  publishedAt: "2026-03-20T10:00:00Z",
  featured: false,
  tags: ["Jeugd"],
  articleType: null,
  coverImageUrl: null,
});

const failing = () =>
  Effect.fail(
    new SanityReadError({ cause: new Error("Sanity is unreachable") }),
  );

const load = (
  category: string | undefined,
  rows: Parameters<typeof SanityService.layerTest>[0],
) => loadNewsPage(category).pipe(Effect.provide(SanityService.layerTest(rows)));

describe("loadNewsPage", () => {
  it.effect("returns the first batch, the chips and every filter slug", () =>
    Effect.gen(function* () {
      const data = yield* load(undefined, {
        // Three articles carry "Jeugd" (a chip, #3432), one carries "Nieuws".
        [ARTICLE_TAGS_QUERY]: ["Jeugd", "Jeugd", "Jeugd", "Nieuws"],
        [ARTICLES_PAGINATED_QUERY]: [row("a"), row("b")],
      });

      expect(data.initialArticles.map((a) => a.id)).toEqual(["a", "b"]);
      expect(data.hasMore).toBe(false);
      expect(data.categories).toEqual([
        { id: "Jeugd", attributes: { name: "Jeugd", slug: "Jeugd" } },
      ]);
      // A tag with too few articles gets no chip but still filters.
      expect(data.filterSlugs).toEqual(["Jeugd", "Nieuws"]);
      expect(data.initialCategory).toBeUndefined();
    }),
  );

  it.effect(
    "reads one row past the first batch to know whether more follow",
    () =>
      Effect.gen(function* () {
        const sent: Array<Record<string, unknown>> = [];
        const overfull = Array.from(
          { length: LISTING_INITIAL_TOTAL + 1 },
          (_, i) => row(`a${i}`),
        );
        const data = yield* load("Jeugd", {
          [ARTICLE_TAGS_QUERY]: [],
          [ARTICLES_PAGINATED_QUERY]: (params) => {
            sent.push(params);
            return Effect.succeed(overfull);
          },
        });

        expect(sent).toEqual([
          { offset: 0, end: LISTING_INITIAL_TOTAL + 1, category: "Jeugd" },
        ]);
        expect(data.initialArticles).toHaveLength(LISTING_INITIAL_TOTAL);
        expect(data.hasMore).toBe(true);
        expect(data.initialCategory).toBe("Jeugd");
      }),
  );

  it.effect(
    "keeps the page up with no category filters when the tags read fails (#2863)",
    () =>
      Effect.gen(function* () {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const data = yield* load(undefined, {
          [ARTICLE_TAGS_QUERY]: failing,
          [ARTICLES_PAGINATED_QUERY]: [row("a")],
        });
        warn.mockRestore();

        expect(data.categories).toEqual([]);
        expect(data.filterSlugs).toEqual([]);
        expect(data.initialArticles.map((a) => a.id)).toEqual(["a"]);
      }),
  );

  it.effect(
    "keeps the page up with an empty grid when the first batch fails",
    () =>
      Effect.gen(function* () {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const data = yield* load(undefined, {
          [ARTICLE_TAGS_QUERY]: ["Jeugd"],
          [ARTICLES_PAGINATED_QUERY]: failing,
        });

        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining("initial articles read failed"),
          expect.anything(),
        );
        warn.mockRestore();
        expect(data.initialArticles).toEqual([]);
        expect(data.hasMore).toBe(false);
        expect(data.filterSlugs).toEqual(["Jeugd"]);
      }),
  );
});

describe("loadNewsPage decodes ?categorie= like the action does (#3875)", () => {
  it.effect(
    "reads nothing for a category over 100 characters and keeps the page up",
    () =>
      Effect.gen(function* () {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        // `ARTICLES_PAGINATED_QUERY` has no answer: a read of it would die.
        const data = yield* load("a".repeat(101), {
          [ARTICLE_TAGS_QUERY]: ["Jeugd"],
        });
        warn.mockRestore();

        expect(data.initialArticles).toEqual([]);
        expect(data.hasMore).toBe(false);
        expect(data.filterSlugs).toEqual(["Jeugd"]);
      }),
  );
});

describe("readArticlesPage", () => {
  it.effect("leaves a failed read in the error channel", () =>
    Effect.gen(function* () {
      const error = yield* readArticlesPage({ offset: 0, limit: 12 }).pipe(
        Effect.provide(
          SanityService.layerTest({ [ARTICLES_PAGINATED_QUERY]: failing }),
        ),
        Effect.flip,
      );

      expect(error._tag).toBe("SanityReadError");
    }),
  );

  it.effect(
    "tells the caller whether more articles follow, from the one row past the limit",
    () =>
      Effect.gen(function* () {
        const sent: Array<Record<string, unknown>> = [];
        const page = yield* readArticlesPage({ offset: 0, limit: 2 }).pipe(
          Effect.provide(
            SanityService.layerTest({
              [ARTICLES_PAGINATED_QUERY]: (params) => {
                sent.push(params);
                return Effect.succeed([row("a"), row("b"), row("c")]);
              },
            }),
          ),
        );

        expect(page.items.map((a) => a.id)).toEqual(["a", "b"]);
        expect(page.hasMore).toBe(true);
        // One row past the limit, and no category reads as the empty string.
        expect(sent).toEqual([{ offset: 0, end: 3, category: "" }]);
      }),
  );

  it.effect("passes a string category through to the read", () =>
    Effect.gen(function* () {
      const sent: Array<Record<string, unknown>> = [];
      yield* readArticlesPage({ offset: 0, limit: 12, category: "a" }).pipe(
        Effect.provide(
          SanityService.layerTest({
            [ARTICLES_PAGINATED_QUERY]: (params) => {
              sent.push(params);
              return Effect.succeed([]);
            },
          }),
        ),
      );

      expect(sent).toEqual([{ offset: 0, end: 13, category: "a" }]);
    }),
  );
});

// `fetchArticlesAction` is a public POST endpoint: its first line is this decode,
// before the read (#3875), and it clamps the window before it reaches GROQ.
describe("decodeArticlesWindow, the action's public input (#3875)", () => {
  it.each([
    ["an object", {}],
    ["an array", ["a"]],
    ["a number", 1],
  ])("rejects a category that is %s", (_, category) => {
    expect(() =>
      decodeArticlesWindow({ offset: 0, limit: 12, category }),
    ).toThrow();
  });

  it("rejects a category longer than 100 characters", () => {
    expect(() =>
      decodeArticlesWindow({ offset: 0, limit: 12, category: "a".repeat(101) }),
    ).toThrow();
  });

  it("rejects an argument that is no window", () => {
    expect(() => decodeArticlesWindow(null)).toThrow();
    expect(() => decodeArticlesWindow("x")).toThrow();
  });

  it("accepts a string category, or none", () => {
    expect(
      decodeArticlesWindow({ offset: 0, limit: 12, category: "a" }),
    ).toEqual({ offset: 0, limit: 12, category: "a" });
    expect(decodeArticlesWindow({ offset: 0, limit: 12 })).toEqual({
      offset: 0,
      limit: 12,
      category: undefined,
    });
  });

  it("clamps an oversized window before it reaches the read", () => {
    const window = decodeArticlesWindow({ offset: 0, limit: 100_000 });

    expect(window.limit).toBeLessThan(100);
    expect(window.limit).toBeGreaterThanOrEqual(1);
  });

  it("clamps a negative offset to the start", () => {
    expect(decodeArticlesWindow({ offset: -5, limit: 12 }).offset).toBe(0);
  });
});
