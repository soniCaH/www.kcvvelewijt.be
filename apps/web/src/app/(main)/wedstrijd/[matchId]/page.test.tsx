/**
 * `/wedstrijd/[matchId]` — a `matchId` that is not a strict PSD id
 * (`parsePsdId`) 404s in the layout, the page and the metadata before any
 * read (#3486), so `123abc`, `123abd`, … never become fresh ISR entries that
 * each cost a PSD read. No read is set up here: one would reach the real
 * runtime and fail the test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  // Carries Next's real digest so `unstable_rethrow` treats it as control flow.
  notFound: () => {
    throw Object.assign(new Error("NEXT_NOT_FOUND"), {
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
  },
}));

import MatchPage, { generateMetadata } from "./page";
import MatchLayout from "./layout";

const params = (matchId: string) => Promise.resolve({ matchId });

describe("/wedstrijd/[matchId] rejects a non-strict id before any read (#3486)", () => {
  it.each(["123abc", "-1", "1234567890", "03602", "0"])(
    "404s %j in the layout, the page and the metadata",
    async (matchId) => {
      await expect(
        MatchLayout({ children: null, params: params(matchId) }),
      ).rejects.toThrow("NEXT_NOT_FOUND");
      await expect(MatchPage({ params: params(matchId) })).rejects.toThrow(
        "NEXT_NOT_FOUND",
      );
      const metadata = await generateMetadata({ params: params(matchId) });
      expect(metadata.robots).toEqual({ index: false, follow: false });
    },
  );
});

describe("/wedstrijd/[matchId] metadata after the read (#3135)", () => {
  // The BFF is reached over `fetch`, the outer boundary: `readMatch`, the
  // runtime and `BffService` stay real.
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    vi.stubEnv("KCVV_API_URL", "http://localhost:8787");
    vi.stubEnv("BFF_SHARED_SECRET", "test-bff-secret");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("lets an unknown match's notFound() through instead of a baked-in title", async () => {
    vi.mocked(fetch).mockResolvedValue(
      Response.json(
        { error: "Not found", _tag: "HttpNotFound" },
        { status: 404 },
      ),
    );
    await expect(generateMetadata({ params: params("999") })).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
  });

  it("degrades to the generic title on a genuine read failure", async () => {
    vi.mocked(fetch).mockRejectedValue(new Error("BFF down"));
    await expect(generateMetadata({ params: params("998") })).resolves.toEqual({
      title: "Wedstrijd niet gevonden",
    });
  });
});
