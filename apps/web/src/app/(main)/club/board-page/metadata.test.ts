/**
 * A board route's metadata (#4116): the team's own name, tagline and photo,
 * and the fallback when the read fails. The read is the edge the test fakes:
 * `boardMetadata` takes it as an argument.
 */
import { describe, expect, it } from "vitest";
import type { BoardPageData } from "./loader";
import { boardMetadata } from "./metadata";

const config = {
  slug: "bestuur",
  fallbackDescription: "Het bestuur van KCVV Elewijt",
  fallbackTitle: "Bestuur",
};

const data = (
  header: Partial<BoardPageData["header"]> = {},
): BoardPageData => ({
  slug: "bestuur",
  header: { name: "Bestuur", teamType: "club", ...header },
  body: null,
  staff: [],
});

describe("boardMetadata", () => {
  it("reads the board stored under its slug", async () => {
    const asked: string[] = [];
    await boardMetadata(config, async (slug) => {
      asked.push(slug);
      return data();
    });
    expect(asked).toEqual(["bestuur"]);
  });

  it("names the team, its tagline and its photo", async () => {
    const metadata = await boardMetadata(config, async () =>
      data({
        tagline: "Het kloppend hart van de club.",
        imageUrl: "https://cdn.sanity.io/images/p/d/bestuur.jpg",
      }),
    );
    expect(metadata.title).toBe("Bestuur");
    expect(metadata.description).toBe(
      "Bestuur — Het kloppend hart van de club.",
    );
    expect(metadata.openGraph?.images).toEqual([
      expect.objectContaining({
        url: "https://cdn.sanity.io/images/p/d/bestuur.jpg",
        alt: "Bestuur foto",
      }),
    ]);
  });

  it("falls back to the route's description for a team with no tagline", async () => {
    const metadata = await boardMetadata(config, async () => data());
    expect(metadata.description).toBe("Het bestuur van KCVV Elewijt");
  });

  it("degrades to generic metadata when the read fails", async () => {
    const metadata = await boardMetadata(config, async () => {
      throw new Error("sanity is down");
    });
    expect(metadata.title).toBe("Bestuur");
    expect(metadata.description).toBe("Het bestuur van KCVV Elewijt");
  });

  it("lets a missing team 404 instead of degrading", async () => {
    await expect(boardMetadata(config, async () => null)).rejects.toMatchObject(
      {
        digest: expect.stringMatching(/^NEXT_HTTP_ERROR_FALLBACK;404/),
      },
    );
  });

  // The build-time bailout has no `NEXT_` prefix and must not be baked into
  // generic metadata (#3135).
  it("passes the build-time dynamic bailout through", async () => {
    const bailout = Object.assign(new Error("Dynamic server usage"), {
      digest: "DYNAMIC_SERVER_USAGE",
    });
    await expect(
      boardMetadata(config, async () => {
        throw bailout;
      }),
    ).rejects.toBe(bailout);
  });
});
