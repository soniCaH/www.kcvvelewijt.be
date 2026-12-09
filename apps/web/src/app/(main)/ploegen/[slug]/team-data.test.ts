import { describe, it, expect, vi, beforeEach } from "vitest";

// `fetchTeamOrNull` wraps itself in React's request-scoped `cache()`, which has
// no request boundary under Vitest; pass it through so cases do not share results.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  };
});

// The edge: the Sanity client library. The real `SanityService` and
// repository run on top of it.
const { client } = vi.hoisted(() => {
  const fake = { fetch: vi.fn(), withConfig: vi.fn() };
  fake.withConfig.mockReturnValue(fake);
  return { client: fake };
});
vi.mock("@sanity/client", () => ({ createClient: () => client }));

import { TEAM_BY_SLUG_QUERY } from "@/lib/repositories/team.repository";
import { teamRow } from "./team.fixtures";
import { fetchTeamOrNull } from "./team-data";

describe("fetchTeamOrNull", () => {
  beforeEach(() => {
    client.fetch.mockReset();
  });

  // Untagged (#3483, #3915): no `teams` tag, so a team publish does not
  // rebuild every `/ploegen/<slug>`; no `sponsors` tag, the read holds no Sponsor.
  it("reads the team untagged", async () => {
    client.fetch.mockResolvedValue(null);

    await expect(fetchTeamOrNull("kcvv-elewijt-u13")).resolves.toBeNull();

    expect(client.fetch).toHaveBeenCalledWith(TEAM_BY_SLUG_QUERY, {
      slug: "kcvv-elewijt-u13",
    });
  });

  it("returns the team the repository maps", async () => {
    client.fetch.mockResolvedValue(teamRow({ displayName: "U13 Groen" }));

    await expect(fetchTeamOrNull("kcvv-elewijt-u13")).resolves.toMatchObject({
      displayName: "U13 Groen",
      teamType: "youth",
    });
  });

  // A subject read: only `null` is a 404, a failed read takes the page down.
  it("rejects when the read fails, instead of reading as no such team", async () => {
    client.fetch.mockImplementation(() =>
      Promise.reject(new Error("Sanity is unreachable")),
    );

    await expect(fetchTeamOrNull("kcvv-elewijt-u13")).rejects.toMatchObject({
      _tag: "SanityReadError",
    });
  });
});
