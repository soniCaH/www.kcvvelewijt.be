/**
 * The /nieuws view over plain data (#3991, ADR 0003): the opening, the
 * breadcrumb and the listing it hands its data to. The loader's reads are
 * `loader.test.ts`'s job. The real listing renders; only the server action is
 * a fake, the edge.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ArticleVM } from "@/lib/repositories/article.repository";
import { NewsPageView, type NewsPageViewProps } from "./view";

const article = (id: string): ArticleVM => ({
  id,
  title: `Artikel ${id}`,
  slug: `artikel-${id}`,
  publishedAt: "2026-03-20T10:00:00Z",
  featured: false,
  tags: ["Jeugd"],
  coverImageUrl: null,
  articleType: null,
  subjects: null,
  firstTransferFact: null,
  firstEventFact: null,
});

const props = (over: Partial<NewsPageViewProps> = {}): NewsPageViewProps => ({
  initialArticles: [article("a"), article("b")],
  hasMore: false,
  categories: [{ id: "Jeugd", attributes: { name: "Jeugd", slug: "Jeugd" } }],
  filterSlugs: ["Jeugd"],
  initialCategory: undefined,
  fetchArticles: vi.fn(async () => ({ items: [], hasMore: false })),
  ...over,
});

describe("NewsPageView", () => {
  it("opens with the kicker and the Nieuwsarchief heading", () => {
    render(<NewsPageView {...props()} />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Nieuwsarchief",
    );
    expect(screen.getByText("KCVV Elewijt · Nieuws")).toBeInTheDocument();
  });

  it("lists the articles it was handed", () => {
    render(<NewsPageView {...props()} />);

    expect(screen.getByRole("link", { name: "Artikel a" })).toHaveAttribute(
      "href",
      "/nieuws/artikel-a",
    );
    expect(screen.getByRole("link", { name: "Artikel b" })).toHaveAttribute(
      "href",
      "/nieuws/artikel-b",
    );
  });

  it("describes the page in a Home > Nieuws breadcrumb", () => {
    const { container } = render(<NewsPageView {...props()} />);

    const ld = container.querySelector('script[type="application/ld+json"]');
    expect(ld?.textContent).toContain('"BreadcrumbList"');
    expect(ld?.textContent).toContain("/nieuws");
  });

  it("shows no articles for an empty first batch", () => {
    render(<NewsPageView {...props({ initialArticles: [] })} />);

    expect(
      screen.queryByRole("link", { name: "Artikel a" }),
    ).not.toBeInTheDocument();
  });
});
