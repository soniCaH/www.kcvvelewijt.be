/**
 * The `/galerij` view over plain data (#3994, ADR 0003): the real list renders
 * and the load-more read is a plain function handed in.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { GalleryCardGridItem } from "@/components/gallery/gallery-card-grid";
import { GalleriesPageView } from "./view";

const gallery = (id: string): GalleryCardGridItem => ({
  id,
  title: `Galerij ${id}`,
  slug: `galerij-${id}`,
  publishedAt: "2026-09-01",
  imageCount: 3,
  coverUrl: null,
  coverLqip: null,
  date: "1 september 2026",
});

const fetchGalleries = vi.fn();

describe("GalleriesPageView", () => {
  it("lists the galleries under the page heading", () => {
    render(
      <GalleriesPageView
        initial={{ items: [gallery("a"), gallery("b")], hasMore: false }}
        fetchGalleries={fetchGalleries}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: /fotogalerij/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Galerij a/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Galerij b/ }),
    ).toBeInTheDocument();
  });

  it("offers load-more when more galleries follow", () => {
    render(
      <GalleriesPageView
        initial={{ items: [gallery("a")], hasMore: true }}
        fetchGalleries={fetchGalleries}
      />,
    );

    expect(
      screen.getByRole("button", { name: /meer foto's laden/i }),
    ).toBeInTheDocument();
  });

  it("offers no load-more when nothing follows", () => {
    render(
      <GalleriesPageView
        initial={{ items: [gallery("a")], hasMore: false }}
        fetchGalleries={fetchGalleries}
      />,
    );

    expect(
      screen.queryByRole("button", { name: /meer foto's laden/i }),
    ).not.toBeInTheDocument();
  });

  it("says there are no galleries yet, with no list", () => {
    render(
      <GalleriesPageView
        initial={{ items: [], hasMore: false }}
        fetchGalleries={fetchGalleries}
      />,
    );

    expect(screen.getByText("Nog geen fotogalerijen")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /meer foto's laden/i }),
    ).not.toBeInTheDocument();
  });
});
