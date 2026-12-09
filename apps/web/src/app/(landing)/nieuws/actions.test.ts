/**
 * A failed articles read must reject, not silently degrade (#2863 review
 * round 2, finding 1).
 *
 * `NewsListingClient` is this action's only caller — its "load more" footer
 * and its category-chip switch, both in `NewsListingClient.tsx` — and both
 * call sites already `try/catch` a rejection into a real "Artikelen laden
 * mislukt." notice with a working retry. A `degradeSection`-style guard here
 * would resolve to an empty success instead of rejecting, making both
 * catches unreachable: the load-more footer would read "no more articles"
 * and a category switch would read "empty category" on what is actually a
 * Sanity blip — and the category switch would still write the now-wrong
 * category into the URL/history, because that write is gated on the fetch
 * resolving, not on the fetch being *correct*. So unlike the other four
 * #2863 sites, this read is deliberately left bare.
 */

import { describe, it, expect, vi } from "vitest";

const { client } = vi.hoisted(() => {
  const fake = { fetch: vi.fn(), withConfig: vi.fn() };
  fake.withConfig.mockReturnValue(fake);
  return { client: fake };
});
vi.mock("@sanity/client", () => ({ createClient: () => client }));

import { fetchArticlesAction } from "./actions";

describe("fetchArticlesAction leaves a failed read live for its caller (#2863)", () => {
  it("rejects instead of resolving to an empty page when the articles read fails", async () => {
    client.fetch.mockRejectedValue(new Error("Sanity is unreachable"));

    await expect(
      fetchArticlesAction({ offset: 0, limit: 12 }),
    ).rejects.toMatchObject({ _tag: "SanityReadError" });
  });

  it("tells the caller whether more articles follow, from the one row past the limit", async () => {
    const row = (id: string) => ({ id });
    client.fetch.mockResolvedValue([row("a"), row("b"), row("c")]);

    const page = await fetchArticlesAction({ offset: 0, limit: 2 });

    expect(page.items.map((a) => a.id)).toEqual(["a", "b"]);
    expect(page.hasMore).toBe(true);
  });
});
