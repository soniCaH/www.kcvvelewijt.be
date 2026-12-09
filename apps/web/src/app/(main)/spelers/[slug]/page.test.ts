/**
 * The route's own contract (#2864, #2968): an unknown player reaches the
 * not-found page with its digest intact and a noindex title; a failed read
 * fails the page but never reads as "no such player" in the metadata. The
 * player lookup runs for real over the Sanity client library, the edge.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  };
});

const { client } = vi.hoisted(() => {
  const fake = { fetch: vi.fn(), withConfig: vi.fn() };
  fake.withConfig.mockReturnValue(fake);
  return { client: fake };
});
vi.mock("@sanity/client", () => ({ createClient: () => client }));

import { PLAYER_BY_PSD_ID_QUERY } from "@/lib/repositories/player.repository";
import { playerRow } from "./player.fixtures";
import PlayerPage, { generateMetadata } from "./page";

const params = { params: Promise.resolve({ slug: "778" }) };

beforeEach(() => {
  client.fetch.mockReset();
});

describe("/spelers/[slug] page", () => {
  it("reaches the not-found page, digest intact, for an unknown player", async () => {
    client.fetch.mockResolvedValue(null);

    const rejection = await PlayerPage(params).then(
      () => {
        throw new Error("expected PlayerPage to reject");
      },
      (error: unknown) => error,
    );

    expect(rejection).toMatchObject({
      digest: expect.stringMatching(/^NEXT_HTTP_ERROR_FALLBACK;404/),
    });
  });

  it("reads the player by the psdId of the URL", async () => {
    client.fetch.mockResolvedValue(null);

    await PlayerPage(params).catch(() => undefined);

    expect(client.fetch).toHaveBeenCalledWith(PLAYER_BY_PSD_ID_QUERY, {
      psdId: "778",
    });
  });
});

describe("/spelers/[slug] generateMetadata", () => {
  it("names the tab, the share and the canonical URL after the player", async () => {
    client.fetch.mockResolvedValue(playerRow({ jerseyNumber: 7 }));

    const metadata = await generateMetadata(params);

    expect(metadata).toMatchObject({
      title: "Glenn Breugelmans",
      description: "Middenvelder bij KCVV Elewijt",
      alternates: { canonical: expect.stringMatching(/\/spelers\/778$/) },
      openGraph: {
        type: "profile",
        firstName: "Glenn",
        lastName: "Breugelmans",
      },
    });
  });

  it("keeps an unknown player out of the index", async () => {
    client.fetch.mockResolvedValue(null);

    await expect(generateMetadata(params)).resolves.toEqual({
      title: "Speler niet gevonden",
      robots: { index: false, follow: false },
    });
  });

  it("does not ask Google to drop a live page when the read fails", async () => {
    client.fetch.mockRejectedValue(new Error("Sanity is unreachable"));

    const metadata = await generateMetadata(params);

    expect(metadata).toEqual({ title: "Speler niet gevonden" });
  });
});
