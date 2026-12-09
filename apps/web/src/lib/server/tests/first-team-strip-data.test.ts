/**
 * `getFirstTeamStripData` (#4096), the strip's entry point: the runtime, the
 * team read and the BFF read run for real. The edges are faked: the Sanity
 * client library (`createClient`) and `fetch`, which the BFF client reaches.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TEAMS_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import { createRawMatch } from "@/lib/utils/match.fixtures";

const { client } = vi.hoisted(() => {
  const fake = { fetch: vi.fn(), withConfig: vi.fn() };
  fake.withConfig.mockReturnValue(fake);
  return { client: fake };
});
vi.mock("@sanity/client", () => ({ createClient: () => client }));

import { getFirstTeamStripData } from "../match-data";

const A_TEAM = {
  _id: "a",
  psdId: "111",
  name: "KCVV Elewijt",
  displayName: null,
  slug: "eerste-elftallen-a",
  age: null,
  division: null,
  divisionFull: null,
  teamImageUrl: null,
} satisfies TEAMS_QUERY_RESULT[number];

describe("getFirstTeamStripData", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    client.fetch.mockReset();
  });

  it("serves the A side's next fixture from the BFF feed", async () => {
    client.fetch.mockResolvedValue([A_TEAM]);
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json([
        createRawMatch({
          id: 77,
          status: "scheduled",
          date: new Date("2099-01-01T15:00:00Z"),
        }),
      ]),
    );

    const data = await getFirstTeamStripData();

    expect(data?.fixture?.id).toBe(77);
    expect(String(vi.mocked(fetch).mock.calls[0]?.[0])).toMatch(/\/111\b/);
  });

  it("hides the strip, with a warning, when the BFF read fails", async () => {
    client.fetch.mockResolvedValue([A_TEAM]);
    vi.mocked(fetch).mockRejectedValueOnce(new Error("down"));

    await expect(getFirstTeamStripData()).resolves.toBeNull();
    // The BFF was asked: the strip hid because of its failure, not Sanity's.
    expect(fetch).toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining("[MatchStrip] strip read failed"),
      expect.anything(),
    );
  });
});
