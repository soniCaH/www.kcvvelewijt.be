/**
 * `findPageBySlug` over `SanityService.layerTest` (#3994): the rows are typed
 * by Sanity typegen.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { PAGE_BY_SLUG_QUERY, findPageBySlug } from "../page.repository";
import { SanityService } from "../../sanity/sanity-service";
import type { PAGE_BY_SLUG_QUERY_RESULT } from "../../sanity/sanity.types";

/** Fixture matches the new GROQ projection shape (field renaming + coalescing done in GROQ) */
const makePageRow = (
  overrides: Partial<NonNullable<PAGE_BY_SLUG_QUERY_RESULT>> = {},
): NonNullable<PAGE_BY_SLUG_QUERY_RESULT> => {
  return {
    id: "page-1",
    title: "Praktische Info",
    slug: "praktische-info",
    heroImageUrl: null,
    metaDescription: null,
    ogImageUrl: null,
    closingCta: null,
    body: [
      {
        _type: "block",
        _key: "k1",
        children: [{ _type: "span", _key: "s1", text: "Hello", marks: [] }],
        style: "normal",
        markDefs: [],
        fileUrl: null,
        fileSize: null,
        fileMimeType: null,
        fileOriginalFilename: null,
        asset: null,
      },
    ],
    ...overrides,
  };
};

const find = (slug: string, row: PAGE_BY_SLUG_QUERY_RESULT) =>
  findPageBySlug(slug).pipe(
    Effect.provide(SanityService.layerTest({ [PAGE_BY_SLUG_QUERY]: row })),
  );

describe("findPageBySlug", () => {
  it.effect("asks for the slug and reads the published page uncached", () =>
    Effect.gen(function* () {
      const sent: unknown[] = [];
      yield* findPageBySlug("praktische-info").pipe(
        Effect.provide(
          SanityService.layerTest({
            [PAGE_BY_SLUG_QUERY]: (params, cache) => {
              sent.push(params, cache);
              return Effect.succeed(null);
            },
          }),
        ),
      );

      expect(sent).toEqual([{ slug: "praktische-info" }, undefined]);
    }),
  );

  it.effect(
    "returns GROQ projection shape directly — no post-fetch transform",
    () =>
      Effect.gen(function* () {
        const row = makePageRow();

        const page = yield* find("praktische-info", row);

        expect(page).toMatchObject({
          id: "page-1",
          title: "Praktische Info",
          slug: "praktische-info",
          heroImageUrl: null,
        });
        expect(page?.body).toEqual(row.body);
      }),
  );

  it.effect("returns null for unknown slug", () =>
    Effect.gen(function* () {
      expect(yield* find("nonexistent", null)).toBeNull();
    }),
  );

  it.effect(
    "GROQ coalesce handles nulls — title defaults to empty string",
    () =>
      Effect.gen(function* () {
        const page = yield* find("test", makePageRow({ title: "" }));

        expect(page?.title).toBe("");
      }),
  );

  it.effect(
    "passes through an articleImage block with its dereferenced asset",
    () =>
      Effect.gen(function* () {
        // Post-#2122 the page body serves `articleImage` (not plain `image`);
        // the GROQ projection dereferences `image.asset->` into the flat `asset`
        // shape <ArticleBody>'s renderer consumes (url + caption + credit + dims).
        const articleImage = {
          _key: "img-1",
          _type: "articleImage" as const,
          width: "prose" as const,
          fileUrl: null,
          fileSize: null,
          fileMimeType: null,
          fileOriginalFilename: null,
          asset: {
            url: "https://cdn.sanity.io/images/proj/dataset/abc.jpg?w=800&q=80&fm=webp&fit=max",
            title: null,
            description: "De ingang van Sportpark Elewijt",
            creditLine: null,
            metadata: { dimensions: null, lqip: null },
          },
        };

        const page = yield* find(
          "praktische-info",
          makePageRow({ body: [articleImage] }),
        );

        expect(page?.body).toEqual([articleImage]);
      }),
  );

  it.effect("null body stays null (consumer handles with ?? [])", () =>
    Effect.gen(function* () {
      const page = yield* find("test", makePageRow({ body: null }));

      expect(page?.body).toBeNull();
    }),
  );

  it.effect("maps heroImageUrl when heroImage is set", () =>
    Effect.gen(function* () {
      const page = yield* find(
        "test",
        makePageRow({
          heroImageUrl:
            "https://cdn.sanity.io/images/proj/dataset/abc.jpg?w=1600&q=80&fm=webp&fit=max",
        }),
      );

      expect(page?.heroImageUrl).toBe(
        "https://cdn.sanity.io/images/proj/dataset/abc.jpg?w=1600&q=80&fm=webp&fit=max",
      );
    }),
  );

  it.effect("heroImageUrl is null when heroImage is not set", () =>
    Effect.gen(function* () {
      const page = yield* find("test", makePageRow());

      expect(page?.heroImageUrl).toBeNull();
    }),
  );
});

describe("PAGE_BY_SLUG_QUERY projection (#3911)", () => {
  it("projects the file URL, size and name of every card of a documentGroup", () => {
    expect(PAGE_BY_SLUG_QUERY).toContain(
      '_type == "documentGroup" => { documents[]{ ..., "fileUrl": file.asset->url, "fileSize": file.asset->size, "fileMimeType": file.asset->mimeType, "fileOriginalFilename": file.asset->originalFilename } }',
    );
  });

  it("projects the closing call to action's five fields", () => {
    expect(PAGE_BY_SLUG_QUERY).toContain(
      "closingCta{ heading, emphasis, lead, buttonLabel, href }",
    );
  });
});
