/**
 * Search API route: the BFF proxy and the request validation (#4126). The
 * results, their ranking and the 400 messages are `loader.test.ts`; nothing
 * here runs a read through the runtime. The edge faked is `fetch`.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "./route";

const makePostRequest = (body: unknown): NextRequest => {
  return new NextRequest(new URL("/api/search", "http://localhost:3000"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
};

describe("POST /api/search", () => {
  const TEST_BFF_URL = "http://localhost:8787";

  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    vi.stubEnv("KCVV_API_URL", TEST_BFF_URL);
    vi.stubEnv("BFF_SHARED_SECRET", "test-bff-secret");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("proxies to BFF and returns results", async () => {
    const bffResponse = {
      results: [
        {
          id: "doc-1",
          slug: "kantine",
          type: "responsibility",
          score: 0.9,
          title: "Kantine",
          excerpt: "...",
        },
      ],
    };
    vi.mocked(fetch).mockResolvedValueOnce(Response.json(bffResponse));

    const requestBody = { query: "kantine", type: "responsibility", limit: 5 };
    const response = await POST(makePostRequest(requestBody));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.results).toHaveLength(1);
    expect((body.results as Array<{ slug: string }>)[0]!.slug).toBe("kantine");
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      `${TEST_BFF_URL}/search`,
      expect.objectContaining({
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-kcvv-bff-key": "test-bff-secret",
        },
        body: JSON.stringify(requestBody),
      }),
    );
  });

  const forwardedIp = async (headers: Record<string, string>) => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ results: [] }));
    await POST(
      new NextRequest(new URL("/api/search", "http://localhost:3000"), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ query: "kantine" }),
      }),
    );
    const init = vi.mocked(fetch).mock.calls[0]![1] as RequestInit;
    return (init.headers as Record<string, string>)["x-kcvv-client-ip"];
  };

  it("forwards the visitor IP as x-kcvv-client-ip: the first x-vercel-forwarded-for value (#3468)", async () => {
    expect(
      await forwardedIp({
        "x-vercel-forwarded-for": "203.0.113.7, 10.0.0.1",
        "x-real-ip": "198.51.100.1",
      }),
    ).toBe("203.0.113.7");
  });

  it("falls back to x-real-ip, else sends no client IP (#3468)", async () => {
    expect(await forwardedIp({ "x-real-ip": "198.51.100.1" })).toBe(
      "198.51.100.1",
    );
    vi.mocked(fetch).mockClear();
    expect(await forwardedIp({})).toBeUndefined();
  });

  it("passes a 429 from the BFF through with its status (#3468)", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json(
        { error: "Too many searches, try again in a minute" },
        { status: 429 },
      ),
    );
    const response = await POST(makePostRequest({ query: "kantine" }));
    expect(response.status).toBe(429);
  });

  it("returns 503 without calling the BFF when BFF_SHARED_SECRET is unset", async () => {
    vi.stubEnv("BFF_SHARED_SECRET", undefined);
    const response = await POST(makePostRequest({ query: "test" }));
    expect(response.status).toBe(503);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("returns 503 when KCVV_API_URL is not set", async () => {
    vi.stubEnv("KCVV_API_URL", undefined);
    const response = await POST(makePostRequest({ query: "test" }));
    expect(response.status).toBe(503);
  });

  it("returns 503 without calling the BFF when KCVV_API_URL is blank", async () => {
    vi.stubEnv("KCVV_API_URL", "  ");
    const response = await POST(makePostRequest({ query: "test" }));
    expect(response.status).toBe(503);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("returns 500 when BFF fetch throws", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error("network error"));
    const response = await POST(makePostRequest({ query: "test" }));
    expect(response.status).toBe(500);
  });

  it("wraps a non-JSON error body from the search service as { error }, keeping its status", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response("Bad gateway", { status: 502 }),
    );

    const response = await POST(makePostRequest({ query: "test" }));

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "Bad gateway" });
  });

  it("falls back to a generic message when the non-JSON error body is empty", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response("", { status: 504 }));

    const response = await POST(makePostRequest({ query: "test" }));

    expect(response.status).toBe(504);
    expect(await response.json()).toEqual({
      error: "Unknown error from search service",
    });
  });
});

describe("GET /api/search", () => {
  it("answers an invalid request with a 400 and the message, before any read", async () => {
    const response = await GET(
      new NextRequest(
        new URL("/api/search?q=test&type=invalid", "http://localhost:3000"),
      ),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid type" });
  });
});
