/**
 * The gallery detail's shared read, through the real runtime over a fake
 * `@sanity/client` (the third-party edge): the metadata and the same-segment
 * layout both read it, and an unknown gallery is a real 404 (#2968).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";

const { sanityFetch } = vi.hoisted(() => ({ sanityFetch: vi.fn() }));
vi.mock("@sanity/client", () => ({
  createClient: () => ({
    fetch: (...args: unknown[]) => sanityFetch(...args),
    withConfig: () => ({}),
  }),
}));

const { generateMetadata } = await import("./page");
const { default: GalleryLayout } = await import("./layout");

const gallery = {
  id: "gallery-1",
  updatedAt: "2026-09-02T10:00:00Z",
  title: "KCVV - Perk",
  slug: "kcvv-perk",
  publishedAt: "2026-09-01",
  descriptionText: "Foto's van de wedstrijd",
  descriptionRich: null,
  images: [
    {
      url: "https://cdn.sanity.io/one.jpg",
      lqip: null,
      alt: "Doelpunt",
      caption: "",
      credit: "",
    },
  ],
  linkedEvent: null,
};

const params = (slug: string) => Promise.resolve({ slug });
const CHILDREN = createElement("div");

describe("/galerij/[slug]", () => {
  beforeEach(() => {
    sanityFetch.mockReset();
  });

  it("reads the gallery by the route's slug for the metadata", async () => {
    sanityFetch.mockResolvedValue(gallery);

    const metadata = await generateMetadata({ params: params("kcvv-perk") });

    expect(sanityFetch).toHaveBeenCalledWith(expect.any(String), {
      slug: "kcvv-perk",
    });
    expect(metadata).toMatchObject({
      title: "KCVV - Perk",
      description: "Foto's van de wedstrijd",
      alternates: { canonical: expect.stringContaining("/galerij/kcvv-perk") },
    });
  });

  it("answers an unknown gallery with a noindex title", async () => {
    sanityFetch.mockResolvedValue(null);

    expect(await generateMetadata({ params: params("nergens") })).toEqual({
      title: "Galerij niet gevonden",
      robots: { index: false, follow: false },
    });
  });

  it("lets the layout pass children through for a known gallery", async () => {
    sanityFetch.mockResolvedValue(gallery);

    await expect(
      GalleryLayout({ children: CHILDREN, params: params("kcvv-perk") }),
    ).resolves.toBe(CHILDREN);
  });

  it("throws the layout's 404 for an unknown gallery", async () => {
    sanityFetch.mockResolvedValue(null);

    await expect(
      GalleryLayout({ children: CHILDREN, params: params("nergens") }),
    ).rejects.toMatchObject({
      digest: expect.stringMatching(/^NEXT_HTTP_ERROR_FALLBACK;404/),
    });
  });

  it("rejects when Sanity fails, so ISR keeps the last good page", async () => {
    sanityFetch.mockRejectedValue(new Error("Sanity is unreachable"));

    await expect(
      generateMetadata({ params: params("kcvv-perk") }),
    ).rejects.toThrow();
  });
});
