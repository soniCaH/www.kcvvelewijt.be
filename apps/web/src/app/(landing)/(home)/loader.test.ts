/**
 * The homepage loader over `SanityService.layerTest` and `BffService.layerTest`
 * (#3994, ADR 0003): the rows are typed by Sanity typegen, the BFF is the
 * edge, and the real mappers run. Each read is a section that degrades on its
 * own, so the first thing every case pins is that the loader never fails.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { HttpNotFound, type Match } from "@kcvv/api-contract";
import {
  BffError,
  BffService,
  type BffServiceInterface,
} from "@/lib/effect/bff-service";
import { ARTICLES_QUERY } from "@/lib/repositories/article.repository";
import { NEXT_FEATURED_EVENT_QUERY } from "@/lib/repositories/event.repository";
import { HOMEPAGE_QUERY } from "@/lib/repositories/homepage.repository";
import {
  MATCHBALS_QUERY,
  SPONSORS_QUERY,
} from "@/lib/repositories/sponsor.repository";
import { TEAMS_QUERY } from "@/lib/repositories/team.repository";
import { SanityReadError, SanityService } from "@/lib/sanity/sanity-service";
import type {
  ARTICLES_QUERY_RESULT,
  HOMEPAGE_QUERY_RESULT,
  MATCHBALS_QUERY_RESULT,
  NEXT_FEATURED_EVENT_QUERY_RESULT,
  SPONSORS_QUERY_RESULT,
  TEAMS_QUERY_RESULT,
} from "@/lib/sanity/sanity.types";
import { loadHomePage } from "./loader";

const NOW = Date.parse("2026-09-15T12:00:00Z");

const article = (
  slug: string,
  publishedAt: string,
  featured = false,
): ARTICLES_QUERY_RESULT[number] => ({
  id: slug,
  title: slug,
  lead: "",
  slug,
  publishedAt,
  featured,
  tags: [],
  coverImageUrl: "https://cdn.example.com/cover.jpg",
  coverImageLqip: null,
  articleType: null,
  subjects: null,
  firstTransferFact: null,
  firstEventFact: null,
});

const seniorTeam: TEAMS_QUERY_RESULT[number] = {
  _id: "team-a",
  psdId: "101",
  name: "KCVV Elewijt",
  displayName: "A-ploeg",
  slug: "a-ploeg",
  age: "A",
  division: "3e Nationale",
  divisionFull: "3e Nationale",
  teamImageUrl: null,
};

// One upcoming match per team (A-ploeg's `kcvv_team_id` matches
// `seniorTeam.psdId`, B-ploeg and a youth side follow): enough fields for
// `matchRowKind` + `mapMatchToUpcomingMatch`, a distinct opponent per row.
const match = (
  id: number,
  kcvvTeamId: number,
  opponent: string,
  over: Partial<Match> = {},
) =>
  ({
    id,
    date: new Date("2026-09-20T20:00:00Z"),
    time: "20:00",
    venue: null,
    home_team: { id: 1235, name: "KCVV Elewijt", logo: null, score: null },
    away_team: { id: id + 1000, name: opponent, logo: null, score: null },
    status: "scheduled",
    competition: "3e Nationale",
    competitionType: "league",
    kcvv_team_id: kcvvTeamId,
    kcvv_team_label: null,
    is_placeholder: false,
    ...over,
  }) as unknown as Match;

const homepageRow = (
  over: Partial<NonNullable<HOMEPAGE_QUERY_RESULT>> = {},
): NonNullable<HOMEPAGE_QUERY_RESULT> => ({
  bannerSlotA: null,
  bannerSlotB: null,
  bannerSlotC: null,
  matchesSliderPlaceholder: null,
  youthPlayerCount: null,
  youthTeamCount: null,
  ...over,
});

const eventRow: Extract<
  NEXT_FEATURED_EVENT_QUERY_RESULT,
  { dateStart: string }
> = {
  id: "event-1",
  title: "Mosselfestijn",
  slug: "mosselfestijn",
  eventType: null,
  dateStart: "2026-09-20T18:00:00.000Z",
  dateEnd: null,
  location: null,
  featuredOnHome: true,
  href: "#",
  coverImageUrl: "https://cdn.example/cover.jpg",
};

const matchbalSponsor = {
  id: "sponsor-1",
  name: "Alupoort",
  url: "https://www.alupoort.be",
  logoUrl: "https://cdn.sanity.io/images/p/d/logo.png",
};

const down = () => Effect.fail(new SanityReadError({ cause: "down" }));
const bffDown = () => Effect.fail(new BffError({ reason: "transient" }));

/** What each read answers; anything unset is an honest, empty answer. */
interface Answers {
  readonly articles?: ARTICLES_QUERY_RESULT | typeof down;
  readonly homepage?: HOMEPAGE_QUERY_RESULT | typeof down;
  readonly event?: NEXT_FEATURED_EVENT_QUERY_RESULT | typeof down;
  readonly teams?: TEAMS_QUERY_RESULT | typeof down;
  readonly sponsors?: SPONSORS_QUERY_RESULT | typeof down;
  readonly matchbals?: MATCHBALS_QUERY_RESULT;
  readonly nextMatches?: BffServiceInterface["getNextMatches"];
  readonly upcoming?: BffServiceInterface["getUpcomingMatches"];
  readonly teamMatches?: BffServiceInterface["getMatches"];
}

const load = (answers: Answers = {}) =>
  loadHomePage().pipe(
    Effect.provide(
      SanityService.layerTest({
        [ARTICLES_QUERY]: answers.articles ?? [article("hero", "2026-09-01")],
        [HOMEPAGE_QUERY]: answers.homepage ?? homepageRow(),
        [NEXT_FEATURED_EVENT_QUERY]: answers.event ?? null,
        [TEAMS_QUERY]: answers.teams ?? [],
        [SPONSORS_QUERY]: answers.sponsors ?? [],
        [MATCHBALS_QUERY]: answers.matchbals ?? [],
      }),
    ),
    Effect.provide(
      BffService.layerTest({
        getNextMatches: answers.nextMatches ?? (() => Effect.succeed([])),
        getUpcomingMatches: answers.upcoming ?? (() => Effect.succeed([])),
        getMatches: answers.teamMatches ?? (() => Effect.succeed([])),
      }),
    ),
  );

/** The loader at a fixed time, so the Matchbal band's "has it started" is a fact. */
const loadAt = (now: number, answers: Answers = {}) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(now);
    return yield* load(answers);
  });

describe("loadHomePage", () => {
  describe("the news", () => {
    it.effect(
      "fills the hero, the Uitgelicht row and Laatste nieuws, sorted by date regardless of featured (#3696)",
      () =>
        Effect.gen(function* () {
          const data = yield* load({
            articles: [
              article("hero", "2026-10-18T10:00:00Z", true),
              article("row-1", "2026-10-01T10:00:00Z", true),
              article("row-2", "2026-07-08T10:00:00Z", true),
              article("row-3", "2026-04-27T10:00:00Z", true),
              article("old-featured", "2026-04-17T10:00:00Z", true),
              article("new-regular", "2026-10-30T10:00:00Z", false),
              article("old-regular", "2026-04-25T10:00:00Z", false),
            ],
          });

          expect(data.heroProps?.slug).toBe("hero");
          expect(data.uitgelichtArticles.map((a) => a.href)).toEqual([
            "/nieuws/row-1",
            "/nieuws/row-2",
            "/nieuws/row-3",
          ]);
          expect(data.newsGridArticles.map((a) => a.href)).toEqual([
            "/nieuws/new-regular",
            "/nieuws/old-regular",
            "/nieuws/old-featured",
          ]);
        }),
    );

    it.effect(
      "hands each article's type to the Uitgelicht row, null when untyped",
      () =>
        Effect.gen(function* () {
          const data = yield* load({
            articles: [
              article("hero", "2026-10-18T10:00:00Z", true),
              {
                ...article("typed", "2026-10-01T10:00:00Z"),
                articleType: "interview",
              },
              article("untyped", "2026-09-01T10:00:00Z"),
            ],
          });

          expect(data.uitgelichtArticles.map((a) => a.articleType)).toEqual([
            "interview",
            null,
          ]);
        }),
    );

    it.effect("has no hero when there is no article", () =>
      Effect.gen(function* () {
        const data = yield* load({ articles: [] });

        expect(data.heroProps).toBeNull();
        expect(data.uitgelichtArticles).toEqual([]);
        expect(data.newsGridArticles).toEqual([]);
      }),
    );

    it.effect("keeps the page when the articles read fails", () =>
      Effect.gen(function* () {
        const data = yield* load({ articles: down });

        expect(data.heroProps).toBeNull();
      }),
    );
  });

  describe("an empty page", () => {
    it.effect("is empty when there is no article and no match", () =>
      Effect.gen(function* () {
        expect((yield* load({ articles: [] })).isEmpty).toBe(true);
      }),
    );

    it.effect("is not empty with an article", () =>
      Effect.gen(function* () {
        expect((yield* load()).isEmpty).toBe(false);
      }),
    );

    it.effect("is not empty with only a match", () =>
      Effect.gen(function* () {
        const data = yield* load({
          articles: [],
          nextMatches: () => Effect.succeed([match(502, 102, "Racing")]),
        });

        expect(data.isEmpty).toBe(false);
      }),
    );
  });

  describe("the placeholder and the banners share one read (#2505 finding 1)", () => {
    it.effect(
      "fall back to the nothing-authored state when that read dies",
      () =>
        Effect.gen(function* () {
          const data = yield* load({
            homepage: () => Effect.die(new Error("Sanity is unreachable")),
          });

          expect(data.placeholder).toBeNull();
          expect(data.banners).toEqual({
            bannerSlotA: null,
            bannerSlotB: null,
            bannerSlotC: null,
          });
          expect(data.youthStats).toBeNull();
          // The band says "nothing authored", not "outage": the match reads
          // themselves succeeded.
          expect(data.firstTeamsReadFailed).toBe(false);
        }),
    );

    it.effect("carry the authored notice when the read succeeds", () =>
      Effect.gen(function* () {
        const data = yield* load({
          homepage: homepageRow({
            matchesSliderPlaceholder: {
              nextSeasonKickoff: null,
              announcementText:
                "Groenwit maakt zich klaar voor het nieuwe seizoen.",
              announcementHref: null,
              highlightImage: null,
            },
            youthPlayerCount: "220+",
            youthTeamCount: "16",
          }),
        });

        expect(data.placeholder?.announcementText).toBe(
          "Groenwit maakt zich klaar voor het nieuwe seizoen.",
        );
        expect(data.youthStats).toEqual({
          playerCount: "220+",
          teamCount: "16",
        });
      }),
    );
  });

  describe("the agenda's outage signal is its own read (#2505 finding 3)", () => {
    it.effect("is not unavailable when getNextMatches succeeds empty", () =>
      Effect.gen(function* () {
        const data = yield* load();

        expect(data.upcomingMatchesReadFailed).toBe(false);
        expect(data.upcomingMatches).toEqual([]);
      }),
    );

    it.effect("is unavailable when its own getNextMatches read fails", () =>
      Effect.gen(function* () {
        const data = yield* load({ nextMatches: bffDown });

        expect(data.upcomingMatchesReadFailed).toBe(true);
        expect(data.firstTeamsReadFailed).toBe(true);
      }),
    );

    it.effect(
      "is not unavailable when only a senior team's own read fails: the discriminating case",
      () =>
        Effect.gen(function* () {
          // The agenda's own read succeeds empty, while a senior team's
          // per-team fetch fails: only the first-teams signal flips.
          const data = yield* load({
            teams: [seniorTeam],
            teamMatches: bffDown,
          });

          expect(data.firstTeamsReadFailed).toBe(true);
          expect(data.upcomingMatchesReadFailed).toBe(false);
        }),
    );
  });

  describe("the first teams", () => {
    it.effect("read the feed of each senior team, named by display name", () =>
      Effect.gen(function* () {
        const asked: number[] = [];
        const data = yield* load({
          teams: [seniorTeam],
          teamMatches: (psdId) => {
            asked.push(psdId);
            return Effect.succeed([]);
          },
        });

        expect(asked).toEqual([101]);
        expect(data.firstTeams.map((t) => [t.label, t.slug])).toEqual([
          ["A-ploeg", "a-ploeg"],
        ]);
        expect(data.firstTeamsReadFailed).toBe(false);
      }),
    );

    it.effect("leave out a youth team", () =>
      Effect.gen(function* () {
        const data = yield* load({
          teams: [{ ...seniorTeam, _id: "u13", slug: "u13", age: "U13" }],
        });

        expect(data.firstTeams).toEqual([]);
      }),
    );

    it.effect("fall back to an empty list when the teams read fails", () =>
      Effect.gen(function* () {
        const data = yield* load({ teams: down });

        expect(data.firstTeams).toEqual([]);
        // No team means no feed to fail: the flag reads the feeds, not the teams.
        expect(data.firstTeamsReadFailed).toBe(false);
      }),
    );
  });

  describe("the first teams are judged at the time their feeds finished", () => {
    // 10:00 Brussels is 09:00Z. The loader starts at 08:30Z, before it.
    const fixture = match(901, 101, "City Pirates", {
      date: new Date("2026-12-04T10:00:00Z"),
      time: "10:00",
    });

    it.effect(
      "so a fixture that kicks off while the feed loads is no longer next",
      () =>
        Effect.gen(function* () {
          const data = yield* loadAt(Date.parse("2026-12-04T08:30:00Z"), {
            teams: [seniorTeam],
            teamMatches: () =>
              TestClock.adjust("1 hour").pipe(Effect.as([fixture])),
          });

          expect(data.now.toISOString()).toBe("2026-12-04T09:30:00.000Z");
          expect(data.firstTeams[0]?.fixture).toBeUndefined();
        }),
    );

    it.effect("and is still next when nothing moves the clock", () =>
      Effect.gen(function* () {
        const data = yield* loadAt(Date.parse("2026-12-04T08:30:00Z"), {
          teams: [seniorTeam],
          teamMatches: () => Effect.succeed([fixture]),
        });

        expect(data.firstTeams[0]?.fixture).toBeDefined();
      }),
    );
  });

  describe("the agenda lists every team, A and B included (#3429)", () => {
    it.effect("keeps senior and youth matches", () =>
      Effect.gen(function* () {
        const data = yield* load({
          teams: [seniorTeam],
          nextMatches: () =>
            Effect.succeed([
              match(501, 101, "City Pirates"),
              match(502, 102, "Racing Mechelen"),
              match(503, 215, "SK Londerzeel"),
            ]),
        });

        expect(data.upcomingMatches).toHaveLength(3);
        expect(JSON.stringify(data.upcomingMatches)).toContain("City Pirates");
        expect(JSON.stringify(data.upcomingMatches)).toContain("SK Londerzeel");
      }),
    );
  });

  describe("the featured-event band holds its shape on a failed read (#2944)", () => {
    it.effect("says the read failed, apart from a calendar with no event", () =>
      Effect.gen(function* () {
        const failed = yield* load({ event: down });
        const empty = yield* load({ event: null });

        expect(failed.featuredEventReadFailed).toBe(true);
        expect(failed.featuredEvent).toBeNull();
        expect(empty.featuredEventReadFailed).toBe(false);
        expect(empty.featuredEvent).toBeNull();
      }),
    );

    it.effect("maps the next event for the band", () =>
      Effect.gen(function* () {
        const data = yield* load({ event: eventRow });

        expect(data.featuredEventReadFailed).toBe(false);
        expect(data.featuredEvent).toMatchObject({
          title: "Mosselfestijn",
          slug: "mosselfestijn",
        });
      }),
    );

    it.effect("is not unavailable when only an unrelated read fails", () =>
      Effect.gen(function* () {
        const data = yield* load({ event: eventRow, nextMatches: bffDown });

        expect(data.featuredEventReadFailed).toBe(false);
        expect(data.featuredEvent).not.toBeNull();
      }),
    );

    it.effect("reads the next event from the clock's now", () =>
      Effect.gen(function* () {
        const sent: Record<string, unknown>[] = [];
        yield* TestClock.setTime(NOW);
        yield* loadHomePage().pipe(
          Effect.provide(
            SanityService.layerTest({
              [ARTICLES_QUERY]: [],
              [HOMEPAGE_QUERY]: null,
              [NEXT_FEATURED_EVENT_QUERY]: (params) => {
                sent.push(params);
                return Effect.succeed(null);
              },
              [TEAMS_QUERY]: [],
              [SPONSORS_QUERY]: [],
              [MATCHBALS_QUERY]: [],
            }),
          ),
          Effect.provide(
            BffService.layerTest({
              getNextMatches: () => Effect.succeed([]),
              getUpcomingMatches: () => Effect.succeed([]),
            }),
          ),
        );

        expect(sent).toEqual([{ now: "2026-09-15T12:00:00.000Z" }]);
      }),
    );
  });

  describe("the Matchbal band names the next Matchbal match of any team (#3918)", () => {
    // 15:00 Brussels on Sun 6 Dec 2026 (the BFF writes the wall clock as UTC).
    const upcoming = (id: number, date: string) =>
      match(id, 215, "Racing Mechelen", {
        date: new Date(date),
        time: "15:00",
        kcvv_team_label: "U21",
      });
    const FRIDAY = Date.parse("2026-12-04T09:00:00Z");

    it.effect(
      "is a coming match that has a Matchbal, with its team in the tag",
      () =>
        Effect.gen(function* () {
          const data = yield* loadAt(FRIDAY, {
            upcoming: () =>
              Effect.succeed([upcoming(900, "2026-12-06T15:00:00Z")]),
            matchbals: [{ matchId: "900", sponsor: matchbalSponsor }],
          });

          expect(data.matchbalBand?.sponsor.name).toBe("Alupoort");
          expect(data.matchbalBand?.fixture).toMatchObject({ team: "U21" });
        }),
    );

    it.effect("is none once that match has started", () =>
      Effect.gen(function* () {
        const data = yield* loadAt(Date.parse("2026-12-04T09:30:00Z"), {
          // 10:00 Brussels, and it is past 10:00.
          upcoming: () =>
            Effect.succeed([upcoming(900, "2026-12-04T10:00:00Z")]),
          matchbals: [{ matchId: "900", sponsor: matchbalSponsor }],
        });

        expect(data.matchbalBand).toBeNull();
      }),
    );

    it.effect("is none when no coming match has a Matchbal", () =>
      Effect.gen(function* () {
        const data = yield* loadAt(FRIDAY, {
          upcoming: () =>
            Effect.succeed([upcoming(900, "2026-12-06T15:00:00Z")]),
        });

        expect(data.matchbalBand).toBeNull();
      }),
    );

    it.effect(
      "is none when the match list is permanently unavailable (HttpNotFound)",
      () =>
        Effect.gen(function* () {
          const data = yield* loadAt(FRIDAY, {
            upcoming: () =>
              Effect.fail(new HttpNotFound({ error: "no such list" })),
            matchbals: [{ matchId: "900", sponsor: matchbalSponsor }],
          });

          expect(data.matchbalBand).toBeNull();
        }),
    );

    it.effect(
      "is judged at the time the reads finished: a match that kicks off meanwhile has started",
      () =>
        Effect.gen(function* () {
          // 10:00 Brussels is 09:00Z. The loader starts at 08:30Z, before the
          // kick-off, and the match list takes an hour to come back.
          const data = yield* loadAt(Date.parse("2026-12-04T08:30:00Z"), {
            upcoming: () =>
              TestClock.adjust("1 hour").pipe(
                Effect.as([upcoming(900, "2026-12-04T10:00:00Z")]),
              ),
            matchbals: [{ matchId: "900", sponsor: matchbalSponsor }],
          });

          expect(data.matchbalBand).toBeNull();
        }),
    );

    it.effect(
      "is none, and the page stays, when the match list read fails",
      () =>
        Effect.gen(function* () {
          const data = yield* loadAt(FRIDAY, {
            upcoming: bffDown,
            matchbals: [{ matchId: "900", sponsor: matchbalSponsor }],
          });

          expect(data.matchbalBand).toBeNull();
          expect(data.isEmpty).toBe(false);
        }),
    );
  });

  describe("the sponsor wall", () => {
    it.effect("carries the sponsors of the wall", () =>
      Effect.gen(function* () {
        const data = yield* load({
          sponsors: [
            {
              id: "s1",
              name: "Hoofdsponsor BV",
              url: null,
              type: null,
              tier: "hoofdsponsor",
              featured: false,
              description: null,
              logoUrl: null,
            },
          ],
        });

        expect(data.sponsors.map((s) => s.id)).toEqual(["s1"]);
      }),
    );

    it.effect("is empty, and the page stays, when the read fails", () =>
      Effect.gen(function* () {
        const data = yield* load({ sponsors: down });

        expect(data.sponsors).toEqual([]);
        expect(data.isEmpty).toBe(false);
      }),
    );
  });
});
