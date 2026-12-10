/**
 * The staff page loader over `SanityService.layerTest` (#3993, ADR 0003): the
 * team and article rows are typed by Sanity typegen, a failed section read is
 * a real `SanityReadError`, and the real mapping runs. The markup is
 * `view.test.tsx`'s job.
 */
import { describe, expect, it, vi } from "@effect/vitest";
import { Effect } from "effect";
import { RELATED_ARTICLES_BY_PERSON_QUERY } from "@/lib/repositories/article.repository";
import { TEAMS_BY_MEMBER_QUERY } from "@/lib/repositories/team.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type {
  RELATED_ARTICLES_BY_PERSON_QUERY_RESULT,
  TEAMS_BY_MEMBER_QUERY_RESULT,
} from "@/lib/sanity/sanity.types";
import { loadStaffPage, staffMetadata, staffMetadataFromRead } from "./loader";
import { bioOf, staffVM } from "./staff.fixtures";

const team: TEAMS_BY_MEMBER_QUERY_RESULT[number] = {
  _id: "team-1",
  name: "KCVVE U15",
  displayName: null,
  slug: "kcvve-u15",
  tagline: null,
  teamImageUrl: "https://cdn.sanity.io/team.webp",
};

const article: RELATED_ARTICLES_BY_PERSON_QUERY_RESULT[number] = {
  id: "article-1",
  title: "Dennis nieuwe trainer",
  slug: "dennis-nieuwe-trainer",
  publishedAt: "2026-09-01T10:00:00Z",
  featured: false,
  tags: [],
  coverImageUrl: null,
  linked: true,
  bodyText: null,
};

type Answer<A> = A | (() => Effect.Effect<A, SanityReadError>);

const load = (
  member = staffVM(),
  teams: Answer<TEAMS_BY_MEMBER_QUERY_RESULT> = [],
  related: Answer<RELATED_ARTICLES_BY_PERSON_QUERY_RESULT> = [],
) =>
  loadStaffPage("10049", member).pipe(
    Effect.provide(
      SanityService.layerTest({
        [TEAMS_BY_MEMBER_QUERY]: teams,
        [RELATED_ARTICLES_BY_PERSON_QUERY]: related,
      }),
    ),
  );

const failed = () =>
  Effect.fail(new SanityReadError({ cause: new Error("down") }));

describe("loadStaffPage", () => {
  it.effect("names the page by the member's full name, the slug as given", () =>
    Effect.gen(function* () {
      const data = yield* load();

      expect(data.slug).toBe("10049");
      expect(data.fullName).toBe("Dennis Thyssens");
    }),
  );

  it.effect("falls back to 'Staf' for a member without a name", () =>
    Effect.gen(function* () {
      const data = yield* load(staffVM({ firstName: "", lastName: "" }));

      expect(data.fullName).toBe("Staf");
    }),
  );

  it.effect("asks for the teams and the articles of the member's id", () =>
    Effect.gen(function* () {
      const askedTeams = vi.fn();
      const askedArticles = vi.fn();
      yield* loadStaffPage("10049", staffVM()).pipe(
        Effect.provide(
          SanityService.layerTest({
            [TEAMS_BY_MEMBER_QUERY]: (params) => {
              askedTeams(params);
              return Effect.succeed([]);
            },
            [RELATED_ARTICLES_BY_PERSON_QUERY]: (params) => {
              askedArticles(params);
              return Effect.succeed([]);
            },
          }),
        ),
      );

      expect(askedTeams).toHaveBeenCalledWith({ memberId: "staff-10049" });
      expect(askedArticles).toHaveBeenCalledWith({
        documentId: "staff-10049",
        phrase: "Dennis Thyssens",
      });
    }),
  );

  describe("the related row", () => {
    it.effect("holds the member's teams first, then the articles", () =>
      Effect.gen(function* () {
        const data = yield* load(staffVM(), [team], [article]);

        expect(data.relatedRowItems.map((item) => item.title)).toEqual([
          "U15",
          "Dennis nieuwe trainer",
        ]);
        expect(data.relatedRowItems[0]).toMatchObject({
          href: "/ploegen/kcvve-u15",
          imageUrl: "https://cdn.sanity.io/team.webp",
          badge: "PLOEG",
          analyticsId: "team-1",
          analyticsTargetSlug: "kcvve-u15",
        });
      }),
    );

    it.effect("draws the team's shirt when its photo is missing", () =>
      Effect.gen(function* () {
        const data = yield* load(staffVM(), [{ ...team, teamImageUrl: null }]);

        expect(data.relatedRowItems[0]).toMatchObject({
          artefact: { kind: "team" },
        });
      }),
    );

    it.effect("leaves out a team that resolves to no name", () =>
      Effect.gen(function* () {
        const data = yield* load(staffVM(), [
          { ...team, name: null, displayName: null, slug: "reserven" },
        ]);

        expect(data.relatedRowItems).toEqual([]);
      }),
    );

    it.effect("degrades a failed teams read: the articles stay", () =>
      Effect.gen(function* () {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const data = yield* load(staffVM(), failed, [article]);
        warn.mockRestore();

        expect(data.relatedRowItems.map((item) => item.title)).toEqual([
          "Dennis nieuwe trainer",
        ]);
      }),
    );

    it.effect("degrades a failed articles read: the teams stay", () =>
      Effect.gen(function* () {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const data = yield* load(staffVM(), [team], failed);
        warn.mockRestore();

        expect(data.relatedRowItems.map((item) => item.title)).toEqual(["U15"]);
      }),
    );
  });

  describe("what renders below the hero", () => {
    it.effect("nothing: no seam", () =>
      Effect.gen(function* () {
        const data = yield* load();

        expect(data.hasRoles).toBe(false);
        expect(data.hasContentBelowHero).toBe(false);
      }),
    );

    it.effect("a whitespace-only bio is nothing", () =>
      Effect.gen(function* () {
        const data = yield* load(
          staffVM({
            bio: bioOf("  "),
          }),
        );

        expect(data.hasContentBelowHero).toBe(false);
      }),
    );

    it.effect("a bio gets the seam", () =>
      Effect.gen(function* () {
        const data = yield* load(staffVM({ bio: bioOf("Een echte trainer.") }));

        expect(data.hasContentBelowHero).toBe(true);
        expect(data.hasRoles).toBe(false);
      }),
    );

    it.effect("a position gets the roles section and the seam", () =>
      Effect.gen(function* () {
        const data = yield* load(
          staffVM({
            organigramPositions: [{ _id: "node-1", title: "Voorzitter" }],
          }),
        );

        expect(data.hasRoles).toBe(true);
        expect(data.hasContentBelowHero).toBe(true);
      }),
    );

    it.effect("a responsibility gets the roles section and the seam", () =>
      Effect.gen(function* () {
        const data = yield* load(
          staffVM({
            responsibilityPaths: [
              { title: "Ziekte melden", slug: "ziekte-melden" },
            ],
          }),
        );

        expect(data.hasRoles).toBe(true);
        expect(data.hasContentBelowHero).toBe(true);
      }),
    );

    it.effect("a related item alone gets the seam, not the roles", () =>
      Effect.gen(function* () {
        const data = yield* load(staffVM(), [team]);

        expect(data.hasRoles).toBe(false);
        expect(data.hasContentBelowHero).toBe(true);
      }),
    );
  });
});

describe("staffMetadata", () => {
  it("names the tab, the share and the canonical URL after the member", () => {
    expect(staffMetadata("10049", staffVM())).toMatchObject({
      title: "Dennis Thyssens",
      description: "KCVV Elewijt stafmedewerker",
      alternates: { canonical: expect.stringMatching(/\/staf\/10049$/) },
      openGraph: { type: "profile", firstName: "Dennis", lastName: "Thyssens" },
    });
  });

  it("shares the staff's photo, with their name as its alt, when they have one", () => {
    expect(
      staffMetadata(
        "778",
        staffVM({ imageUrl: "https://cdn.sanity.io/dennis.webp" }),
      ).openGraph?.images,
    ).toEqual([
      { url: "https://cdn.sanity.io/dennis.webp", alt: "Dennis Thyssens" },
    ]);
  });

  it("keeps an unknown member out of the index", () => {
    expect(staffMetadata("10049", null)).toEqual({
      title: "Stafmedewerker niet gevonden",
      robots: { index: false, follow: false },
    });
  });

  it("does not ask Google to drop a live page when the read fails", async () => {
    const metadata = await staffMetadataFromRead("778", () =>
      Promise.reject(new Error("Sanity is unreachable")),
    );

    expect(metadata).toEqual({ title: "Stafmedewerker niet gevonden" });
    expect(metadata).not.toHaveProperty("robots");
  });

  it("keeps a real not-found out of the index and names the staff otherwise", async () => {
    await expect(
      staffMetadataFromRead("778", () => Promise.resolve(null)),
    ).resolves.toMatchObject({ robots: { index: false, follow: false } });
    await expect(
      staffMetadataFromRead("778", () => Promise.resolve(staffVM())),
    ).resolves.not.toHaveProperty("robots");
  });

  it("leaves Next's own control-flow signals untouched", async () => {
    const signal = Object.assign(new Error("NEXT_HTTP_ERROR_FALLBACK;404"), {
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });

    await expect(
      staffMetadataFromRead("778", () => Promise.reject(signal)),
    ).rejects.toBe(signal);
  });
});
