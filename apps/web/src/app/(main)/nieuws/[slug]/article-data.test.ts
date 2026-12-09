import { describe, it, expect, vi, beforeEach } from "vitest";

// `fetchArticleOrNull` wraps itself in React's request-scoped `cache()`, which has
// no request boundary under Vitest; pass it through so cases do not share results.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  };
});

// The edge: the Sanity client library. The real `SanityService` and
// repository run on top of it.
const { client } = vi.hoisted(() => {
  const fake = { fetch: vi.fn(), withConfig: vi.fn() };
  fake.withConfig.mockReturnValue(fake);
  return { client: fake };
});
vi.mock("@sanity/client", () => ({ createClient: () => client }));

import { ARTICLE_BY_SLUG_QUERY } from "@/lib/repositories/article.repository";
import { articleVM } from "./article.fixtures";
import { fetchArticleOrNull } from "./article-data";

describe("fetchArticleOrNull", () => {
  beforeEach(() => {
    client.fetch.mockReset();
  });

  it("reads the article by slug, tagged for the publish window", async () => {
    client.fetch.mockResolvedValue(null);

    await expect(fetchArticleOrNull("zege-tegen-perk")).resolves.toBeNull();

    expect(client.fetch).toHaveBeenCalledWith(
      ARTICLE_BY_SLUG_QUERY,
      { slug: "zege-tegen-perk", preview: false },
      { next: { revalidate: 900, tags: ["articles", "players", "staff"] } },
    );
  });

  it("returns the article the repository maps", async () => {
    client.fetch.mockResolvedValue(articleVM({ title: "Zege tegen Perk" }));

    await expect(fetchArticleOrNull("zege-tegen-perk")).resolves.toMatchObject({
      title: "Zege tegen Perk",
    });
  });

  // A subject read: only `null` is a 404, a failed read takes the page down.
  it("rejects when the read fails, instead of reading as no such article", async () => {
    client.fetch.mockImplementation(() =>
      Promise.reject(new Error("Sanity is unreachable")),
    );

    await expect(fetchArticleOrNull("zege-tegen-perk")).rejects.toMatchObject({
      _tag: "SanityReadError",
    });
  });
});
