/**
 * The gallery detail view over plain data (#3994, ADR 0003): the real
 * lightbox grid, hero and related row render.
 */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { dataLayerEvents } from "@/lib/analytics/data-layer-events.mocks";
import type { GalleryDetailVM } from "@/lib/repositories/photoGallery.repository";
import { GalleryPageView } from "./view";

const gallery = (over: Partial<GalleryDetailVM> = {}): GalleryDetailVM => ({
  id: "gallery-1",
  updatedAt: "2026-09-02T10:00:00Z",
  title: "KCVV - Perk",
  slug: "kcvv-perk",
  publishedAt: "2026-09-01",
  descriptionText: "",
  descriptionRich: null,
  images: [
    {
      url: "https://cdn.sanity.io/one.jpg",
      lqip: null,
      alt: "Doelpunt",
      caption: "",
      credit: "",
    },
    {
      url: "https://cdn.sanity.io/two.jpg",
      lqip: null,
      alt: "",
      caption: "",
      credit: "",
    },
  ],
  linkedEvent: null,
  ...over,
});

const description: NonNullable<GalleryDetailVM["descriptionRich"]> = [
  {
    _type: "block",
    _key: "b1",
    style: "normal",
    markDefs: [
      { _type: "link", _key: "l1", href: "https://example.com/verslag" },
    ],
    children: [
      { _type: "span", _key: "s1", text: "Lees het ", marks: [] },
      { _type: "span", _key: "s2", text: "verslag", marks: ["l1"] },
    ],
  },
];

describe("GalleryPageView", () => {
  it("names the gallery, with an up-link to the list and its date", () => {
    render(<GalleryPageView gallery={gallery()} relatedRowItems={[]} />);

    expect(
      screen.getByRole("heading", { level: 1, name: /KCVV - Perk/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Fotogalerij/ })).toHaveAttribute(
      "href",
      "/galerij",
    );
    expect(screen.getByText(/2026/)).toBeInTheDocument();
  });

  it("shows the intro with its links, an external one opening in a new tab", () => {
    render(
      <GalleryPageView
        gallery={gallery({ descriptionRich: description })}
        relatedRowItems={[]}
      />,
    );

    const link = screen.getByRole("link", { name: "verslag" });
    expect(link).toHaveAttribute("href", "https://example.com/verslag");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("keeps a relative link in the tab, and falls back to # for a link with no href", () => {
    const link = (key: string, text: string, href?: string) => ({
      _type: "block" as const,
      _key: `b-${key}`,
      style: "normal" as const,
      markDefs: [
        { _type: "link" as const, _key: key, ...(href ? { href } : {}) },
      ],
      children: [
        { _type: "span" as const, _key: `s-${key}`, text, marks: [key] },
      ],
    });
    render(
      <GalleryPageView
        gallery={gallery({
          descriptionRich: [
            link("l1", "naar de hulp", "/hulp"),
            link("l2", "zonder adres"),
          ],
        })}
        relatedRowItems={[]}
      />,
    );

    const relative = screen.getByRole("link", { name: "naar de hulp" });
    expect(relative).toHaveAttribute("href", "/hulp");
    expect(relative).not.toHaveAttribute("target");
    expect(screen.getByRole("link", { name: "zonder adres" })).toHaveAttribute(
      "href",
      "#",
    );
  });

  it("shows no intro when the gallery has none", () => {
    render(<GalleryPageView gallery={gallery()} relatedRowItems={[]} />);

    expect(
      screen.queryByRole("link", { name: "verslag" }),
    ).not.toBeInTheDocument();
  });

  it("fires gallery_open with the photo count on mount", () => {
    render(<GalleryPageView gallery={gallery()} relatedRowItems={[]} />);

    expect(dataLayerEvents()).toContainEqual(
      expect.objectContaining({
        event: "gallery_open",
        gallery_slug: "kcvv-perk",
        image_count: 2,
      }),
    );
  });

  it("ends on the related row, and hides it when there is nothing to relate", () => {
    const { unmount } = render(
      <GalleryPageView
        gallery={gallery()}
        relatedRowItems={[
          {
            title: "Jeugdwedstrijddag",
            href: "/evenementen/jeugdwedstrijddag",
            badge: "EVENEMENT",
            analyticsId: "event-1",
            analyticsSource: "domain",
            analyticsType: "event",
            analyticsTargetSlug: "jeugdwedstrijddag",
          },
        ]}
      />,
    );
    expect(
      screen.getByRole("link", { name: /Jeugdwedstrijddag/ }),
    ).toHaveAttribute("href", "/evenementen/jeugdwedstrijddag");
    unmount();

    render(<GalleryPageView gallery={gallery()} relatedRowItems={[]} />);
    expect(
      screen.queryByRole("link", { name: /Jeugdwedstrijddag/ }),
    ).not.toBeInTheDocument();
  });
});
