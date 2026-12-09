/**
 * `fetchGalleriesAction` is a `"use server"` export, so a public POST endpoint:
 * it decodes its argument before it reaches Sanity (#3875). The real runtime
 * runs over a fake `@sanity/client`, the third-party edge.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const { sanityFetch } = vi.hoisted(() => ({ sanityFetch: vi.fn() }));

vi.mock("@sanity/client", () => ({
  createClient: () => ({
    fetch: (...args: unknown[]) => sanityFetch(...args),
    withConfig: () => ({}),
  }),
}));

import { fetchGalleriesAction } from "./actions";

describe("fetchGalleriesAction decodes its public input (#3875)", () => {
  beforeEach(() => {
    sanityFetch.mockReset();
    sanityFetch.mockResolvedValue([]);
  });

  it.each([
    ["null", null],
    ["a string", "x"],
  ])("rejects %s, and never reads", async (_, input) => {
    await expect(
      fetchGalleriesAction(
        input as unknown as Parameters<typeof fetchGalleriesAction>[0],
      ),
    ).rejects.toThrow();
    expect(sanityFetch).not.toHaveBeenCalled();
  });

  it("reads one window, plus the row that says whether more follow, for a valid argument", async () => {
    await expect(
      fetchGalleriesAction({ offset: 0, limit: 12 }),
    ).resolves.toEqual({ items: [], hasMore: false });
    expect(sanityFetch).toHaveBeenCalledTimes(1);
    expect(sanityFetch).toHaveBeenCalledWith(
      expect.any(String),
      { offset: 0, end: 13 },
      expect.anything(),
    );
  });

  it("rejects when Sanity fails, so the client can offer a retry", async () => {
    sanityFetch.mockRejectedValue(new Error("Sanity is unreachable"));

    await expect(
      fetchGalleriesAction({ offset: 0, limit: 12 }),
    ).rejects.toThrow();
  });
});
