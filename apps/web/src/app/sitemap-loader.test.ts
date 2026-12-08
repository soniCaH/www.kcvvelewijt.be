import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { it as itEffect } from "@effect/vitest";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Effect } from "effect";
import { HttpNotFound, type Match } from "@kcvv/api-contract";

import { BffService } from "@/lib/effect/bff-service";
import { SanityService } from "@/lib/sanity/sanity-service";
import { PAGES_QUERY } from "@/lib/repositories/page.repository";
import {
  ARTICLE_SITEMAP_QUERY,
  EVENT_SITEMAP_QUERY,
  GALLERY_SITEMAP_QUERY,
  PLAYER_SITEMAP_QUERY,
  STAFF_SITEMAP_QUERY,
  TEAM_SITEMAP_QUERY,
} from "@/lib/repositories/sitemap.repository";
import nextConfig from "../../next.config";
import {
  buildSitemap,
  loadSitemapData,
  type SitemapData,
} from "./sitemap-loader";
import * as sitemapModule from "./sitemap";

const emptyData = (): SitemapData => ({
  articles: [],
  events: [],
  galleries: [],
  pages: [],
  players: [],
  staff: [],
  teams: [],
  teamMatches: [],
});

const NOW = new Date("2026-06-30T12:00:00.000Z");
const URL_BASE = "https://www.kcvvelewijt.be";

/** The sitemap for `over`, the redirects `next.config` really has. */
const sitemap = async (over: Partial<SitemapData> = {}, now = NOW) => {
  const redirectedSources = new Set(
    (await nextConfig.redirects?.())?.map((r) => r.source),
  );
  return buildSitemap({ ...emptyData(), ...over }, redirectedSources, now);
};

type Entry = Awaited<ReturnType<typeof sitemap>>[number];
const lastModifiedOf = (result: Entry[], path: string) =>
  result.find((e) => e.url === `${URL_BASE}${path}`) as
    { lastModified?: unknown } | undefined;
const urls = (result: Entry[]) => result.map((e) => e.url);

describe("buildSitemap", () => {
  it("returns all static routes with correct metadata", async () => {
    const result = await sitemap();

    expect(result).toHaveLength(20);

    const homepage = result.find((e) => e.url === `${URL_BASE}/`);
    expect(homepage!.priority).toBe(1.0);
    expect(homepage!.changeFrequency).toBe("weekly");

    const nieuws = result.find((e) => e.url === `${URL_BASE}/nieuws`);
    expect(nieuws!.priority).toBe(0.9);
    expect(nieuws!.changeFrequency).toBe("daily");

    const privacy = result.find((e) => e.url === `${URL_BASE}/privacy`);
    expect(privacy!.priority).toBe(0.3);
    expect(privacy!.changeFrequency).toBe("yearly");

    // Verify galerij list (#1471)
    const galerij = result.find((e) => e.url === `${URL_BASE}/galerij`);
    expect(galerij!.priority).toBe(0.6);
    expect(galerij!.changeFrequency).toBe("monthly");

    // The contents page (#2622) re-derives daily from the CMS, and the footer
    // is its only link, so the sitemap is how a crawler finds it.
    const inhoud = result.find((e) => e.url === `${URL_BASE}/inhoud`);
    expect(inhoud!.priority).toBe(0.4);
    expect(inhoud!.changeFrequency).toBe("daily");

    // A static route has no real modification date: no `lastmod` at all (#3623)
    for (const entry of result) {
      expect(entry).not.toHaveProperty("lastModified");
      expect(entry.url).toMatch(/^https:\/\/www\.kcvvelewijt\.be\//);
    }
  });

  it("includes dynamic article slugs from Sanity", async () => {
    const result = await sitemap({
      articles: [
        { slug: "test-article", updatedAt: "2026-03-15T10:00:00Z" },
        { slug: "another-article", updatedAt: "2026-03-20T12:00:00Z" },
      ],
    });

    const articleEntries = result.filter(
      (e) =>
        e.url.startsWith(`${URL_BASE}/nieuws/`) &&
        e.url !== `${URL_BASE}/nieuws`,
    );

    expect(articleEntries).toHaveLength(2);
    expect(articleEntries[0].url).toBe(`${URL_BASE}/nieuws/test-article`);
    expect(articleEntries[0].lastModified).toEqual(
      new Date("2026-03-15T10:00:00Z"),
    );
    expect(articleEntries[0].changeFrequency).toBe("monthly");
    expect(articleEntries[0].priority).toBe(0.7);
  });

  describe("lastmod only where a real date exists (#3623)", () => {
    const result = () =>
      sitemap({
        galleries: [
          { slug: "dated", publishedAt: "2026-04-01T09:00:00Z", image: null },
          { slug: "undated", publishedAt: null, image: null },
          {
            slug: "scheduled",
            publishedAt: new Date(NOW.getTime() + 86_400_000).toISOString(),
            image: null,
          },
        ],
        players: [{ slug: "101" }],
        staff: [{ slug: "202" }],
        articles: [{ slug: "a", updatedAt: "2026-03-15T10:00:00Z" }],
        events: [{ slug: "e", updatedAt: "2026-03-16T10:00:00Z", image: null }],
      });

    it("leaves lastmod off Player and Staff Member entries", async () => {
      expect(lastModifiedOf(await result(), "/spelers/101")).not.toHaveProperty(
        "lastModified",
      );
      expect(lastModifiedOf(await result(), "/staf/202")).not.toHaveProperty(
        "lastModified",
      );
    });

    it("gives a Gallery its publish date, or no lastmod without one", async () => {
      const entries = await result();
      expect(lastModifiedOf(entries, "/galerij/dated")?.lastModified).toEqual(
        new Date("2026-04-01T09:00:00Z"),
      );
      expect(lastModifiedOf(entries, "/galerij/undated")).not.toHaveProperty(
        "lastModified",
      );
      // A scheduled (future) publish date is not a change that has happened.
      expect(lastModifiedOf(entries, "/galerij/scheduled")).not.toHaveProperty(
        "lastModified",
      );
    });

    it("keeps Article and Event dates unchanged", async () => {
      const entries = await result();
      expect(lastModifiedOf(entries, "/nieuws/a")?.lastModified).toEqual(
        new Date("2026-03-15T10:00:00Z"),
      );
      expect(lastModifiedOf(entries, "/evenementen/e")?.lastModified).toEqual(
        new Date("2026-03-16T10:00:00Z"),
      );
    });
  });

  // Next writes `<loc>` and `<image:loc>` unescaped, so a bare `&` from an
  // image query string made the whole file invalid XML (#3672).
  it("emits no bare & or < in any url or image", async () => {
    const image =
      "https://cdn.sanity.io/images/p/production/x.jpg?w=1200&h=630&fit=crop";
    const result = await sitemap({
      events: [{ slug: "a&b<c", updatedAt: "2026-03-15T10:00:00Z", image }],
    });

    const values = result.flatMap((e) => [e.url, ...(e.images ?? [])]);
    expect(values).toContain(
      "https://cdn.sanity.io/images/p/production/x.jpg?w=1200&amp;h=630&amp;fit=crop",
    );
    expect(values).toContain(`${URL_BASE}/evenementen/a&amp;b&lt;c`);
    expect(values.filter((v) => /&(?!amp;|lt;)|</.test(v))).toEqual([]);
  });

  describe("CMS pages at /club/<slug> (#3483)", () => {
    const clubUrl = (slug: string) => `${URL_BASE}/club/${slug}`;
    const page = (slug: string, updatedAt = "2026-03-15T10:00:00Z") => ({
      id: slug,
      title: slug,
      slug,
      updatedAt,
    });

    it("emits every Sanity page document as /club/<slug>, with its own lastmod", async () => {
      const result = await sitemap({
        pages: [
          page("vrijwilliger"),
          page("praktische-informatie", "2026-03-20T12:00:00Z"),
        ],
      });

      const vrijwilliger = result.find(
        (e) => e.url === clubUrl("vrijwilliger"),
      );
      expect(vrijwilliger!.lastModified).toEqual(
        new Date("2026-03-15T10:00:00Z"),
      );
      expect(urls(result)).toContain(clubUrl("praktische-informatie"));
    });

    it("lists no URL twice when a page document shares a slug with a static /club route", async () => {
      const listed = urls(
        await sitemap({
          pages: [page("word-lid"), page("bestuur"), page("cashless")],
        }),
      );

      expect(new Set(listed).size).toBe(listed.length);
      expect(listed).toContain(clubUrl("cashless"));
    });
  });

  describe("no redirecting or shadowed URLs (#3483)", () => {
    it("leaves out a page document whose /club/<slug> next.config redirects away", async () => {
      // `/club/inschrijven`, `/club/register`, `/club/history` are redirect
      // sources; none may be listed even if a document carried the slug.
      const listed = urls(
        await sitemap({
          pages: ["inschrijven", "register", "history", "vrijwilliger"].map(
            (slug) => ({
              id: slug,
              title: slug,
              slug,
              updatedAt: "2026-03-15T10:00:00Z",
            }),
          ),
        }),
      );

      expect(listed).toContain(`${URL_BASE}/club/vrijwilliger`);
      for (const slug of ["inschrijven", "register", "history"]) {
        expect(listed).not.toContain(`${URL_BASE}/club/${slug}`);
      }
    });

    it("lists every static /club/<folder> route, so a folder always shadows a same-slug document", async () => {
      const clubDir = join(__dirname, "(main)/club");
      const folders = readdirSync(clubDir, { withFileTypes: true })
        .filter(
          (d) =>
            d.isDirectory() &&
            !/^[[(]/.test(d.name) &&
            existsSync(join(clubDir, d.name, "page.tsx")),
        )
        .map((d) => d.name);
      expect(folders).toContain("bestuur");

      const listed = urls(await sitemap());

      for (const folder of folders) {
        expect(listed).toContain(`${URL_BASE}/club/${folder}`);
      }
    });
  });

  describe("recent matches", () => {
    const DAY_MS = 24 * 60 * 60 * 1000;
    const HOUR_MS = 60 * 60 * 1000;
    const daysFromNow = (days: number) =>
      new Date(NOW.getTime() + days * DAY_MS);
    const hoursFromNow = (hours: number) =>
      new Date(NOW.getTime() + hours * HOUR_MS);
    const matchUrl = (id: number) => `${URL_BASE}/wedstrijd/${id}`;

    // `Match.date` is Brussels wall-clock in UTC fields (#3491). NOW is in June
    // (UTC+2), so a real kickoff instant becomes the date the BFF would send by
    // adding 2 h; reading the raw date would run 2 h late.
    const BRUSSELS_SUMMER_OFFSET_MS = 2 * HOUR_MS;
    const makeMatch = (
      id: number,
      kickoff: Date,
      status: Match["status"] = "finished",
    ) => ({
      id,
      date: new Date(kickoff.getTime() + BRUSSELS_SUMMER_OFFSET_MS),
      status,
    });

    type TeamInput = {
      psdId: string;
      matches: ReturnType<typeof makeMatch>[];
    };
    /** Teams `team-<psdId>` carrying the given matches. */
    const withTeams = (...teams: TeamInput[]): Partial<SitemapData> => ({
      teams: teams.map(({ psdId }) => ({ slug: `team-${psdId}`, psdId })),
      teamMatches: teams.map(({ psdId, matches }) => ({
        teamPsdId: psdId,
        matches,
      })),
    });

    const matchUrls = async (over: Partial<SitemapData>) =>
      urls(await sitemap(over)).filter((url) => url.includes("/wedstrijd/"));

    it("lists matches from the last 7 days up to now, and leaves out future and older ones", async () => {
      expect(
        await matchUrls(
          withTeams({
            psdId: "1",
            matches: [
              makeMatch(1, daysFromNow(1)), // future
              makeMatch(2, daysFromNow(-1)), // recent
              makeMatch(3, daysFromNow(-6)), // inside the window
              makeMatch(4, daysFromNow(-8)), // too old
            ],
          }),
        ),
      ).toEqual([matchUrl(2), matchUrl(3)]);
    });

    it("includes a match exactly at the 7-day cutoff and excludes one a millisecond before it", async () => {
      // NOW is midday, so the local-time `setDate(-7)` in the builder lands on
      // the same wall-clock instant this test computes; no DST edge is crossed.
      const cutoff = new Date(NOW);
      cutoff.setDate(cutoff.getDate() - 7);

      expect(
        await matchUrls(
          withTeams({
            psdId: "1",
            matches: [
              makeMatch(40, cutoff),
              makeMatch(41, new Date(cutoff.getTime() - 1)),
            ],
          }),
        ),
      ).toEqual([matchUrl(40)]);
    });

    it("lists a match once when two of the club's teams both carry it", async () => {
      const matches = [makeMatch(7, daysFromNow(-2))];
      expect(
        await matchUrls(
          withTeams({ psdId: "1", matches }, { psdId: "2", matches }),
        ),
      ).toEqual([matchUrl(7)]);
    });

    describe("lastmod from match records (#3624)", () => {
      it("dates a scheduled Match by its real kickoff, not the raw wall-clock date", async () => {
        const kickoff = hoursFromNow(-3);
        const result = await sitemap(
          withTeams({
            psdId: "1",
            matches: [makeMatch(50, kickoff, "scheduled")],
          }),
        );

        expect(lastModifiedOf(result, "/wedstrijd/50")?.lastModified).toEqual(
          kickoff,
        );
      });

      it("dates a settled Match by kickoff + 48 h, capped at now", async () => {
        const result = await sitemap(
          withTeams({
            psdId: "1",
            matches: [
              makeMatch(51, hoursFromNow(-10)), // kickoff + 48 h is in the future: capped at now
              makeMatch(52, hoursFromNow(-72), "postponed"), // 48 h long gone
              makeMatch(53, hoursFromNow(-60), "cancelled"), // 48 h long gone
            ],
          }),
        );

        expect(lastModifiedOf(result, "/wedstrijd/51")?.lastModified).toEqual(
          NOW,
        );
        expect(lastModifiedOf(result, "/wedstrijd/52")?.lastModified).toEqual(
          hoursFromNow(-24),
        );
        expect(lastModifiedOf(result, "/wedstrijd/53")?.lastModified).toEqual(
          hoursFromNow(-12),
        );
      });

      it("counts a Match that kicked off 1 h ago as past, though its raw date is 1 h ahead", async () => {
        const result = await sitemap(
          withTeams({ psdId: "1", matches: [makeMatch(55, hoursFromNow(-1))] }),
        );

        expect(lastModifiedOf(result, "/wedstrijd/55")).toBeDefined();
        expect(lastModifiedOf(result, "/ploegen/team-1")?.lastModified).toEqual(
          hoursFromNow(-1),
        );
      });

      it("reads a winter kickoff as UTC+1", async () => {
        // 11:00 Brussels wall-clock is 10:00Z.
        const result = await sitemap(
          withTeams({
            psdId: "1",
            matches: [
              {
                id: 56,
                date: new Date(Date.UTC(2026, 0, 15, 11, 0)),
                status: "scheduled",
              },
            ],
          }),
          new Date("2026-01-15T12:00:00.000Z"),
        );

        expect(lastModifiedOf(result, "/wedstrijd/56")?.lastModified).toEqual(
          new Date("2026-01-15T10:00:00.000Z"),
        );
      });

      it("dates a Team by the kickoff of its latest past Match, however old", async () => {
        const latestPast = daysFromNow(-30);
        const result = await sitemap(
          withTeams({
            psdId: "1",
            matches: [
              makeMatch(60, daysFromNow(-90)),
              makeMatch(61, latestPast),
              makeMatch(62, daysFromNow(5), "scheduled"), // future: ignored
            ],
          }),
        );

        expect(lastModifiedOf(result, "/ploegen/team-1")?.lastModified).toEqual(
          latestPast,
        );
      });

      it("dates each Team by its own latest past Match", async () => {
        const result = await sitemap(
          withTeams(
            {
              psdId: "1",
              matches: [
                makeMatch(61, daysFromNow(-30)),
                makeMatch(62, daysFromNow(-3)),
              ],
            },
            {
              psdId: "2",
              matches: [
                makeMatch(63, daysFromNow(-12)),
                makeMatch(64, daysFromNow(4)),
              ],
            },
          ),
        );

        expect(lastModifiedOf(result, "/ploegen/team-1")?.lastModified).toEqual(
          daysFromNow(-3),
        );
        expect(lastModifiedOf(result, "/ploegen/team-2")?.lastModified).toEqual(
          daysFromNow(-12),
        );
      });

      it("leaves lastmod off a Team with no past Match or no psdId", async () => {
        const result = await sitemap({
          teams: [
            { slug: "team-1", psdId: "1" },
            { slug: "team-2", psdId: "2" },
            { slug: "team-3", psdId: null },
          ],
          teamMatches: [
            {
              teamPsdId: "1",
              matches: [makeMatch(70, daysFromNow(3), "scheduled")],
            },
            { teamPsdId: "2", matches: [] },
          ],
        });

        for (const slug of ["team-1", "team-2", "team-3"]) {
          expect(lastModifiedOf(result, `/ploegen/${slug}`)).not.toHaveProperty(
            "lastModified",
          );
        }
      });

      it("lists a Match carried by two Teams once, with the same lastmod", async () => {
        const matches = [makeMatch(80, hoursFromNow(-3), "scheduled")];
        const entries = (
          await sitemap(
            withTeams({ psdId: "1", matches }, { psdId: "2", matches }),
          )
        ).filter((e) => e.url.endsWith("/wedstrijd/80"));

        expect(entries).toHaveLength(1);
        expect(entries[0].lastModified).toEqual(hoursFromNow(-3));
      });
    });
  });
});

describe("loadSitemapData", () => {
  const SANITY = {
    [ARTICLE_SITEMAP_QUERY]: [],
    [EVENT_SITEMAP_QUERY]: [],
    [GALLERY_SITEMAP_QUERY]: [],
    [PAGES_QUERY]: [],
    [PLAYER_SITEMAP_QUERY]: [],
    [STAFF_SITEMAP_QUERY]: [],
    [TEAM_SITEMAP_QUERY]: [],
  };

  const makeMatch = (id: number) => ({
    id,
    date: new Date("2026-06-29T12:00:00Z"),
    status: "finished" as const,
    home_team: { id: 1, name: "A" },
    away_team: { id: 2, name: "B" },
    competition: "x",
    is_home: true,
  });

  const load = (
    sanity: Record<string, unknown>,
    getMatches: (teamId: number) => Effect.Effect<readonly Match[], never>,
  ) =>
    loadSitemapData(NOW).pipe(
      Effect.provide(SanityService.layerTest(sanity as never)),
      Effect.provide(
        BffService.layerTest({
          getMatches: getMatches as never,
        }),
      ),
    );

  const teams = (...psdIds: (string | null)[]) =>
    psdIds.map((psdId) => ({ slug: `team-${psdId}`, psdId }));

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  itEffect.effect("asks the events only for those not ended 24 h ago", () =>
    Effect.gen(function* () {
      const cutoffs: unknown[] = [];
      yield* loadSitemapData(NOW).pipe(
        Effect.provide(
          SanityService.layerTest({
            ...SANITY,
            [EVENT_SITEMAP_QUERY]: (params: Record<string, unknown>) => {
              cutoffs.push(params.cutoff);
              return Effect.succeed([]);
            },
          } as never),
        ),
        Effect.provide(BffService.layerTest()),
      );
      expect(cutoffs).toEqual(["2026-06-29T12:00:00.000Z"]);
    }),
  );

  itEffect.effect("carries each team's matches, skipping the board teams", () =>
    Effect.gen(function* () {
      const asked: number[] = [];
      const data = yield* load(
        {
          ...SANITY,
          [TEAM_SITEMAP_QUERY]: [
            ...teams("1", "2"),
            { slug: "bestuur", psdId: "9" },
          ],
        },
        (teamId) => {
          asked.push(teamId);
          return Effect.succeed([makeMatch(teamId * 10)] as never);
        },
      );
      expect(asked.sort()).toEqual([1, 2]);
      expect(data.teams.map((t) => t.slug)).toEqual(["team-1", "team-2"]);
      expect(data.teamMatches.map((t) => t.matches[0]?.id)).toEqual([10, 20]);
    }),
  );

  itEffect.effect("skips a team whose psdId is not a PSD id, and logs it", () =>
    Effect.gen(function* () {
      const data = yield* load(
        { ...SANITY, [TEAM_SITEMAP_QUERY]: teams("1", "12abc") },
        () => Effect.succeed([] as never),
      );
      expect(data.teamMatches.map((t) => t.teamPsdId)).toEqual(["1"]);
      expect(console.error).toHaveBeenCalledWith(
        '[sitemap] Skipped team "12abc": not a PSD id',
      );
    }),
  );

  itEffect.effect(
    "resolves a team's HttpNotFound to no matches without logging an error",
    () =>
      Effect.gen(function* () {
        const data = yield* load(
          { ...SANITY, [TEAM_SITEMAP_QUERY]: teams("1", "2") },
          (teamId) =>
            teamId === 1
              ? (Effect.fail(
                  new HttpNotFound({ error: "no such team" }),
                ) as never)
              : Effect.succeed([makeMatch(20)] as never),
        );
        expect(data.teamMatches.map((t) => t.matches.length)).toEqual([0, 1]);
        expect(console.error).not.toHaveBeenCalled();
      }),
  );

  itEffect.effect(
    "logs any other per-team error and still resolves the other teams' matches",
    () =>
      Effect.gen(function* () {
        const failure = new Error("BFF exploded");
        const data = yield* load(
          { ...SANITY, [TEAM_SITEMAP_QUERY]: teams("1", "2") },
          (teamId) =>
            teamId === 1
              ? (Effect.fail(failure) as never)
              : Effect.succeed([makeMatch(30)] as never),
        );
        expect(data.teamMatches.map((t) => t.matches.length)).toEqual([0, 1]);
        expect(console.warn).toHaveBeenCalledExactlyOnceWith(
          "[sitemap] Failed to fetch matches for team 1",
          { cause: expect.anything() },
        );
      }),
  );

  itEffect.effect(
    "leaves out the entries of a Sanity read that failed and keeps the rest",
    () =>
      Effect.gen(function* () {
        // No answer for the articles: that read dies, the others carry on.
        const { [ARTICLE_SITEMAP_QUERY]: _articles, ...rest } = SANITY;
        const data = yield* load(
          { ...rest, [PLAYER_SITEMAP_QUERY]: [{ slug: "101" }] },
          () => Effect.succeed([] as never),
        );
        expect(data.articles).toEqual([]);
        expect(data.players).toEqual([{ slug: "101" }]);
        expect(console.warn).toHaveBeenCalled();
      }),
  );
});

describe("sitemap.ts route config", () => {
  // #3495: Vercel serves the prerendered sitemap as a static file (same
  // headers as robots.txt), so `revalidate = 3600` (#3472) never fired and
  // `/sitemap.xml` stayed frozen at the deploy. A request-time route has no
  // prerendered copy to freeze. Do not switch this back to `revalidate`.
  it("renders per request, never as a prerendered file", () => {
    expect(sitemapModule.dynamic).toBe("force-dynamic");
    expect("revalidate" in sitemapModule).toBe(false);
  });
});

describe("sitemap.ts when the runtime cannot be built", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("answers the static routes instead of failing", async () => {
    vi.stubEnv("KCVV_API_URL", "");
    vi.spyOn(console, "error").mockImplementation(() => {});

    const entries = await sitemapModule.default();

    expect(entries.map((e) => e.url)).toContain(`${URL_BASE}/club/word-lid`);
    expect(console.error).toHaveBeenCalledWith(
      "[sitemap] data load failed:",
      expect.anything(),
    );
  });
});
