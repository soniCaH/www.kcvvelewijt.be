import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { SanityClient } from "@sanity/client";

const { validatePreviewUrl, enable } = vi.hoisted(() => ({
  validatePreviewUrl: vi.fn(),
  enable: vi.fn(),
}));

vi.mock("@sanity/preview-url-secret", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@sanity/preview-url-secret")>()),
  validatePreviewUrl,
}));
vi.mock("next/headers", () => ({
  draftMode: async () => ({ isEnabled: false, enable }),
}));

import { GET } from "./route";

const enableUrl = (pathname: string | null, secret = "s3cret") => {
  const url = new URL("https://www.kcvvelewijt.be/api/preview/enable");
  url.searchParams.set("sanity-preview-secret", secret);
  if (pathname !== null)
    url.searchParams.set("sanity-preview-pathname", pathname);
  return new Request(url);
};

// The real client is built from the env (#3981); building it makes no request.
describe("GET /api/preview/enable", () => {
  beforeEach(() => {
    enable.mockReset();
    validatePreviewUrl.mockReset();
    validatePreviewUrl.mockResolvedValue({ isValid: true });
    vi.stubEnv("NEXT_PUBLIC_SANITY_PROJECT_ID", "p");
    vi.stubEnv("NEXT_PUBLIC_SANITY_DATASET", "d");
    vi.stubEnv("SANITY_API_READ_TOKEN", "t");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns 503 without the project id (the client cannot be built)", async () => {
    vi.stubEnv("NEXT_PUBLIC_SANITY_PROJECT_ID", undefined);
    const res = await GET(enableUrl("/nieuws/x"));
    expect(res.status).toBe(503);
    expect(enable).not.toHaveBeenCalled();
  });

  it("returns 503 without the read token", async () => {
    vi.stubEnv("SANITY_API_READ_TOKEN", undefined);
    const res = await GET(enableUrl("/nieuws/x"));
    expect(res.status).toBe(503);
    expect(enable).not.toHaveBeenCalled();
  });

  it("checks the secret with the published client and its read token", async () => {
    await GET(enableUrl("/nieuws/x"));
    expect(validatePreviewUrl).toHaveBeenCalledOnce();
    const [client, url] = validatePreviewUrl.mock.calls[0] as [
      SanityClient,
      string,
    ];
    expect(client.config()).toMatchObject({
      projectId: "p",
      dataset: "d",
      token: "t",
      perspective: "published",
    });
    expect(url).toContain("sanity-preview-secret=s3cret");
  });

  it("returns 401 and sets no cookie for a bad or expired secret", async () => {
    validatePreviewUrl.mockResolvedValue({ isValid: false });
    const res = await GET(enableUrl("/nieuws/x"));
    expect(res.status).toBe(401);
    expect(enable).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBeNull();
  });

  it("returns 401 for a missing secret", async () => {
    validatePreviewUrl.mockResolvedValue({ isValid: false });
    const res = await GET(enableUrl("/nieuws/x", ""));
    expect(res.status).toBe(401);
    expect(enable).not.toHaveBeenCalled();
  });

  it.each([
    ["a protocol-relative URL", "//evil.example/x"],
    ["an absolute URL", "https://evil.example/x"],
    ["a backslash host", "/\\evil.example"],
    ["a relative path", "nieuws/x"],
    ["no target", null],
  ])("returns 400 and sets no cookie for %s", async (_label, target) => {
    const res = await GET(enableUrl(target));
    expect(res.status).toBe(400);
    expect(enable).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBeNull();
  });

  it.each([
    ["/.//evil.example"],
    ["/%2e//evil.example"],
    ["/a/..//evil.example"],
    ["/./\\evil.example"],
  ])(
    "never redirects off-site for the dot-segment target %s",
    async (target) => {
      const res = await GET(enableUrl(target));
      const location = res.headers.get("location");
      if (res.status === 307) {
        expect(new URL(location!).origin).toBe("https://www.kcvvelewijt.be");
      } else {
        expect(res.status).toBe(400);
        expect(location).toBeNull();
      }
    },
  );

  it("enables preview mode and redirects 307 to the path for a valid secret", async () => {
    const res = await GET(enableUrl("/nieuws/mijn-artikel?x=1"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://www.kcvvelewijt.be/nieuws/mijn-artikel?x=1",
    );
    expect(enable).toHaveBeenCalledOnce();
  });
});
