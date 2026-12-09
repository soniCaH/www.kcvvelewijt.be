/**
 * Route-level tests for the legacy youth URL resolver (#2227). The pure
 * resolution logic is unit-tested in src/lib/seo/tests/legacy-redirect.test.ts;
 * these assert the route wiring — that it 308s (permanentRedirect) to the right
 * canonical path and 404s (notFound) when nothing resolves. The player and
 * staff resolvers are in `legacy-person-routes.test.ts`.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  permanentRedirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

vi.mock("@/lib/effect/runtime", () => ({ runPromise: vi.fn() }));

const { runPromise } = await import("@/lib/effect/runtime");
const mockRun = vi.mocked(runPromise);

const youth = await import("./(landing)/jeugd/[slug]/page");

const youthRows = [
  { slug: "kcvve-u9-groen", age: "U9" },
  { slug: "kcvve-u9-wit", age: "U9" },
];

beforeEach(() => {
  vi.clearAllMocks();
});

describe("legacy youth redirect route", () => {
  it("/jeugd/<age> 308s to /ploegen/<resolved-slug>", async () => {
    mockRun.mockResolvedValueOnce(youthRows);
    await expect(
      youth.default({ params: Promise.resolve({ slug: "u9" }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/ploegen/kcvve-u9-groen");
  });

  it("404s an unknown youth age", async () => {
    mockRun.mockResolvedValueOnce(youthRows);
    await expect(
      youth.default({ params: Promise.resolve({ slug: "u99" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
