/**
 * The route's own contract (#2864, #2968): an unknown staff member reaches the
 * not-found page with its digest intact and a noindex title; a failed read
 * never reads as "no such member" in the metadata. The lookup runs for real
 * over the Sanity client library, the edge.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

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

import { STAFF_MEMBER_BY_PSD_ID_QUERY } from "@/lib/repositories/staff.repository";
import { staffRow } from "./staff.fixtures";
import StafPage, { generateMetadata } from "./page";

const params = { params: Promise.resolve({ slug: "10049" }) };

beforeEach(() => {
  client.fetch.mockReset();
});

describe("/staf/[slug] page", () => {
  it("reaches the not-found page, digest intact, for an unknown member", async () => {
    client.fetch.mockResolvedValue(null);

    const rejection = await StafPage(params).then(
      () => {
        throw new Error("expected StafPage to reject");
      },
      (error: unknown) => error,
    );

    expect(rejection).toMatchObject({
      digest: expect.stringMatching(/^NEXT_HTTP_ERROR_FALLBACK;404/),
    });
  });

  it("reads the member by the psdId of the URL", async () => {
    client.fetch.mockResolvedValue(null);

    await StafPage(params).catch(() => undefined);

    expect(client.fetch).toHaveBeenCalledWith(STAFF_MEMBER_BY_PSD_ID_QUERY, {
      psdId: "10049",
    });
  });
});

describe("/staf/[slug] generateMetadata", () => {
  it("names the tab, the share and the canonical URL after the member", async () => {
    client.fetch.mockResolvedValue(staffRow());

    const metadata = await generateMetadata(params);

    expect(metadata).toMatchObject({
      title: "Dennis Thyssens",
      description: "KCVV Elewijt stafmedewerker",
      alternates: { canonical: expect.stringMatching(/\/staf\/10049$/) },
      openGraph: { type: "profile", firstName: "Dennis", lastName: "Thyssens" },
    });
  });

  it("keeps an unknown member out of the index", async () => {
    client.fetch.mockResolvedValue(null);

    await expect(generateMetadata(params)).resolves.toEqual({
      title: "Stafmedewerker niet gevonden",
      robots: { index: false, follow: false },
    });
  });

  it("does not ask Google to drop a live page when the read fails", async () => {
    client.fetch.mockRejectedValue(new Error("Sanity is unreachable"));

    const metadata = await generateMetadata(params);

    expect(metadata).toEqual({ title: "Stafmedewerker niet gevonden" });
  });
});
