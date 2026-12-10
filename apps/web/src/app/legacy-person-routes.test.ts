/**
 * The legacy Gatsby player and staff URLs (#2227, #3993): old Drupal and Gatsby
 * links resolve through `/player/<name-slug>`, `/players/<name-slug>` and
 * `/staff/<name-slug>`, so every redirect and every 404 below stays as it was.
 * The routes run for real over the Sanity client library, the edge: a redirect
 * or a 404 reaches Next with its digest intact.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const { client } = vi.hoisted(() => {
  const fake = { fetch: vi.fn(), withConfig: vi.fn() };
  fake.withConfig.mockReturnValue(fake);
  return { client: fake };
});
vi.mock("@sanity/client", () => ({ createClient: () => client }));

import LegacyPlayerRoute from "./player/[slug]/page";
import LegacyPlayersRoute from "./players/[slug]/page";
import LegacyStaffRoute from "./staff/[slug]/page";

const personRows = [
  { psdId: "123", firstName: "Jan", lastName: "Janssens" },
  { psdId: "456", firstName: "Rémi", lastName: "Mendes" },
];

const rejectionOf = (route: Promise<unknown>) =>
  route.then(
    () => {
      throw new Error("expected the route to redirect, 404 or fail");
    },
    (error: unknown) => error,
  );

const redirectTo = (path: string) => ({
  digest: `NEXT_REDIRECT;replace;${path};308;`,
});

const notFoundDigest = {
  digest: expect.stringMatching(/^NEXT_HTTP_ERROR_FALLBACK;404/),
};

const params = (slug: string) => ({ params: Promise.resolve({ slug }) });

beforeEach(() => {
  client.fetch.mockReset();
  client.fetch.mockResolvedValue(personRows);
});

describe.each([
  { route: "/player", page: LegacyPlayerRoute },
  { route: "/players", page: LegacyPlayersRoute },
])("$route/<name-slug>", ({ page }) => {
  it("308s a name-slug to /spelers/<psdId>", async () => {
    await expect(
      rejectionOf(page(params("jan-janssens"))),
    ).resolves.toMatchObject(redirectTo("/spelers/123"));
  });

  it("matches an accented name through its slug", async () => {
    await expect(
      rejectionOf(page(params("remi-mendes"))),
    ).resolves.toMatchObject(redirectTo("/spelers/456"));
  });

  it("takes a psdId as it is", async () => {
    await expect(rejectionOf(page(params("456")))).resolves.toMatchObject(
      redirectTo("/spelers/456"),
    );
  });

  it("404s a person nobody has that name", async () => {
    await expect(
      rejectionOf(page(params("piet-pieters"))),
    ).resolves.toMatchObject(notFoundDigest);
  });

  it("404s a person without a psdId", async () => {
    client.fetch.mockResolvedValue([
      { psdId: null, firstName: "Jan", lastName: "Janssens" },
    ]);
    await expect(
      rejectionOf(page(params("jan-janssens"))),
    ).resolves.toMatchObject(notFoundDigest);
  });

  it("reads every player of the club, tagged players, for a day", async () => {
    await rejectionOf(page(params("jan-janssens")));

    expect(client.fetch).toHaveBeenCalledTimes(1);
    expect(client.fetch).toHaveBeenCalledWith(
      expect.stringContaining('*[_type == "player"'),
      {},
      { next: { revalidate: 60 * 60 * 24, tags: ["players"] } },
    );
  });

  it("fails the page on a failed read, never reads it as an unknown person", async () => {
    client.fetch.mockRejectedValue(new Error("Sanity is unreachable"));
    await expect(
      rejectionOf(page(params("jan-janssens"))),
    ).resolves.toMatchObject({
      _tag: "SanityReadError",
    });
  });
});

describe("/staff/<name-slug>", () => {
  it("308s a name-slug to /staf/<psdId>", async () => {
    await expect(
      rejectionOf(LegacyStaffRoute(params("jan-janssens"))),
    ).resolves.toMatchObject(redirectTo("/staf/123"));
  });

  it("takes a psdId as it is", async () => {
    await expect(
      rejectionOf(LegacyStaffRoute(params("456"))),
    ).resolves.toMatchObject(redirectTo("/staf/456"));
  });

  it("404s a person nobody has that name", async () => {
    await expect(
      rejectionOf(LegacyStaffRoute(params("piet-pieters"))),
    ).resolves.toMatchObject(notFoundDigest);
  });

  it("reads the staff members that are not archived, tagged staff, for a day", async () => {
    await rejectionOf(LegacyStaffRoute(params("jan-janssens")));

    expect(client.fetch).toHaveBeenCalledTimes(1);
    expect(client.fetch).toHaveBeenCalledWith(
      expect.stringMatching(/_type == "staffMember".*archived != true/),
      {},
      { next: { revalidate: 60 * 60 * 24, tags: ["staff"] } },
    );
  });

  it("fails the page on a failed read, never reads it as an unknown person", async () => {
    client.fetch.mockRejectedValue(new Error("Sanity is unreachable"));
    await expect(
      rejectionOf(LegacyStaffRoute(params("jan-janssens"))),
    ).resolves.toMatchObject({ _tag: "SanityReadError" });
  });
});
