/**
 * The data behind `/sitemap.xml` (#3995): seven Sanity reads and the BFF match
 * fan-out as one Effect, then a pure builder from that data to the entries.
 * `sitemap.ts` runs the loader and hands the data to the builder; a test gives
 * the loader `SanityService.layerTest` and `BffService.layerTest`, and the
 * builder plain data.
 *
 * Every read is a *section*: a failed one leaves its entries out of the file
 * and keeps the rest, so the sitemap degrades to a partial one rather than
 * failing as a whole.
 */
import { Effect } from "effect";
import type { MetadataRoute } from "next";
import type { Match } from "@kcvv/api-contract";

import { SITE_CONFIG } from "@/lib/constants";
import { BFF_FAN_OUT_CONCURRENCY, BffService } from "@/lib/effect/bff-service";
import { degradeSection } from "@/lib/effect/degrade";
import { findPages } from "@/lib/repositories/page.repository";
import {
  findArticleSitemapRows,
  findEventSitemapRows,
  findGallerySitemapRows,
  findPlayerSitemapRows,
  findStaffSitemapRows,
  findTeamSitemapRows,
} from "@/lib/repositories/sitemap.repository";
import { kickoffMs } from "@/lib/utils/dates";
import { parsePsdId } from "@/lib/utils/psd-id";
import { isBoardTeamSlug } from "@/lib/utils/team-href";

const staticRoutes: Array<{
  path: string;
  priority: number;
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
}> = [
  { path: "/", priority: 1.0, changeFrequency: "weekly" },
  { path: "/nieuws", priority: 0.9, changeFrequency: "daily" },
  { path: "/ploegen", priority: 0.8, changeFrequency: "weekly" },
  { path: "/jeugd", priority: 0.8, changeFrequency: "weekly" },
  { path: "/sponsors", priority: 0.7, changeFrequency: "monthly" },
  { path: "/galerij", priority: 0.6, changeFrequency: "monthly" },
  { path: "/hulp", priority: 0.7, changeFrequency: "monthly" },
  { path: "/kalender", priority: 0.8, changeFrequency: "daily" },
  { path: "/evenementen", priority: 0.7, changeFrequency: "weekly" },
  { path: "/zoeken", priority: 0.5, changeFrequency: "monthly" },
  { path: "/inhoud", priority: 0.4, changeFrequency: "daily" },
  { path: "/club", priority: 0.7, changeFrequency: "monthly" },
  { path: "/club/geschiedenis", priority: 0.6, changeFrequency: "yearly" },
  { path: "/club/ultras", priority: 0.6, changeFrequency: "monthly" },
  { path: "/club/contact", priority: 0.7, changeFrequency: "monthly" },
  { path: "/club/word-lid", priority: 0.7, changeFrequency: "monthly" },
  { path: "/club/bestuur", priority: 0.5, changeFrequency: "monthly" },
  { path: "/club/jeugdbestuur", priority: 0.5, changeFrequency: "monthly" },
  { path: "/club/angels", priority: 0.5, changeFrequency: "monthly" },
  { path: "/privacy", priority: 0.3, changeFrequency: "yearly" },
];

type TeamMatch = Pick<Match, "id" | "date" | "status">;

type TeamMatches = { teamPsdId: string; matches: TeamMatch[] };

// One entry per Team, in `teamPsdIds` order, carrying every Match the BFF
// returned for it. The window and past filters and the cross-Team dedupe
// belong to the builder: they need the Team <-> Match link.
const loadTeamMatches = Effect.fn("loadTeamMatches")(function* (
  teamPsdIds: string[],
) {
  const validTeams = teamPsdIds.flatMap((teamPsdId) => {
    const teamId = parsePsdId(teamPsdId);
    if (teamId === null) {
      console.error(
        `[sitemap] Skipped team ${JSON.stringify(teamPsdId)}: not a PSD id`,
      );
      return [];
    }
    return [{ teamPsdId, teamId }];
  });

  const bff = yield* BffService;
  const results = yield* Effect.all(
    validTeams.map(({ teamId }) =>
      degradeSection(
        bff.getMatches(teamId).pipe(
          // Deliberately narrow (#2782), not converged onto the full
          // `degradeIfPermanent` classifier (a permanent `BffError`
          // alongside `HttpNotFound`). This `catchTag` resolves an expected
          // 404 (a team with no matches) to `[]` *before* it reaches the
          // degrade below: that keeps routine per-team 404s out of its
          // `[sitemap] Failed to fetch matches for team N` log. Widening would not
          // change what gets built, but it would delete that diagnostic: a
          // permanent `BffError` would resolve silently instead of reaching
          // the log, the only signal this path has for BFF contract drift
          // during sitemap generation.
          Effect.catchTag("HttpNotFound", () =>
            Effect.succeed([] as readonly Match[]),
          ),
        ),
        // One team failing leaves its entries out and keeps the others.
        [],
        `[sitemap] Failed to fetch matches for team ${teamId}`,
      ),
    ),
    { concurrency: BFF_FAN_OUT_CONCURRENCY },
  );

  return validTeams.map(({ teamPsdId }, i): TeamMatches => ({
    teamPsdId,
    matches: results[i].map(({ id, date, status }) => ({ id, date, status })),
  }));
});

export const loadSitemapData = Effect.fn("loadSitemapData")(function* (
  now: Date,
) {
  const [articles, events, galleries, pages, players, staff, allTeams] =
    yield* Effect.all(
      [
        degradeSection(
          findArticleSitemapRows(),
          [],
          "[sitemap] fetchArticleSlugs failed",
        ),
        degradeSection(
          findEventSitemapRows(
            new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString(),
          ),
          [],
          "[sitemap] fetchEventSlugs failed",
        ),
        degradeSection(
          findGallerySitemapRows(),
          [],
          "[sitemap] fetchGallerySlugs failed",
        ),
        degradeSection(findPages(), [], "[sitemap] fetchPageSlugs failed"),
        degradeSection(
          findPlayerSitemapRows(),
          [],
          "[sitemap] fetchPlayerSlugs failed",
        ),
        degradeSection(
          findStaffSitemapRows(),
          [],
          "[sitemap] fetchStaffSlugs failed",
        ),
        degradeSection(
          findTeamSitemapRows(),
          [],
          "[sitemap] fetchTeamSlugs failed",
        ),
      ],
      { concurrency: "unbounded" },
    );

  // The board teams are listed as `/club/<slug>` and `/ploegen/<slug>`
  // redirects there, so a redirecting URL must not be in the sitemap (#3483).
  const teams = allTeams.filter((t) => !isBoardTeamSlug(t.slug));

  const teamPsdIds = teams
    .map((t) => t.psdId)
    .filter((id): id is string => id !== null && id !== "");
  const teamMatches = yield* loadTeamMatches(teamPsdIds);

  return {
    articles,
    events,
    galleries,
    pages,
    players,
    staff,
    teams,
    teamMatches,
  };
});

export type SitemapData = Effect.Success<ReturnType<typeof loadSitemapData>>;

/** What `sitemap.ts` falls back to when the runtime cannot be built: static routes only. */
export const EMPTY_SITEMAP_DATA: SitemapData = {
  articles: [],
  events: [],
  galleries: [],
  pages: [],
  players: [],
  staff: [],
  teams: [],
  teamMatches: [],
};

// A Match page can still change (score, report) for 48 h after kickoff.
const MATCH_SETTLE_MS = 48 * 60 * 60 * 1000;

// A scheduled Match is dated by its kickoff; any other status by the earlier of
// kickoff + 48 h and now, so the date is never in the future (#3624). Kickoff
// is the real instant: `Match.date` is Brussels wall-clock in UTC fields (#3491).
const matchLastModified = (match: TeamMatch, now: Date): Date => {
  const kickoff = kickoffMs(match);
  return new Date(
    match.status === "scheduled"
      ? kickoff
      : Math.min(kickoff + MATCH_SETTLE_MS, now.getTime()),
  );
};

/**
 * The sitemap's entries for what was read. `redirectedSources` are the
 * `next.config` redirect sources: a page document whose `/club/<slug>` is one
 * is not a canonical URL.
 */
export const buildSitemap = (
  {
    articles,
    events,
    galleries,
    pages,
    players,
    staff,
    teams,
    teamMatches,
  }: SitemapData,
  redirectedSources: ReadonlySet<string>,
  now: Date,
): MetadataRoute.Sitemap => {
  // No lastmod on static routes: a hand-listed route has no real change date,
  // and "today" would be a false claim (#3623).
  const staticEntries = staticRoutes.map(
    ({ path, priority, changeFrequency }) => ({
      url: `${SITE_CONFIG.siteUrl}${path}`,
      changeFrequency,
      priority,
    }),
  );

  const articleEntries = articles.map((article) => ({
    url: `${SITE_CONFIG.siteUrl}/nieuws/${article.slug}`,
    // Sanity `_updatedAt`: the editor's last save of the Article.
    lastModified: new Date(article.updatedAt),
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));

  const eventEntries = events.map((event) => ({
    url: `${SITE_CONFIG.siteUrl}/evenementen/${event.slug}`,
    // Sanity `_updatedAt`: the editor's last save of the Event.
    lastModified: new Date(event.updatedAt),
    changeFrequency: "weekly" as const,
    priority: 0.6,
    // Google image-sitemap extension — only when the event has a cover/OG image.
    ...(event.image ? { images: [event.image] } : {}),
  }));

  const galleryEntries = galleries.map((gallery) => ({
    url: `${SITE_CONFIG.siteUrl}/galerij/${gallery.slug}`,
    // The Gallery's publish date; none without one, or while it is still
    // scheduled in the future - never a date that has not happened (#3623).
    ...(gallery.publishedAt && new Date(gallery.publishedAt) <= now
      ? { lastModified: new Date(gallery.publishedAt) }
      : {}),
    changeFrequency: "monthly" as const,
    priority: 0.5,
    // Google image-sitemap extension — only when the cover image resolved.
    ...(gallery.image ? { images: [gallery.image] } : {}),
  }));

  // A page document whose `/club/<slug>` next.config redirects away is not a
  // canonical URL. (A hand-listed or folder route that shadows a document is
  // caught by the URL de-duplication below.)
  const pageEntries = pages
    .filter((page) => !redirectedSources.has(`/club/${page.slug}`))
    .map((page) => ({
      url: `${SITE_CONFIG.siteUrl}/club/${page.slug}`,
      // Sanity `_updatedAt`: the editor's last save of the Page.
      lastModified: new Date(page.updatedAt),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    }));

  const playerEntries = players.map((p) => ({
    // No lastmod: the PSD sync rewrites every Player on each team rotation, so its
    // `_updatedAt` is not an honest change date (#3623).
    url: `${SITE_CONFIG.siteUrl}/spelers/${p.slug}`,
    changeFrequency: "monthly" as const,
    priority: 0.5,
  }));

  const staffEntries = staff.map((s) => ({
    // No lastmod: same PSD-sync reason as Players (#3623).
    url: `${SITE_CONFIG.siteUrl}/staf/${s.slug}`,
    changeFrequency: "monthly" as const,
    priority: 0.5,
  }));

  // A Team page changes when one of its Matches is played, and also when a past
  // Match is postponed or cancelled: its lastmod is the kickoff of its latest
  // past Match, whatever the status. A Team without a past Match (or whose
  // matches could not be fetched) gets no lastmod rather than an invented one
  // (#3624).
  const latestPastKickoff = new Map<string, number>();
  for (const { teamPsdId, matches } of teamMatches) {
    for (const match of matches) {
      const kickoff = kickoffMs(match);
      if (kickoff <= now.getTime()) {
        latestPastKickoff.set(
          teamPsdId,
          Math.max(kickoff, latestPastKickoff.get(teamPsdId) ?? kickoff),
        );
      }
    }
  }

  const teamEntries = teams.map((t) => {
    const kickoff = t.psdId ? latestPastKickoff.get(t.psdId) : undefined;
    return {
      url: `${SITE_CONFIG.siteUrl}/ploegen/${t.slug}`,
      ...(kickoff !== undefined && { lastModified: new Date(kickoff) }),
      changeFrequency: "weekly" as const,
      priority: 0.6,
    };
  });

  // Last 7 days up to now; the same Match carried by two Teams is one entry
  // (first Team wins).
  const sevenDaysAgo = new Date(now);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  const recentMatches = new Map<number, TeamMatch>();
  for (const { matches } of teamMatches) {
    for (const match of matches) {
      const kickoff = kickoffMs(match);
      if (
        kickoff >= sevenDaysAgo.getTime() &&
        kickoff <= now.getTime() &&
        !recentMatches.has(match.id)
      ) {
        recentMatches.set(match.id, match);
      }
    }
  }
  const matchEntries = [...recentMatches.values()].map((match) => ({
    url: `${SITE_CONFIG.siteUrl}/wedstrijd/${match.id}`,
    lastModified: matchLastModified(match, now),
    changeFrequency: "weekly" as const,
    priority: 0.5,
  }));

  // A page document can share its slug with a hand-listed `/club/*` route
  // (`word-lid`, the board pages): the first entry wins, so the static route's
  // priority is kept and no `<loc>` appears twice.
  const seen = new Set<string>();
  const entries: MetadataRoute.Sitemap = [
    ...staticEntries,
    ...articleEntries,
    ...eventEntries,
    ...galleryEntries,
    ...pageEntries,
    ...playerEntries,
    ...staffEntries,
    ...teamEntries,
    ...matchEntries,
  ];
  return (
    entries
      .filter((entry) => !seen.has(entry.url) && seen.add(entry.url))
      // Next writes `<loc>` and `<image:loc>` unescaped: a bare `&` (the image
      // query strings) makes the whole file invalid XML (#3672).
      .map((entry) => ({
        ...entry,
        url: xmlEscape(entry.url),
        ...(entry.images ? { images: entry.images.map(xmlEscape) } : {}),
      }))
  );
};

const xmlEscape = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
