import { describe, expect, it, vi } from "vitest";
import { Effect } from "effect";
import type { SanityReadError } from "../sanity/fetch-groq";
import type { PAGE_BY_SLUG_QUERY_RESULT } from "../sanity/sanity.types";

// Mock the sanity client before importing the repository
// The client module builds the clients when the app runs (#3981).
const { sanityClient } = vi.hoisted(() => ({
  sanityClient: {
    fetch: vi.fn(),
  },
}));
vi.mock("../sanity/client", () => ({
  makeSanityClients: () => ({
    published: sanityClient,
    preview: sanityClient,
  }),
}));

import {
  PAGE_BY_SLUG_QUERY,
  PageRepository,
  PageRepositoryLive,
} from "./page.repository";

const mockFetch = sanityClient.fetch as unknown as ReturnType<typeof vi.fn>;

const runWithRepo = <A>(
  effect: Effect.Effect<A, SanityReadError, PageRepository>,
) => {
  return Effect.runPromise(Effect.provide(effect, PageRepositoryLive));
};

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

describe("PageRepository", () => {
  describe("findBySlug", () => {
    it("returns GROQ projection shape directly — no post-fetch transform", async () => {
      const row = makePageRow();
      mockFetch.mockResolvedValueOnce(row);

      const page = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* PageRepository;
          return yield* repo.findBySlug("praktische-info");
        }),
      );

      expect(page).toMatchObject({
        id: "page-1",
        title: "Praktische Info",
        slug: "praktische-info",
        heroImageUrl: null,
      });
      expect(page?.body).toEqual(row.body);
    });

    it("returns null for unknown slug", async () => {
      mockFetch.mockResolvedValueOnce(null);

      const page = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* PageRepository;
          return yield* repo.findBySlug("nonexistent");
        }),
      );

      expect(page).toBeNull();
    });

    it("GROQ coalesce handles nulls — title defaults to empty string", async () => {
      mockFetch.mockResolvedValueOnce(makePageRow({ title: "" }));

      const page = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* PageRepository;
          return yield* repo.findBySlug("test");
        }),
      );

      expect(page?.title).toBe("");
    });

    it("passes through an articleImage block with its dereferenced asset", async () => {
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
      const row = makePageRow({ body: [articleImage] });
      mockFetch.mockResolvedValueOnce(row);

      const page = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* PageRepository;
          return yield* repo.findBySlug("praktische-info");
        }),
      );

      expect(page?.body).toEqual([articleImage]);
    });

    it("null body stays null (consumer handles with ?? [])", async () => {
      mockFetch.mockResolvedValueOnce(makePageRow({ body: null }));

      const page = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* PageRepository;
          return yield* repo.findBySlug("test");
        }),
      );

      expect(page?.body).toBeNull();
    });

    it("maps heroImageUrl when heroImage is set", async () => {
      mockFetch.mockResolvedValueOnce(
        makePageRow({
          heroImageUrl:
            "https://cdn.sanity.io/images/proj/dataset/abc.jpg?w=1600&q=80&fm=webp&fit=max",
        }),
      );

      const page = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* PageRepository;
          return yield* repo.findBySlug("test");
        }),
      );

      expect(page?.heroImageUrl).toBe(
        "https://cdn.sanity.io/images/proj/dataset/abc.jpg?w=1600&q=80&fm=webp&fit=max",
      );
    });

    it("heroImageUrl is null when heroImage is not set", async () => {
      mockFetch.mockResolvedValueOnce(makePageRow());

      const page = await runWithRepo(
        Effect.gen(function* () {
          const repo = yield* PageRepository;
          return yield* repo.findBySlug("test");
        }),
      );

      expect(page?.heroImageUrl).toBeNull();
    });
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
});
