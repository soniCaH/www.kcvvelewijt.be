import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { GET } from "./route";

// The BFF is reached over `fetch`, the outer boundary: the route, the runtime
// and `BffService` stay real, so the schema decode and the failure mapping run.
const LIST = [
  {
    id: 3414,
    date: "2026-11-30T15:00:00.000Z",
    home_team: { id: 1235, name: "KCVV Elewijt" },
    away_team: { id: 2, name: "KFC Turnhout" },
    status: "scheduled",
    competition: "3e Provinciale A",
    competitionType: "league",
    is_home: true,
  },
];

describe("GET /api/matches/upcoming (#3920)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    vi.stubEnv("KCVV_API_URL", "http://localhost:8787");
    vi.stubEnv("BFF_SHARED_SECRET", "test-bff-secret");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("serves the BFF list, CDN-cached for at least a day, to any origin", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json(LIST));

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(LIST);
    const sMaxAge = /s-maxage=(\d+)/.exec(
      response.headers.get("Cache-Control") ?? "",
    );
    expect(Number(sMaxAge?.[1])).toBeGreaterThanOrEqual(86_400);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("never caches a failed BFF answer", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({ error: "down" }, { status: 503 }),
    );

    const response = await GET();

    expect(response.status).toBe(502);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("answers 502, uncached, when the BFF call breaks", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error("down"));

    const response = await GET();

    expect(response.status).toBe(502);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("answers 503 without calling the BFF when it is not configured", async () => {
    vi.stubEnv("BFF_SHARED_SECRET", undefined);

    const response = await GET();

    expect(response.status).toBe(503);
    expect(fetch).not.toHaveBeenCalled();
  });
});
