/**
 * The route's own contract (#3041, #2968): an unknown team reaches the
 * not-found page with its digest intact, and no BFF read happens for it. The
 * team lookup runs for real over the Sanity client library, the edge.
 */
import { describe, it, expect, vi } from "vitest";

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

import WedstrijdenPage from "./page";

describe("/ploegen/[slug]/wedstrijden", () => {
  it("reaches the not-found page, digest intact, when the TEAM is unknown", async () => {
    client.fetch.mockResolvedValue(null);

    const rejection = await WedstrijdenPage({
      params: Promise.resolve({ slug: "geen-zo-een-ploeg" }),
    }).then(
      () => {
        throw new Error("expected WedstrijdenPage to reject");
      },
      (error: unknown) => error,
    );

    // The `!team` branch calls `notFound()` outside the Effect chain, so the
    // throw never passes through `runPromise`: this is the route's contract,
    // not a guard on #3034's digest fix (`runtime.test.ts` owns that).
    expect(rejection).toMatchObject({
      digest: expect.stringMatching(/^NEXT_HTTP_ERROR_FALLBACK;404/),
    });
  });
});
