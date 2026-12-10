import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The edges. A stand-in for `unstable_cache`, which needs Next's request scope:
// it records the options the module hands it. `after()` needs a live request
// scope too: collect its callbacks and run them by hand, which is what the
// framework does once the response is sent.
const cacheOptions = vi.hoisted(() => ({
  seen: [] as { keyParts: string[]; options: unknown }[],
}));
vi.mock("next/cache", () => ({
  unstable_cache: <T>(
    fn: () => Promise<T>,
    keyParts: string[],
    options: unknown,
  ) => {
    cacheOptions.seen.push({ keyParts, options });
    return fn;
  },
}));
const afterCallbacks = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock("next/server", () => ({
  after: (callback: () => unknown) => afterCallbacks.push(callback),
}));

// `redirect` and `notFound` stay REAL: each throws an error whose `digest`
// carries the HTTP status Next will answer with (`NEXT_REDIRECT;replace;<url>;307;`
// and `NEXT_HTTP_ERROR_FALLBACK;404`), so the assertions below pin the status,
// not just that "something threw".
import {
  isSafeRedirectTarget,
  redirectToShortLink,
  resolveShortLink,
} from "../short-links";

const LINKS = [
  { name: "stage", target: "/nieuws/herfststage-2026" },
  { name: "tornooi", target: "https://www.tournify.nl/live/kcvvelewijt2025" },
];

describe("getShortLinks", () => {
  it("caches under the short-link tag with no time limit of its own and a daily safety net", () => {
    expect(cacheOptions.seen).toEqual([
      {
        keyParts: ["short-links"],
        options: { revalidate: 86400, tags: ["shortLinks"] },
      },
    ]);
  });
});

describe("resolveShortLink", () => {
  it("finds a known name", () => {
    expect(resolveShortLink(LINKS, "stage")).toEqual(LINKS[0]);
  });

  it("matches case-insensitively, like the redirects() entries it replaces", () => {
    expect(resolveShortLink(LINKS, "Tornooi")).toEqual(LINKS[1]);
  });

  it("returns the stored name when the visitor used other casing", () => {
    expect(resolveShortLink(LINKS, "STAGE")?.name).toBe("stage");
  });

  it("returns null for an unknown name", () => {
    expect(resolveShortLink(LINKS, "onbekend")).toBeNull();
  });

  it("returns null for a name whose target is not safe to redirect to", () => {
    expect(
      resolveShortLink([{ name: "evil", target: "//evil.com" }], "evil"),
    ).toBeNull();
  });
});

describe("redirectToShortLink", () => {
  beforeEach(() => {
    afterCallbacks.length = 0;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const visit = (link: (typeof LINKS)[number] | null) => {
    try {
      redirectToShortLink(link);
    } catch (error) {
      return (error as { digest?: string }).digest ?? String(error);
    }
    throw new Error("the visit neither redirected nor 404ed");
  };

  it("sends a known name to an external target with a 307", () => {
    expect(visit(LINKS[1] ?? null)).toBe(
      "NEXT_REDIRECT;replace;https://www.tournify.nl/live/kcvvelewijt2025;307;",
    );
  });

  it("sends a known name to an own-site path with a 307", () => {
    expect(visit(LINKS[0] ?? null)).toBe(
      "NEXT_REDIRECT;replace;/nieuws/herfststage-2026;307;",
    );
  });

  it("answers an unknown name with the not-found page and a 404 status", () => {
    expect(visit(null)).toBe("NEXT_HTTP_ERROR_FALLBACK;404");
  });

  it("counts a known hit once, after the response", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("GA4_MEASUREMENT_ID", "G-TEST123");
    vi.stubEnv("GA4_API_SECRET", "s3cret");

    visit(LINKS[0] ?? null);
    expect(afterCallbacks).toHaveLength(1);
    expect(fetchMock).not.toHaveBeenCalled();

    await Promise.all(afterCallbacks.map((callback) => callback()));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).events).toEqual([
      { name: "short_link_click", params: { short_link_name: "stage" } },
    ]);
  });

  it("still redirects with a 307, and sends nothing, when the GA4 env is missing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("GA4_MEASUREMENT_ID", "G-TEST123");
    vi.stubEnv("GA4_API_SECRET", "");

    expect(visit(LINKS[0] ?? null)).toBe(
      "NEXT_REDIRECT;replace;/nieuws/herfststage-2026;307;",
    );
    await Promise.all(afterCallbacks.map((callback) => callback()));

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("still redirects with a 307 when the GA4 request is rejected", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("network down")),
    );
    vi.stubEnv("GA4_MEASUREMENT_ID", "G-TEST123");
    vi.stubEnv("GA4_API_SECRET", "s3cret");
    vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(visit(LINKS[0] ?? null)).toBe(
      "NEXT_REDIRECT;replace;/nieuws/herfststage-2026;307;",
    );
    await expect(
      Promise.all(afterCallbacks.map((callback) => callback())),
    ).resolves.toBeDefined();
  });

  it("counts nothing for an unknown name", () => {
    visit(null);
    expect(afterCallbacks).toHaveLength(0);
  });
});

describe("isSafeRedirectTarget", () => {
  it.each([
    "/nieuws/herfststage-2026",
    "/",
    "https://www.tournify.nl/live/kcvvelewijt2025",
  ])("allows %s", (target) => {
    expect(isSafeRedirectTarget(target)).toBe(true);
  });

  it.each([
    "//evil.com",
    "/\\evil.com",
    "http://example.be",
    "javascript:alert(1)",
    "https://",
    "/ spatie",
    "/a\nb",
    "",
  ])("refuses %j", (target) => {
    expect(isSafeRedirectTarget(target)).toBe(false);
  });
});
