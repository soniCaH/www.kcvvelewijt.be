/**
 * A same-segment `layout.tsx` gets a real `404`, not a soft one (#2968)
 *
 * `loading.tsx` wraps `page.js` and nested `layout.js` files in a
 * `<Suspense>` boundary, but never the `layout.js` in its own segment (Next
 * docs, `node_modules/next/dist/docs/.../loading.md`). So a same-segment
 * layout's existence check runs in the render shell, before that boundary
 * opens and the response commits to `200` — moving the check there is what
 * turns a soft 404 (200 + noindex) into a real one.
 *
 * A unit test cannot observe an HTTP status code — that needs a real
 * `next build` + `next start` + `curl` (see the PR body's status table).
 * What a unit test *can* lock is the mechanism that status is read from:
 * Next's `notFound()` throws a plain `Error` whose `.digest` is
 * `NEXT_HTTP_ERROR_FALLBACK;404` — `app-render.tsx`'s catch reads exactly
 * that string to set `res.statusCode` (see
 * `docs/research/nextjs-notfound-status-under-suspense.md` §2.3). Each case
 * below asserts a layout either produces that digest (unknown param) or
 * passes `children` through untouched (known param).
 *
 * Each route's fetch function is mocked at its own module (`./read`,
 * `./article-data` or `./team-data`) rather than through the Effect/repository
 * layer — the repository-level existence semantics are already covered by that
 * route's own tests; this file's job is only the layout's placement in the
 * shell, which is orthogonal to how the entity is fetched. The three board
 * layouts share the one cached read of `club/board-page/read`.
 *
 * The event route (#3992) and the two person routes (`/spelers`, `/staf`,
 * #3993) are not here (#3996): they used to run the real `runPromise` over a
 * fake of the Sanity client library, which goes through the `ManagedRuntime`,
 * and no test does (#3944 rule 2). What their layouts decide is read off the
 * loaders' own tests (`isEventNotFound`, the repositories' `null` for an
 * unknown id), and the status a visitor gets is `test/e2e/routes.spec.ts`. The
 * strip the player layout mounts above its children is pinned by rule 14 of
 * `cross-page-consistency.test.ts`.
 *
 * @see https://github.com/soniCaH/www.kcvvelewijt.be/issues/2968
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { createElement } from "react";

const {
  mockFetchArticle,
  mockFetchClubPage,
  mockFetchGallery,
  mockReadOpponentPage,
  mockReadMatch,
  mockFetchTeam,
  mockReadBoard,
} = vi.hoisted(() => ({
  mockFetchArticle: vi.fn(),
  mockFetchClubPage: vi.fn(),
  mockFetchGallery: vi.fn(),
  mockReadOpponentPage: vi.fn(),
  mockReadMatch: vi.fn(),
  mockFetchTeam: vi.fn(),
  mockReadBoard: vi.fn(),
}));

vi.mock("@/app/(main)/nieuws/[slug]/article-data", () => ({
  fetchArticleOrNull: mockFetchArticle,
}));

vi.mock("@/app/(main)/club/[slug]/read", () => ({
  readClubPage: mockFetchClubPage,
}));

vi.mock("@/app/(main)/galerij/[slug]/read", () => ({
  readGallery: mockFetchGallery,
}));

vi.mock("@/app/(main)/tegenstander/[clubId]/read", () => ({
  readOpponentPage: mockReadOpponentPage,
}));

vi.mock("@/app/(main)/wedstrijd/[matchId]/read", () => ({
  readMatch: mockReadMatch,
}));

vi.mock("@/app/(main)/ploegen/[slug]/team-data", () => ({
  fetchTeamOrNull: mockFetchTeam,
}));

vi.mock("@/app/(main)/club/board-page/read", () => ({
  readBoardPage: mockReadBoard,
}));

import ArticleLayout from "@/app/(main)/nieuws/[slug]/layout";
import ClubPageLayout from "@/app/(main)/club/[slug]/layout";
import GalleryLayout from "@/app/(main)/galerij/[slug]/layout";
import OpponentLayout from "@/app/(main)/tegenstander/[clubId]/layout";
import OpponentPage, {
  generateMetadata as generateOpponentMetadata,
} from "@/app/(main)/tegenstander/[clubId]/page";
import MatchLayout from "@/app/(main)/wedstrijd/[matchId]/layout";
import TeamSegmentLayout from "@/app/(main)/ploegen/[slug]/layout";
import BestuurLayout from "@/app/(main)/club/bestuur/layout";
import JeugdbestuurLayout from "@/app/(main)/club/jeugdbestuur/layout";
import AngelsLayout from "@/app/(main)/club/angels/layout";
import { MatchStripSlot } from "@/components/layout/MatchStrip";

/** A stable, identity-checkable stand-in for `children` — proves a resolving
 * layout passes it through untouched rather than swallowing or replacing it. */
const CHILDREN = createElement("div", { "data-testid": "children-sentinel" });

const NOT_FOUND_DIGEST = /^NEXT_HTTP_ERROR_FALLBACK;404/;

/** The match layout also mounts the strip (#3027) and returns a fragment:
 * `<MatchStripSlot />` first, then `children`, still untouched. */
const STRIP_THEN_CHILDREN = expect.objectContaining({
  props: {
    children: [expect.objectContaining({ type: MatchStripSlot }), CHILDREN],
  },
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("(main)/nieuws/[slug]/layout — #2968", () => {
  it("throws notFound()'s digest for an unknown slug", async () => {
    mockFetchArticle.mockResolvedValue(null);
    await expect(
      ArticleLayout({
        children: CHILDREN,
        params: Promise.resolve({ slug: "unknown" }),
      }),
    ).rejects.toMatchObject({
      digest: expect.stringMatching(NOT_FOUND_DIGEST),
    });
  });

  it("passes children through for a known slug", async () => {
    mockFetchArticle.mockResolvedValue({ id: "article-1" });
    await expect(
      ArticleLayout({
        children: CHILDREN,
        params: Promise.resolve({ slug: "een-artikel" }),
      }),
    ).resolves.toBe(CHILDREN);
  });
});

describe("(main)/club/[slug]/layout — #2968", () => {
  it("throws notFound()'s digest for an unknown slug", async () => {
    mockFetchClubPage.mockResolvedValue(null);
    await expect(
      ClubPageLayout({
        children: CHILDREN,
        params: Promise.resolve({ slug: "unknown" }),
      }),
    ).rejects.toMatchObject({
      digest: expect.stringMatching(NOT_FOUND_DIGEST),
    });
  });

  it("passes children through for a known slug", async () => {
    mockFetchClubPage.mockResolvedValue({
      id: "page-1",
      title: "Praktische informatie",
    });
    await expect(
      ClubPageLayout({
        children: CHILDREN,
        params: Promise.resolve({ slug: "praktische-informatie" }),
      }),
    ).resolves.toBe(CHILDREN);
  });
});

describe.each([
  ["bestuur", BestuurLayout],
  ["jeugdbestuur", JeugdbestuurLayout],
  ["angels", AngelsLayout],
])("(main)/club/%s/layout — #3483", (slug, Layout) => {
  it("throws notFound()'s digest when the board team does not exist", async () => {
    mockReadBoard.mockResolvedValue(null);
    await expect(Layout({ children: CHILDREN })).rejects.toMatchObject({
      digest: expect.stringMatching(NOT_FOUND_DIGEST),
    });
  });

  it("passes children through when the board team exists", async () => {
    mockReadBoard.mockResolvedValue({ slug });
    await expect(Layout({ children: CHILDREN })).resolves.toBe(CHILDREN);
  });

  // The slug is written by hand in each layout: a copied layout that kept
  // another board's slug would check the wrong team (#4116).
  it("checks its own board's slug", async () => {
    mockReadBoard.mockResolvedValue({ slug });
    await Layout({ children: CHILDREN });
    expect(mockReadBoard).toHaveBeenCalledWith(slug);
  });
});

describe("(main)/galerij/[slug]/layout — #2968", () => {
  it("throws notFound()'s digest for an unknown slug", async () => {
    mockFetchGallery.mockResolvedValue(null);
    await expect(
      GalleryLayout({
        children: CHILDREN,
        params: Promise.resolve({ slug: "unknown" }),
      }),
    ).rejects.toMatchObject({
      digest: expect.stringMatching(NOT_FOUND_DIGEST),
    });
  });

  it("passes children through for a known slug", async () => {
    mockFetchGallery.mockResolvedValue({ id: "gallery-1" });
    await expect(
      GalleryLayout({
        children: CHILDREN,
        params: Promise.resolve({ slug: "een-galerij" }),
      }),
    ).resolves.toBe(CHILDREN);
  });
});

describe("(main)/tegenstander/[clubId]/layout — #2968", () => {
  it("throws notFound()'s digest for a non-numeric clubId, without calling readOpponentPage", async () => {
    await expect(
      OpponentLayout({
        children: CHILDREN,
        params: Promise.resolve({ clubId: "not-a-number" }),
      }),
    ).rejects.toMatchObject({
      digest: expect.stringMatching(NOT_FOUND_DIGEST),
    });
    expect(mockReadOpponentPage).not.toHaveBeenCalled();
  });

  it("throws notFound()'s digest when readOpponentPage resolves no data", async () => {
    mockReadOpponentPage.mockResolvedValue({ _tag: "NotFound" });
    await expect(
      OpponentLayout({
        children: CHILDREN,
        params: Promise.resolve({ clubId: "1235" }),
      }),
    ).rejects.toMatchObject({
      digest: expect.stringMatching(NOT_FOUND_DIGEST),
    });
  });

  it("passes children through for a known clubId", async () => {
    mockReadOpponentPage.mockResolvedValue({
      _tag: "Found",
      data: { opponentName: "Test FC", sections: [] },
    });
    await expect(
      OpponentLayout({
        children: CHILDREN,
        params: Promise.resolve({ clubId: "1235" }),
      }),
    ).resolves.toBe(CHILDREN);
  });
});

describe("(main)/tegenstander/[clubId] reads only a strict PSD id (#3486)", () => {
  const params = (clubId: string) => Promise.resolve({ clubId });

  it.each(["123abc", "-1", "1234567890"])(
    "404s %j in the layout, the page and the metadata, with no read",
    async (clubId) => {
      mockReadOpponentPage.mockClear();
      await expect(
        OpponentLayout({ children: CHILDREN, params: params(clubId) }),
      ).rejects.toMatchObject({
        digest: expect.stringMatching(NOT_FOUND_DIGEST),
      });
      await expect(
        OpponentPage({ params: params(clubId) }),
      ).rejects.toMatchObject({
        digest: expect.stringMatching(NOT_FOUND_DIGEST),
      });
      const metadata = await generateOpponentMetadata({
        params: params(clubId),
      });
      expect(metadata.robots).toEqual({ index: false, follow: false });
      expect(metadata.openGraph).toBeUndefined();
      expect(mockReadOpponentPage).not.toHaveBeenCalled();
    },
  );

  it("still reads a strict id", async () => {
    mockReadOpponentPage.mockClear().mockResolvedValue({ _tag: "NotFound" });
    await expect(OpponentPage({ params: params("123") })).rejects.toMatchObject(
      {
        digest: expect.stringMatching(NOT_FOUND_DIGEST),
      },
    );
    expect(mockReadOpponentPage).toHaveBeenCalledWith(123);
  });

  it("rethrows a failed read from the page and the layout, and degrades the metadata", async () => {
    const failure = new Error("every squad failed");
    mockReadOpponentPage.mockResolvedValue({ _tag: "Failed", error: failure });
    await expect(OpponentPage({ params: params("123") })).rejects.toBe(failure);
    await expect(
      OpponentLayout({ children: CHILDREN, params: params("123") }),
    ).rejects.toBe(failure);
    const metadata = await generateOpponentMetadata({ params: params("123") });
    expect(metadata.title).toBe("Tegenstander niet gevonden");
  });
});

describe("(main)/wedstrijd/[matchId]/layout — #2968", () => {
  it("throws notFound()'s digest for a non-numeric matchId, without reading the match", async () => {
    await expect(
      MatchLayout({
        children: CHILDREN,
        params: Promise.resolve({ matchId: "not-a-number" }),
      }),
    ).rejects.toMatchObject({
      digest: expect.stringMatching(NOT_FOUND_DIGEST),
    });
    expect(mockReadMatch).not.toHaveBeenCalled();
  });

  it("throws notFound()'s digest when the match read answers NotFound", async () => {
    mockReadMatch.mockResolvedValue({ _tag: "NotFound" });
    await expect(
      MatchLayout({
        children: CHILDREN,
        params: Promise.resolve({ matchId: "99999999" }),
      }),
    ).rejects.toMatchObject({
      digest: expect.stringMatching(NOT_FOUND_DIGEST),
    });
  });

  it("rethrows a failed read, so ISR keeps the last good page", async () => {
    const failure = new Error("BFF down");
    mockReadMatch.mockResolvedValue({ _tag: "Failed", error: failure });
    await expect(
      MatchLayout({
        children: CHILDREN,
        params: Promise.resolve({ matchId: "3424" }),
      }),
    ).rejects.toBe(failure);
  });

  it("mounts the strip, then passes children through, for a known matchId", async () => {
    mockReadMatch.mockResolvedValue({ _tag: "Found", match: { id: 3424 } });
    await expect(
      MatchLayout({
        children: CHILDREN,
        params: Promise.resolve({ matchId: "3424" }),
      }),
    ).resolves.toEqual(STRIP_THEN_CHILDREN);
  });
});

describe("(main)/ploegen/[slug]/layout — #2968 (covers both (detail) and wedstrijden children)", () => {
  it("throws notFound()'s digest for an unknown team slug", async () => {
    mockFetchTeam.mockResolvedValue(null);
    await expect(
      TeamSegmentLayout({
        children: CHILDREN,
        params: Promise.resolve({ slug: "unknown" }),
      }),
    ).rejects.toMatchObject({
      digest: expect.stringMatching(NOT_FOUND_DIGEST),
    });
  });

  it("passes children through for a known team slug", async () => {
    mockFetchTeam.mockResolvedValue({ id: "team-1" });
    await expect(
      TeamSegmentLayout({
        children: CHILDREN,
        params: Promise.resolve({ slug: "eerste-ploeg" }),
      }),
    ).resolves.toBe(CHILDREN);
  });
});
