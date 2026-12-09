import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { GET } from "./route";

// Its own file: a runtime whose layer failed to build stays broken for the
// rest of the module, so no other test may share it (`route.test.ts`).
describe("GET /api/matches/upcoming when the runtime breaks (#4096)", () => {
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

  it("answers 502, uncached, and logs the defect", async () => {
    // A defect (the Sanity layer cannot read its env) makes `runPromise`
    // reject instead of failing typed, so the route's `catch` answers.
    vi.stubEnv("NEXT_PUBLIC_SANITY_PROJECT_ID", "");

    const response = await GET();

    expect(response.status).toBe(502);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(fetch).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(
      "[Upcoming matches API] BFF error:",
      expect.any(Error),
    );
  });
});
