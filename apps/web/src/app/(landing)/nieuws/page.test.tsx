/**
 * /nieuws metadata and the `?categorie` query (#3483, #3875). The page runs for
 * real over the Sanity client library, the edge.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const { client } = vi.hoisted(() => {
  const fake = { fetch: vi.fn(), withConfig: vi.fn() };
  fake.withConfig.mockReturnValue(fake);
  return { client: fake };
});
vi.mock("@sanity/client", () => ({ createClient: () => client }));

import NewsPage, { metadata } from "./page";
import { ARTICLES_PAGINATED_QUERY } from "@/lib/repositories/article.repository";

describe("/nieuws metadata ignores ?categorie (#3483)", () => {
  // Static `metadata`, not `generateMetadata`: nothing in the query string can
  // reach <title> or the description (it used to be echoed into both).
  it("is the default Nieuwsarchief title, description and canonical", () => {
    expect(metadata.title).toBe("Nieuwsarchief");
    expect(metadata.description).toBe(
      "Bekijk al het nieuws van KCVV Elewijt. Filter op categorie of zoek naar specifieke artikelen.",
    );
    expect(metadata.alternates?.canonical).toMatch(/\/nieuws$/);
  });
});

describe("/nieuws page", () => {
  beforeEach(() => {
    client.fetch.mockReset();
    client.fetch.mockResolvedValue([]);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("renders the opening even when every read fails (#2863)", async () => {
    client.fetch.mockRejectedValue(new Error("Sanity is unreachable"));

    render(await NewsPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByText("Nieuwsarchief")).toBeInTheDocument();
  });

  it("narrows a repeated ?categorie=a&categorie=b to its first value (#3875)", async () => {
    const categoryOfLastBatchRead = () =>
      client.fetch.mock.calls
        .filter(([query]) => query === ARTICLES_PAGINATED_QUERY)
        .at(-1)?.[1].category;

    await NewsPage({
      searchParams: Promise.resolve({ categorie: ["a", "b"] }),
    });
    expect(categoryOfLastBatchRead()).toBe("a");

    await NewsPage({ searchParams: Promise.resolve({ categorie: "a" }) });
    expect(categoryOfLastBatchRead()).toBe("a");
  });
});
