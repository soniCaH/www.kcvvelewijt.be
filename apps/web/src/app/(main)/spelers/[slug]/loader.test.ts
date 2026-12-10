/**
 * The player page loader over `SanityService.layerTest` (#3993, ADR 0003): the
 * related-article rows are typed by Sanity typegen, a failed section read is a
 * real `SanityReadError`, and the real mapping runs. The markup is
 * `view.test.tsx`'s job.
 */
import { describe, expect, it, vi } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { RELATED_ARTICLES_BY_PERSON_QUERY } from "@/lib/repositories/article.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type { RELATED_ARTICLES_BY_PERSON_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import {
  loadPlayerPage,
  playerMetadata,
  playerMetadataFromRead,
} from "./loader";
import { bioWithPullquotes, playerVM } from "./player.fixtures";

const article: RELATED_ARTICLES_BY_PERSON_QUERY_RESULT[number] = {
  id: "article-1",
  title: "Glenn scoort twee keer",
  slug: "glenn-scoort-twee-keer",
  publishedAt: "2026-09-01T10:00:00Z",
  featured: false,
  tags: [],
  coverImageUrl: null,
  linked: true,
  bodyText: null,
};

type Related =
  | RELATED_ARTICLES_BY_PERSON_QUERY_RESULT
  | (() => Effect.Effect<
      RELATED_ARTICLES_BY_PERSON_QUERY_RESULT,
      SanityReadError
    >);

const load = (player = playerVM(), related: Related = []) =>
  loadPlayerPage("778", player).pipe(
    Effect.provide(
      SanityService.layerTest({ [RELATED_ARTICLES_BY_PERSON_QUERY]: related }),
    ),
  );

const team = {
  teamId: "team-1",
  teamSlug: "eerste-elftallen-a",
  teamLabel: "A-ploeg",
  teamImageUrl: "https://cdn.sanity.io/team.webp",
};

describe("loadPlayerPage", () => {
  it.effect("names the page by the player's full name, the slug as given", () =>
    Effect.gen(function* () {
      const data = yield* load();

      expect(data.slug).toBe("778");
      expect(data.fullName).toBe("Glenn Breugelmans");
    }),
  );

  it.effect("falls back to 'Speler' for a player without a name", () =>
    Effect.gen(function* () {
      const data = yield* load(playerVM({ firstName: "", lastName: "" }));

      expect(data.fullName).toBe("Speler");
    }),
  );

  it.effect(
    "asks for the articles that mention the player by id and name",
    () =>
      Effect.gen(function* () {
        const asked = vi.fn();
        yield* loadPlayerPage("778", playerVM()).pipe(
          Effect.provide(
            SanityService.layerTest({
              [RELATED_ARTICLES_BY_PERSON_QUERY]: (params) => {
                asked(params);
                return Effect.succeed([]);
              },
            }),
          ),
        );

        expect(asked).toHaveBeenCalledWith({
          documentId: "player-778",
          phrase: "Glenn Breugelmans",
        });
      }),
  );

  describe("the related row", () => {
    it.effect("holds the player's own team first, then the articles", () =>
      Effect.gen(function* () {
        const data = yield* load(playerVM(team), [article]);

        expect(data.relatedRowItems.map((item) => item.title)).toEqual([
          "A-ploeg",
          "Glenn scoort twee keer",
        ]);
        expect(data.relatedRowItems[0]).toMatchObject({
          href: "/ploegen/eerste-elftallen-a",
          imageUrl: "https://cdn.sanity.io/team.webp",
          badge: "PLOEG",
          analyticsId: "team-1",
          analyticsTargetSlug: "eerste-elftallen-a",
        });
      }),
    );

    it.effect("draws the team's shirt when its photo is missing", () =>
      Effect.gen(function* () {
        const data = yield* load(
          playerVM({ ...team, teamImageUrl: undefined }),
        );

        expect(data.relatedRowItems[0]).toMatchObject({
          artefact: { kind: "team" },
        });
      }),
    );

    it.effect("links a board team to /club, as every team link does", () =>
      Effect.gen(function* () {
        const data = yield* load(playerVM({ ...team, teamSlug: "bestuur" }));

        expect(data.relatedRowItems[0]).toMatchObject({
          href: "/club/bestuur",
        });
      }),
    );

    it.effect("has no team card for a team that resolves to no label", () =>
      Effect.gen(function* () {
        const emptyLabel = yield* load(playerVM({ ...team, teamLabel: "" }));
        const noTeam = yield* load(playerVM());

        expect(emptyLabel.relatedRowItems).toEqual([]);
        expect(noTeam.relatedRowItems).toEqual([]);
      }),
    );

    it.effect(
      "degrades a failed articles read: the page keeps the team card",
      () =>
        Effect.gen(function* () {
          const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
          const data = yield* load(playerVM(team), () =>
            Effect.fail(new SanityReadError({ cause: new Error("down") })),
          );
          warn.mockRestore();

          expect(data.relatedRowItems.map((item) => item.title)).toEqual([
            "A-ploeg",
          ]);
        }),
    );
  });

  describe("the Person JSON-LD is for adults only", () => {
    const adultAt = (birthDate: string | undefined) =>
      Effect.gen(function* () {
        yield* TestClock.setTime(Date.parse("2026-09-01T12:00:00Z"));
        return (yield* load(playerVM({ birthDate }))).personJsonLdEnabled;
      });

    it.effect("an adult gets it", () =>
      Effect.gen(function* () {
        expect(yield* adultAt("1995-03-15")).toBe(true);
      }),
    );

    it.effect("a minor does not", () =>
      Effect.gen(function* () {
        expect(yield* adultAt("2012-03-15")).toBe(false);
      }),
    );

    it.effect("turns eighteen on the day, not the day before", () =>
      Effect.gen(function* () {
        expect(yield* adultAt("2008-09-02")).toBe(false);
        expect(yield* adultAt("2008-09-01")).toBe(true);
      }),
    );

    it.effect("a missing or unreadable birth date reads as a minor", () =>
      Effect.gen(function* () {
        expect(yield* adultAt(undefined)).toBe(false);
        expect(yield* adultAt("")).toBe(false);
        expect(yield* adultAt("not a date")).toBe(false);
      }),
    );
  });

  describe("the analytics wrappers follow the marked pull-quotes", () => {
    it.effect("no bio: neither", () =>
      Effect.gen(function* () {
        const data = yield* load();

        expect(data.bio).toBeUndefined();
        expect(data.hasBioPullquote).toBe(false);
        expect(data.hasQuotesBlock).toBe(false);
      }),
    );

    it.effect("one marked run: the bio's card only", () =>
      Effect.gen(function* () {
        const data = yield* load(
          playerVM({ bio: bioWithPullquotes("Een echte leider.") }),
        );

        expect(data.hasBioPullquote).toBe(true);
        expect(data.hasQuotesBlock).toBe(false);
      }),
    );

    it.effect("two marked runs: both", () =>
      Effect.gen(function* () {
        const data = yield* load(
          playerVM({
            bio: bioWithPullquotes("Een echte leider.", "Wint elk duel."),
          }),
        );

        expect(data.hasBioPullquote).toBe(true);
        expect(data.hasQuotesBlock).toBe(true);
      }),
    );
  });
});

describe("playerMetadata", () => {
  it("names the tab, the share and the canonical URL after the player", () => {
    expect(
      playerMetadata("778", playerVM({ metaLabel: "Middenvelder" })),
    ).toMatchObject({
      title: "Glenn Breugelmans",
      description: "Middenvelder bij KCVV Elewijt",
      alternates: { canonical: expect.stringMatching(/\/spelers\/778$/) },
      openGraph: {
        type: "profile",
        firstName: "Glenn",
        lastName: "Breugelmans",
      },
    });
  });

  it("shares the player's photo, with their name as its alt, when they have one", () => {
    expect(
      playerMetadata(
        "778",
        playerVM({ imageUrl: "https://cdn.sanity.io/glenn.webp" }),
      ).openGraph?.images,
    ).toEqual([
      { url: "https://cdn.sanity.io/glenn.webp", alt: "Glenn Breugelmans" },
    ]);
  });

  it("keeps an unknown player out of the index", () => {
    expect(playerMetadata("778", null)).toEqual({
      title: "Speler niet gevonden",
      robots: { index: false, follow: false },
    });
  });

  it("does not ask Google to drop a live page when the read fails", async () => {
    const metadata = await playerMetadataFromRead("778", () =>
      Promise.reject(new Error("Sanity is unreachable")),
    );

    expect(metadata).toEqual({ title: "Speler niet gevonden" });
    expect(metadata).not.toHaveProperty("robots");
  });

  it("keeps a real not-found out of the index and names the player otherwise", async () => {
    await expect(
      playerMetadataFromRead("778", () => Promise.resolve(null)),
    ).resolves.toMatchObject({ robots: { index: false, follow: false } });
    await expect(
      playerMetadataFromRead("778", () => Promise.resolve(playerVM())),
    ).resolves.not.toHaveProperty("robots");
  });

  it("leaves Next's own control-flow signals untouched", async () => {
    const signal = Object.assign(new Error("NEXT_HTTP_ERROR_FALLBACK;404"), {
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });

    await expect(
      playerMetadataFromRead("778", () => Promise.reject(signal)),
    ).rejects.toBe(signal);
  });
});
