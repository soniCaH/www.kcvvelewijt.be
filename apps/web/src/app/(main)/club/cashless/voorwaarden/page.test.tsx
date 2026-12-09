import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

// The real runtime reads through a fake `@sanity/client`, the third-party edge.
const { sanityFetch } = vi.hoisted(() => ({ sanityFetch: vi.fn() }));
vi.mock("@sanity/client", () => ({
  createClient: () => ({
    fetch: (...args: unknown[]) => sanityFetch(...args),
    withConfig: () => ({}),
  }),
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  usePathname: () => "/club/cashless/voorwaarden",
}));

const { default: CashlessTermsPage, generateMetadata } = await import("./page");

const page = {
  id: "page-cashless-voorwaarden",
  title: "Algemene voorwaarden: Cashless Clubkaart",
  slug: "cashless/voorwaarden",
  heroImageUrl: null,
  metaDescription: null,
  ogImageUrl: null,
  closingCta: null,
  body: [],
};

describe("/club/cashless/voorwaarden page", () => {
  beforeEach(() => {
    sanityFetch.mockReset();
  });

  it("reads the CMS page stored under the two-segment slug", async () => {
    sanityFetch.mockResolvedValue(page);

    render(await CashlessTermsPage());

    expect(sanityFetch).toHaveBeenCalledWith(expect.any(String), {
      slug: "cashless/voorwaarden",
    });
    expect(
      screen.getByText("Algemene voorwaarden: Cashless Clubkaart"),
    ).toBeInTheDocument();
  });

  it("points the breadcrumb and canonical at the full path", async () => {
    sanityFetch.mockResolvedValue(page);

    const { container } = render(await CashlessTermsPage());
    const script = container.querySelector(
      'script[type="application/ld+json"]',
    );
    expect(script?.innerHTML).toContain("/club/cashless/voorwaarden");

    const meta = await generateMetadata();
    expect(meta.alternates?.canonical).toContain("/club/cashless/voorwaarden");
  });

  it("is a 404 until the CMS page exists", async () => {
    sanityFetch.mockResolvedValue(null);

    await expect(CashlessTermsPage()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
