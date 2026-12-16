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
 * Each layout is a one-line call of its route's 404 check on the result of
 * the `cache()`d read it shares with the page (`layoutOr404`, `matchOr404`,
 * `opponentOr404`). Each check is a pure function, tested on the values the
 * route's read answers: the un-run program its module exports
 * (`articleProgram`, `matchProgram`, …), which production hands to
 * `runPromise` and this test to `Effect.runPromise` over
 * `SanityService.layerTest` / `BffService.layerTest`. No test goes through the
 * `ManagedRuntime` (#4126). The match and the opponent reads add the module's
 * own `classify*Read` around that run, as production does. Their layouts and
 * pages hand `readMatchOr404` / `readOpponentOr404` the route id through
 * `parsePsdId`; an id that is not a strict PSD id 404s there before any read,
 * so those cases call them directly.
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
import { describe, it, expect } from "vitest";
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
import { ARTICLE_BY_SLUG_QUERY } from "@/lib/repositories/article.repository";
import {
  TEAM_BY_SLUG_QUERY,
  TEAMS_QUERY,
} from "@/lib/repositories/team.repository";
import {
  GALLERY_BY_SLUG_QUERY,
  type GalleryDetailVM,
} from "@/lib/repositories/photoGallery.repository";
import { PAGE_BY_SLUG_QUERY } from "@/lib/repositories/page.repository";
import type {
  PAGE_BY_SLUG_QUERY_RESULT,
  TEAMS_QUERY_RESULT,
} from "@/lib/sanity/sanity.types";
import { articleVM } from "@/app/(main)/nieuws/[slug]/article.fixtures";
import { articleProgram } from "@/app/(main)/nieuws/[slug]/article-data";
import { clubPageProgram } from "@/app/(main)/club/[slug]/read";
import { galleryProgram } from "@/app/(main)/galerij/[slug]/read";
import { teamProgram } from "@/app/(main)/ploegen/[slug]/team-data";
import { boardPageProgram } from "@/app/(main)/club/board-page/read";
import {
  classifyOpponentRead,
  opponentMetadata,
  opponentMetadataOf,
  opponentOr404,
  opponentPageProgram,
  readOpponentOr404,
} from "@/app/(main)/tegenstander/[clubId]/read";
import {
  classifyMatchRead,
  matchOr404,
  matchProgram,
  readMatchOr404,
} from "@/app/(main)/wedstrijd/[matchId]/read";
import { createMatchDetail } from "@/app/(main)/wedstrijd/[matchId]/match-detail.fixtures";
import { teamRow } from "@/app/(main)/ploegen/[slug]/team.fixtures";

/** A stable, identity-checkable stand-in for `children` — proves a resolving
 * layout passes it through untouched rather than swallowing or replacing it. */
const CHILDREN = createElement("div", { "data-testid": "children-sentinel" });

const NOT_FOUND = {
  digest: expect.stringMatching(/^NEXT_HTTP_ERROR_FALLBACK;404/),
};

describe("layoutOr404 — #2968, #3483", () => {
  it.each([null, undefined, false])(
    "throws notFound()'s digest when the read answered %j",
    async (answer) => {
      await expect(async () =>
        layoutOr404(answer, CHILDREN),
      ).rejects.toMatchObject(NOT_FOUND);
    },
  );

  it("passes children through when the read answered a value", () => {
    expect(layoutOr404({ id: "x" }, CHILDREN)).toBe(CHILDREN);
  });
});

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

const BOARDS = ["bestuur", "jeugdbestuur", "angels"] as const;

/** Each `layoutOr404` route's read program, run over a Sanity fake that holds
 *  the subject (`found`) or not. */
describe.each<{
  route: string;
  read: (found: boolean) => Promise<unknown>;
}>([
  {
    route: "nieuws/[slug]",
    read: (found) =>
      Effect.runPromise(
        Effect.provide(
          articleProgram("zege-tegen-perk"),
          SanityService.layerTest({
            [ARTICLE_BY_SLUG_QUERY]: found ? articleVM() : null,
          }),
        ),
      ),
  },
  {
    route: "club/[slug]",
    read: (found) =>
      Effect.runPromise(
        Effect.provide(
          clubPageProgram("praktische-informatie"),
          SanityService.layerTest({
            [PAGE_BY_SLUG_QUERY]: found ? pageRow : null,
          }),
        ),
      ),
  },
  ...BOARDS.map((slug) => ({
    route: `club/${slug}`,
    read: (found: boolean) =>
      Effect.runPromise(
        Effect.provide(
          boardPageProgram(slug),
          SanityService.layerTest({
            [TEAM_BY_SLUG_QUERY]: found ? teamRow({ slug }) : null,
          }),
        ),
      ),
  })),
  {
    route: "galerij/[slug]",
    read: (found) =>
      Effect.runPromise(
        Effect.provide(
          galleryProgram("kcvv-perk"),
          SanityService.layerTest({
            [GALLERY_BY_SLUG_QUERY]: found ? gallery : null,
          }),
        ),
      ),
  },
  {
    // covers both (detail) and wedstrijden children
    route: "ploegen/[slug]",
    read: (found) =>
      Effect.runPromise(
        Effect.provide(
          teamProgram("kcvv-elewijt-u13"),
          SanityService.layerTest({
            [TEAM_BY_SLUG_QUERY]: found ? teamRow() : null,
          }),
        ),
      ),
  },
])("(main)/$route/layout's read — #2968", ({ read }) => {
  it("answers null for an unknown param, so the layout 404s", async () => {
    await expect(read(false)).resolves.toBeNull();
  });

  it("answers a value for a known param, so the layout passes children", async () => {
    await expect(read(true)).resolves.toBeTruthy();
  });
});

// The slug is written by hand in each layout: a copied layout that kept
// another board's slug would check the wrong team (#4116). Read off the
// source, because the layout's own read goes through the `ManagedRuntime`.
it.each(BOARDS)("(main)/club/%s/layout checks its own board's slug", (slug) => {
  const source = readFileSync(
    resolve(__dirname, `../(main)/club/${slug}/layout.tsx`),
    "utf8",
  );
  expect(source.match(/readBoardPage\("[^"]*"/g)).toEqual([
    `readBoardPage("${slug}"`,
  ]);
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
    clubId = CLUB_ID,
  ) =>
    classifyOpponentRead(
      Effect.runPromise(
        Effect.provide(
          opponentPageProgram(clubId),
          Layer.mergeAll(
            SanityService.layerTest({ [TEAMS_QUERY]: teams }),
            BffService.layerTest({ getOpponentHistory }),
          ),
        ),
      ),
    );
  const found = () => read([seniorTeam], () => Effect.succeed(history));
  const noSquad = () => read([], () => Effect.succeed(history));

  it("throws notFound()'s digest when the read resolves no data", async () => {
    const answer = await noSquad();
    await expect(async () => opponentOr404(answer)).rejects.toMatchObject(
      NOT_FOUND,
    );
  });

  it("answers the data for a known clubId", async () => {
    expect(opponentOr404(await found())).toMatchObject({
      opponentName: "Test FC",
    });
  });

  it.each(["not-a-number", "123abc", "-1", "1234567890"])(
    "404s %j in the layout, the page and the metadata, with no read",
    async (clubId) => {
      // `null` returns before `readOpponentPage`: these never reach the runtime.
      await expect(readOpponentOr404(parsePsdId(clubId))).rejects.toMatchObject(
        NOT_FOUND,
      );
      const metadata = await opponentMetadata(parsePsdId(clubId));
      expect(metadata.robots).toEqual({ index: false, follow: false });
      expect(metadata.openGraph).toBeUndefined();
    },
  );

  it("still reads a strict id", async () => {
    const asked: number[] = [];
    expect(parsePsdId("123")).toBe(123);
    await read(
      [seniorTeam],
      (_teamId, id) => {
        asked.push(id);
        return Effect.succeed(history);
      },
      123,
    );
    expect(asked).toEqual([123]);
  });

  it("rethrows a failed read from the page and the layout, and degrades the metadata", async () => {
    const failure = new BffError({ reason: "transient" });
    const failed = await read([seniorTeam], () => Effect.fail(failure));
    await expect(async () => opponentOr404(failed)).rejects.toBe(failure);
    expect(opponentMetadataOf(failed).title).toBe("Tegenstander niet gevonden");
  });
});

describe("(main)/wedstrijd/[matchId] — the layout's and the page's check (#2968)", () => {
  /** `readMatch`, over the BFF answer it is given. */
  const read = (
    matchId: number,
    getMatchDetail: BffServiceInterface["getMatchDetail"],
  ) =>
    classifyMatchRead(
      Effect.runPromise(
        Effect.provide(
          matchProgram(matchId),
          BffService.layerTest({ getMatchDetail }),
        ),
      ),
    );

  it("throws notFound()'s digest for a non-numeric matchId, without reading the match", async () => {
    // `null` returns before `readMatch`: this never reaches the runtime.
    await expect(
      readMatchOr404(parsePsdId("not-a-number")),
    ).rejects.toMatchObject(NOT_FOUND);
  });

  it("throws notFound()'s digest when the match read answers NotFound", async () => {
    const unknown = await read(99999999, () =>
      Effect.fail(new HttpNotFound({ error: "unknown match id" })),
    );
    await expect(async () => matchOr404(unknown)).rejects.toMatchObject(
      NOT_FOUND,
    );
  });

  it("rethrows a failed read, so ISR keeps the last good page", async () => {
    const failure = new BffError({ reason: "transient" });
    const failed = await read(3424, () => Effect.fail(failure));
    await expect(async () => matchOr404(failed)).rejects.toBe(failure);
  });

  it("answers the match for a known matchId", async () => {
    const match = createMatchDetail({ id: 3424 });
    expect(matchOr404(await read(3424, () => Effect.succeed(match)))).toEqual(
      match,
    );
  });
});
