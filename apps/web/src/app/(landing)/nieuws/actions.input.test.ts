/**
 * `"use server"` exports are public POST endpoints that take any JSON, so
 * `fetchArticlesAction` decodes its argument before it reaches the read (#3875).
 * The read runs for real over the Sanity client library, the edge.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const { client } = vi.hoisted(() => {
  const fake = { fetch: vi.fn(), withConfig: vi.fn() };
  fake.withConfig.mockReturnValue(fake);
  return { client: fake };
});
vi.mock("@sanity/client", () => ({ createClient: () => client }));

import { fetchArticlesAction } from "./actions";

describe("fetchArticlesAction decodes its public input (#3875)", () => {
  beforeEach(() => {
    client.fetch.mockReset();
    client.fetch.mockResolvedValue([]);
  });

  it.each([
    ["an object", {}],
    ["an array", ["a"]],
    ["a number", 1],
  ])("rejects a category that is %s, and never reads", async (_, category) => {
    await expect(
      fetchArticlesAction({
        offset: 0,
        limit: 12,
        category,
      } as unknown as Parameters<typeof fetchArticlesAction>[0]),
    ).rejects.toThrow();
    expect(client.fetch).not.toHaveBeenCalled();
  });

  it("rejects a category longer than 100 characters, and never reads", async () => {
    await expect(
      fetchArticlesAction({ offset: 0, limit: 12, category: "a".repeat(101) }),
    ).rejects.toThrow();
    expect(client.fetch).not.toHaveBeenCalled();
  });

  it("passes a string category through to the read, one row past the limit", async () => {
    await fetchArticlesAction({ offset: 0, limit: 12, category: "a" });
    expect(client.fetch).toHaveBeenCalledWith(expect.any(String), {
      offset: 0,
      end: 13,
      category: "a",
    });
  });

  it("clamps an oversized window before it reaches the read", async () => {
    await fetchArticlesAction({ offset: -5, limit: 10_000 });
    expect(client.fetch).toHaveBeenCalledWith(expect.any(String), {
      offset: 0,
      end: expect.any(Number),
      category: "",
    });
    expect(client.fetch.mock.calls[0]?.[1].end).toBeLessThan(100);
  });
});
