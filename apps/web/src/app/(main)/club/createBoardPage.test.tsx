import { describe, expect, it, vi, beforeEach } from "vitest";
import { teamRow } from "../ploegen/[slug]/team.fixtures";

// `fetchBoardTeamOrNotFound` wraps itself in React's request-scoped `cache()`,
// which has no request boundary under Vitest; pass it through.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  };
});

// The edge: the Sanity client library. The real `SanityService` and the team
// repository run on top of it, so the test sees exactly what `createBoardPage`
// asks Sanity for.
const { client } = vi.hoisted(() => {
  const fake = { fetch: vi.fn(), withConfig: vi.fn() };
  fake.withConfig.mockReturnValue(fake);
  return { client: fake };
});
vi.mock("@sanity/client", () => ({ createClient: () => client }));

import { TEAM_BY_SLUG_QUERY } from "@/lib/repositories/team.repository";
import { createBoardPage } from "./createBoardPage";

describe("createBoardPage read (#3483)", () => {
  beforeEach(() => {
    client.fetch.mockReset();
  });

  it("tags the board team read with teams, staff and players, and no revalidate", async () => {
    client.fetch.mockResolvedValue(teamRow({ slug: "bestuur" }));
    const { Layout } = createBoardPage({
      slug: "bestuur",
      fallbackDescription: "d",
      fallbackTitle: "t",
    });

    await Layout({ children: null });

    expect(client.fetch).toHaveBeenCalledWith(
      TEAM_BY_SLUG_QUERY,
      { slug: "bestuur" },
      { next: { tags: ["teams", "staff", "players"] } },
    );
  });
});
