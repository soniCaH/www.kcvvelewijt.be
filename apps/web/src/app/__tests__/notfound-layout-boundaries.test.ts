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
 * Each layout is a one-line call of its route's layout function over the
 * `cache()`d read it shares with the page (`articleLayout`, `readMatchOr404`,
 * …). No test goes through the `ManagedRuntime` behind that read (#4126): the
 * test gives the layout function the same loader Effect the read runs, over
 * `SanityService.layerTest` / `BffService.layerTest`, with `Effect.runPromise`
 * and the same `Effect.orDie` (and, for the match and the opponent, the same
 * `classify*Read`) the production read applies. The match and opponent
 * layouts and pages hand `readMatchOr404` / `readOpponentOr404` the route id
 * through `parsePsdId`, as the cases below do.
 *
 * The event route (#3992) and the two person routes (`/spelers`, `/staf`,
 * #3993) are not here (#3996): what their layouts decide is read off the
 * loaders' own tests (`isEventNotFound`, the repositories' `null` for an
 * unknown id), and the status a visitor gets is `test/e2e/routes.spec.ts`. The
 * strip the player and match layouts mount above their children is pinned by
 * rule 14 of `cross-page-consistency.test.ts`.
 *
 * @see https://github.com/soniCaH/www.kcvvelewijt.be/issues/2968
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { Effect, Layer } from "effect";
import { HttpNotFound } from "@kcvv/api-contract";
import type { Match, OpponentHistory } from "@kcvv/api-contract";
import {
  BffError,
  BffService,
  type BffServiceInterface,
} from "@/lib/effect/bff-service";
import { SanityService } from "@/lib/sanity/sanity-service";
import { layoutOr404 } from "@/lib/server/layout-or-404";
import { parsePsdId } from "@/lib/utils/psd-id";
import {
  ARTICLE_BY_SLUG_QUERY,
  findArticleBySlug,
} from "@/lib/repositories/article.repository";
import {
  TEAM_BY_SLUG_QUERY,
  TEAMS_QUERY,
  findTeamBySlug,
} from "@/lib/repositories/team.repository";
import {
  GALLERY_BY_SLUG_QUERY,
  findGalleryBySlug,
  type GalleryDetailVM,
} from "@/lib/repositories/photoGallery.repository";
import { PAGE_BY_SLUG_QUERY } from "@/lib/repositories/page.repository";
import type {
  PAGE_BY_SLUG_QUERY_RESULT,
  TEAMS_QUERY_RESULT,
} from "@/lib/sanity/sanity.types";
import { articleVM } from "@/app/(main)/nieuws/[slug]/article.fixtures";
import { loadClubPage } from "@/app/(main)/club/[slug]/loader";
import {
  classifyOpponentRead,
  opponentMetadata,
  readOpponentOr404,
} from "@/app/(main)/tegenstander/[clubId]/read";
import { loadOpponentPage } from "@/app/(main)/tegenstander/[clubId]/loader";
import {
  classifyMatchRead,
  readMatchEffect,
  readMatchOr404,
} from "@/app/(main)/wedstrijd/[matchId]/read";
import { createMatchDetail } from "@/app/(main)/wedstrijd/[matchId]/match-detail.fixtures";
import {
  teamRow,
  type TeamRow,
} from "@/app/(main)/ploegen/[slug]/team.fixtures";
import { loadBoardPage } from "@/app/(main)/club/board-page/loader";

/** A stable, identity-checkable stand-in for `children` — proves a resolving
 * layout passes it through untouched rather than swallowing or replacing it. */
const CHILDREN = createElement("div", { "data-testid": "children-sentinel" });

const NOT_FOUND = {
  digest: expect.stringMatching(/^NEXT_HTTP_ERROR_FALLBACK;404/),
};

/** A production read (`runPromise(effect.pipe(Effect.orDie))`) with the
 * `ManagedRuntime` swapped for `Effect.runPromise` over fake layers. */
const runOver =
  <R>(layer: Layer.Layer<R>) =>
  <A, E>(effect: Effect.Effect<A, E, R>) =>
    Effect.runPromise(effect.pipe(Effect.orDie, Effect.provide(layer)));

describe("(main)/nieuws/[slug]/layout — #2968", () => {
  const read = (row: ReturnType<typeof articleVM> | null) => (slug: string) =>
    runOver(SanityService.layerTest({ [ARTICLE_BY_SLUG_QUERY]: row }))(
      findArticleBySlug(slug),
    );

  it("throws notFound()'s digest for an unknown slug", async () => {
    await expect(
      layoutOr404("unknown", CHILDREN, read(null)),
    ).rejects.toMatchObject(NOT_FOUND);
  });

  it("passes children through for a known slug", async () => {
    await expect(
      layoutOr404("zege-tegen-perk", CHILDREN, read(articleVM())),
    ).resolves.toBe(CHILDREN);
  });
});

describe("(main)/club/[slug]/layout — #2968", () => {
  const pageRow: NonNullable<PAGE_BY_SLUG_QUERY_RESULT> = {
    id: "page-1",
    title: "Praktische informatie",
    slug: "praktische-informatie",
    heroImageUrl: null,
    metaDescription: null,
    ogImageUrl: null,
    closingCta: null,
    body: null,
  };
  const read = (row: PAGE_BY_SLUG_QUERY_RESULT) => (slug: string) =>
    runOver(SanityService.layerTest({ [PAGE_BY_SLUG_QUERY]: row }))(
      loadClubPage(slug),
    );

  it("throws notFound()'s digest for an unknown slug", async () => {
    await expect(
      layoutOr404("unknown", CHILDREN, read(null)),
    ).rejects.toMatchObject(NOT_FOUND);
  });

  it("passes children through for a known slug", async () => {
    await expect(
      layoutOr404("praktische-informatie", CHILDREN, read(pageRow)),
    ).resolves.toBe(CHILDREN);
  });
});

describe.each(["bestuur", "jeugdbestuur", "angels"])(
  "(main)/club/%s/layout — #3483",
  (slug) => {
    const read = (row: TeamRow | null) => (asked: string) =>
      runOver(SanityService.layerTest({ [TEAM_BY_SLUG_QUERY]: row }))(
        loadBoardPage(asked),
      );

    it("throws notFound()'s digest when the board team does not exist", async () => {
      await expect(
        layoutOr404(slug, CHILDREN, read(null)),
      ).rejects.toMatchObject(NOT_FOUND);
    });

    it("passes children through when the board team exists", async () => {
      await expect(
        layoutOr404(slug, CHILDREN, read(teamRow({ slug }))),
      ).resolves.toBe(CHILDREN);
    });

    it("reads the slug it is given", async () => {
      const asked: unknown[] = [];
      await layoutOr404(slug, CHILDREN, (s) =>
        runOver(
          SanityService.layerTest({
            [TEAM_BY_SLUG_QUERY]: (queryParams) => {
              asked.push(queryParams.slug);
              return Effect.succeed(teamRow({ slug }));
            },
          }),
        )(loadBoardPage(s)),
      );
      expect(asked).toEqual([slug]);
    });

    // The slug is written by hand in each layout: a copied layout that kept
    // another board's slug would check the wrong team (#4116). Read off the
    // source, because the layout's own read goes through the `ManagedRuntime`.
    it("its layout checks its own board's slug", () => {
      const source = readFileSync(
        resolve(__dirname, `../(main)/club/${slug}/layout.tsx`),
        "utf8",
      );
      expect(source.match(/layoutOr404\("[^"]*"/g)).toEqual([
        `layoutOr404("${slug}"`,
      ]);
    });
  },
);

describe("(main)/galerij/[slug]/layout — #2968", () => {
  const gallery: GalleryDetailVM = {
    id: "gallery-1",
    updatedAt: "2026-09-02T10:00:00Z",
    title: "KCVV - Perk",
    slug: "kcvv-perk",
    publishedAt: "2026-09-01",
    descriptionText: "",
    descriptionRich: null,
    images: [],
    linkedEvent: null,
  };
  const read = (row: GalleryDetailVM | null) => (slug: string) =>
    runOver(SanityService.layerTest({ [GALLERY_BY_SLUG_QUERY]: row }))(
      findGalleryBySlug(slug),
    );

  it("throws notFound()'s digest for an unknown slug", async () => {
    await expect(
      layoutOr404("unknown", CHILDREN, read(null)),
    ).rejects.toMatchObject(NOT_FOUND);
  });

  it("passes children through for a known slug", async () => {
    await expect(
      layoutOr404("kcvv-perk", CHILDREN, read(gallery)),
    ).resolves.toBe(CHILDREN);
  });
});

describe("(main)/tegenstander/[clubId] — the layout's and the page's check (#2968, #3486)", () => {
  const CLUB_ID = 1235;
  const seniorTeam: TEAMS_QUERY_RESULT[number] = {
    _id: "team-a",
    psdId: "1",
    name: "KCVV Elewijt",
    displayName: "A-ploeg",
    slug: "eerste-elftallen-a",
    age: "A",
    division: null,
    divisionFull: null,
    teamImageUrl: null,
  };
  const match: Match = {
    id: 1,
    date: new Date("2026-03-15"),
    home_team: { id: 1, name: "KCVV Elewijt" },
    away_team: { id: CLUB_ID, name: "Test FC" },
    status: "finished",
    competition: "3e Provinciale A",
    competitionType: "league",
    is_home: true,
  };
  const history: OpponentHistory = {
    opponent: { id: CLUB_ID, name: "Test FC" },
    summary: { wins: 1, draws: 0, losses: 0, goalsFor: 2, goalsAgainst: 0 },
    matches: [match],
  };

  /** `readOpponentPage`, over the senior teams and history it is given. */
  const read = (
    teams: TEAMS_QUERY_RESULT,
    getOpponentHistory: BffServiceInterface["getOpponentHistory"],
  ) =>
    vi.fn((clubId: number) =>
      classifyOpponentRead(
        runOver(
          Layer.mergeAll(
            SanityService.layerTest({ [TEAMS_QUERY]: teams }),
            BffService.layerTest({ getOpponentHistory }),
          ),
        )(loadOpponentPage(clubId)),
      ),
    );
  const found = () => read([seniorTeam], () => Effect.succeed(history));
  const noSquad = () => read([], () => Effect.succeed(history));

  it("throws notFound()'s digest when the read resolves no data", async () => {
    await expect(readOpponentOr404(CLUB_ID, noSquad())).rejects.toMatchObject(
      NOT_FOUND,
    );
  });

  it("resolves the club and its data for a known clubId", async () => {
    await expect(readOpponentOr404(CLUB_ID, found())).resolves.toMatchObject({
      clubId: CLUB_ID,
      data: { opponentName: "Test FC" },
    });
  });

  it.each(["not-a-number", "123abc", "-1", "1234567890"])(
    "404s %j in the layout, the page and the metadata, with no read",
    async (clubId) => {
      const spy = found();
      await expect(
        readOpponentOr404(parsePsdId(clubId), spy),
      ).rejects.toMatchObject(NOT_FOUND);
      const metadata = await opponentMetadata(parsePsdId(clubId), spy);
      expect(metadata.robots).toEqual({ index: false, follow: false });
      expect(metadata.openGraph).toBeUndefined();
      expect(spy).not.toHaveBeenCalled();
    },
  );

  it("still reads a strict id", async () => {
    const spy = noSquad();
    await expect(
      readOpponentOr404(parsePsdId("123"), spy),
    ).rejects.toMatchObject(NOT_FOUND);
    expect(spy).toHaveBeenCalledWith(123);
  });

  it("rethrows a failed read from the page and the layout, and degrades the metadata", async () => {
    const failure = new BffError({ reason: "transient" });
    const failing = read([seniorTeam], () => Effect.fail(failure));
    await expect(readOpponentOr404(parsePsdId("123"), failing)).rejects.toBe(
      failure,
    );
    const metadata = await opponentMetadata(parsePsdId("123"), failing);
    expect(metadata.title).toBe("Tegenstander niet gevonden");
  });
});

describe("(main)/wedstrijd/[matchId] — the layout's and the page's check (#2968)", () => {
  /** `readMatch`, over the BFF answer it is given. */
  const read = (getMatchDetail: BffServiceInterface["getMatchDetail"]) =>
    vi.fn((matchId: number) =>
      classifyMatchRead(
        runOver(BffService.layerTest({ getMatchDetail }))(
          readMatchEffect(matchId),
        ),
      ),
    );

  it("throws notFound()'s digest for a non-numeric matchId, without reading the match", async () => {
    const spy = read(() => Effect.succeed(createMatchDetail()));
    await expect(
      readMatchOr404(parsePsdId("not-a-number"), spy),
    ).rejects.toMatchObject(NOT_FOUND);
    expect(spy).not.toHaveBeenCalled();
  });

  it("throws notFound()'s digest when the match read answers NotFound", async () => {
    const unknown = read(() =>
      Effect.fail(new HttpNotFound({ error: "unknown match id" })),
    );
    await expect(
      readMatchOr404(parsePsdId("99999999"), unknown),
    ).rejects.toMatchObject(NOT_FOUND);
  });

  it("rethrows a failed read, so ISR keeps the last good page", async () => {
    const failure = new BffError({ reason: "transient" });
    await expect(
      readMatchOr404(
        parsePsdId("3424"),
        read(() => Effect.fail(failure)),
      ),
    ).rejects.toBe(failure);
  });

  it("resolves the match for a known matchId", async () => {
    const match = createMatchDetail({ id: 3424 });
    await expect(
      readMatchOr404(
        parsePsdId("3424"),
        read(() => Effect.succeed(match)),
      ),
    ).resolves.toEqual({ matchId: 3424, match });
  });
});

describe("(main)/ploegen/[slug]/layout — #2968 (covers both (detail) and wedstrijden children)", () => {
  const read = (row: TeamRow | null) => (slug: string) =>
    runOver(SanityService.layerTest({ [TEAM_BY_SLUG_QUERY]: row }))(
      findTeamBySlug(slug),
    );

  it("throws notFound()'s digest for an unknown team slug", async () => {
    await expect(
      layoutOr404("unknown", CHILDREN, read(null)),
    ).rejects.toMatchObject(NOT_FOUND);
  });

  it("passes children through for a known team slug", async () => {
    await expect(
      layoutOr404("kcvv-elewijt-u13", CHILDREN, read(teamRow())),
    ).resolves.toBe(CHILDREN);
  });
});
