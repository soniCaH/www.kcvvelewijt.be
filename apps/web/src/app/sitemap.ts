import type { MetadataRoute } from "next";
import type { SanityClient } from "@sanity/client";
import type { Match } from "@kcvv/api-contract";

import { SITE_CONFIG } from "@/lib/constants";
import { PAGES_QUERY } from "@/lib/repositories/page.repository";
import type { PAGES_QUERY_RESULT } from "@/lib/sanity/sanity.types";
import { kickoffMs } from "@/lib/utils/dates";
import { parsePsdId } from "@/lib/utils/psd-id";
import { isBoardTeamSlug } from "@/lib/utils/team-href";
import nextConfig from "../../next.config";

// Rendered per request, not prerendered (#3495). #3472 used `revalidate = 3600`
// and Next honours it (`x-nextjs-cache: STALE` on `next start`), but on Vercel
// the prerendered sitemap is served as a static file - same headers as
// robots.txt - and stayed frozen at the deploy (`age` > 4800 s, always HIT).
// A request-time route has no prerendered copy to freeze, so new, scheduled
// and expired articles show up on the next crawl. Never use `revalidate` here.
export const dynamic = "force-dynamic";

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

interface ArticleSitemapRow {
  slug: string;
  updatedAt: string;
}

interface EventSitemapRow {
  slug: string;
  updatedAt: string;
  /** OG image URL (ogImage over coverImage), or null when the event has neither. */
  image: string | null;
}

type PageSitemapRow = PAGES_QUERY_RESULT[number];

interface SlugRow {
  slug: string;
}

interface GallerySitemapRow {
  slug: string;
  /** Gallery publish date — drives `lastmod`. */
  publishedAt: string | null;
  /** Cover (first) image URL, or null when unresolved. */
  image: string | null;
}

interface TeamSitemapRow {
  slug: string;
  psdId: string | null;
}

const ARTICLE_SITEMAP_QUERY = `*[_type == "article" && defined(slug.current) && publishedAt <= now() && (!defined(unpublishAt) || unpublishAt > now())] | order(publishedAt desc) {
  "slug": slug.current,
  "updatedAt": _updatedAt
}`;

// Events surface in the sitemap until their end-of-life is in the past.
// `coalesce(dateEnd, dateStart) > $cutoff` with a 24h grace window keeps
// same-day events (which often omit `dateEnd`) listed throughout the day
// they're happening — the cutoff is computed in JS because GROQ has no
// portable subtract-duration helper across Sanity API versions.
const EVENT_SITEMAP_QUERY = `*[_type == "event" && defined(slug.current) && coalesce(dateEnd, dateStart) > $cutoff] | order(dateStart asc) {
  "slug": slug.current,
  "updatedAt": _updatedAt,
  "image": coalesce(ogImage.asset->url, coverImage.asset->url) + "?w=1200&h=630&fit=crop&fm=webp&q=80"
}`;

const GALLERY_SITEMAP_QUERY = `*[_type == "photoGallery" && defined(slug.current)] | order(publishedAt desc) {
  "slug": slug.current,
  "publishedAt": publishedAt,
  "image": images[0].asset->url + "?w=1200&h=630&fit=crop&fm=webp&q=80"
}`;

const PLAYER_SITEMAP_QUERY = `*[_type == "player" && archived != true && defined(psdId) && psdId != ""] {
  "slug": psdId
}`;

const STAFF_SITEMAP_QUERY = `*[_type == "staffMember" && archived != true && defined(psdId) && psdId != ""] {
  "slug": psdId
}`;

const TEAM_SITEMAP_QUERY = `*[_type == "team" && archived != true && showInNavigation != false && defined(slug.current)] {
  "slug": slug.current,
  psdId
}`;

const fetchFromSanity = async <T>(
  published: Promise<SanityClient>,
  query: string,
  label: string,
  params?: Record<string, unknown>,
): Promise<T[]> => {
  try {
    return await (await published).fetch<T[]>(query, params ?? {});
  } catch (error) {
    console.error(`[sitemap] ${label} failed:`, error);
    return [];
  }
};

type TeamMatch = Pick<Match, "id" | "date" | "status">;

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

type TeamMatches = { teamPsdId: string; matches: TeamMatch[] };

// One entry per Team, in `teamPsdIds` order, carrying every Match the BFF
// returned for it. The window and past filters and the cross-Team dedupe
// belong to the caller: they need the Team <-> Match link.
const fetchTeamMatches = async (
  teamPsdIds: string[],
): Promise<TeamMatches[]> => {
  // Intentional try/catch around runPromise: sitemap generation must degrade
  // gracefully rather than fail entirely. Inner Effect.catchTag("HttpNotFound")
  // silently handles missing teams; the inner Effect.catch logs unexpected
  // errors per team while allowing other teams to succeed. This outer try/catch
  // is a last-resort fallback for catastrophic failures (e.g. import errors,
  // runtime misconfiguration) — returns a partial sitemap instead of crashing.
  try {
    const { Effect } = await import("effect");
    const { runPromise } = await import("@/lib/effect/runtime");
    const { BffService, BFF_FAN_OUT_CONCURRENCY } =
      await import("@/lib/effect/bff-service");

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

    const effects = validTeams.map(({ teamId }) =>
      Effect.gen(function* () {
        const bff = yield* BffService;
        return yield* bff.getMatches(teamId);
      }).pipe(
        // Deliberately narrow (#2782), not converged onto the full
        // `degradeIfPermanent` classifier (a permanent `BffError`
        // alongside `HttpNotFound`). This `catchTag` resolves an expected
        // 404 (a team with no matches) to `[]` *before* it ever reaches the
        // `Effect.catch` below — that's what keeps routine per-team 404s
        // out of its `[sitemap] Failed to fetch matches for team N` error
        // log (see the block comment above this function). Both branches
        // already resolve the sitemap output to the same `[]` either way, so
        // widening would not change what gets built — but it would delete
        // that diagnostic: a permanent `BffError` would then
        // resolve silently here instead of reaching `catch`'s
        // `console.error`, the only signal this path has for BFF contract
        // drift during sitemap generation.
        Effect.catchTag("HttpNotFound", () => Effect.succeed([] as const)),
        Effect.catch((error) => {
          console.error(
            `[sitemap] Failed to fetch matches for team ${teamId}:`,
            error,
          );
          return Effect.succeed([] as const);
        }),
      ),
    );

    const results = await runPromise(
      Effect.all(effects, { concurrency: BFF_FAN_OUT_CONCURRENCY }),
    );

    return validTeams.map(({ teamPsdId }, i) => ({
      teamPsdId,
      matches: results[i].map(({ id, date, status }) => ({ id, date, status })),
    }));
  } catch (error) {
    console.error("[sitemap] fetchTeamMatches failed:", error);
    return [];
  }
};

const sitemap = async (): Promise<MetadataRoute.Sitemap> => {
  // No lastmod on static routes: a hand-listed route has no real change date,
  // and "today" would be a false claim (#3623).
  const staticEntries = staticRoutes.map(
    ({ path, priority, changeFrequency }) => ({
      url: `${SITE_CONFIG.siteUrl}${path}`,
      changeFrequency,
      priority,
    }),
  );

  // One client for every read; a missing Sanity env fails each read alone.
  const published = import("@/lib/sanity/client").then(
    (m) => m.makeSanityClients().published,
  );
  const [articles, events, galleries, pages, players, staff, allTeams] =
    await Promise.all([
      fetchFromSanity<ArticleSitemapRow>(
        published,
        ARTICLE_SITEMAP_QUERY,
        "fetchArticleSlugs",
      ),
      fetchFromSanity<EventSitemapRow>(
        published,
        EVENT_SITEMAP_QUERY,
        "fetchEventSlugs",
        {
          cutoff: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        },
      ),
      fetchFromSanity<GallerySitemapRow>(
        published,
        GALLERY_SITEMAP_QUERY,
        "fetchGallerySlugs",
      ),
      fetchFromSanity<PageSitemapRow>(published, PAGES_QUERY, "fetchPageSlugs"),
      fetchFromSanity<SlugRow>(
        published,
        PLAYER_SITEMAP_QUERY,
        "fetchPlayerSlugs",
      ),
      fetchFromSanity<SlugRow>(
        published,
        STAFF_SITEMAP_QUERY,
        "fetchStaffSlugs",
      ),
      fetchFromSanity<TeamSitemapRow>(
        published,
        TEAM_SITEMAP_QUERY,
        "fetchTeamSlugs",
      ),
    ]);

  // The board teams are listed as `/club/<slug>` and `/ploegen/<slug>`
  // redirects there, so a redirecting URL must not be in the sitemap (#3483).
  const teams = allTeams.filter((t) => !isBoardTeamSlug(t.slug));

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
    ...(gallery.publishedAt && new Date(gallery.publishedAt) <= new Date()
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
  const redirectedSources = new Set(
    (await nextConfig.redirects?.())?.map((r) => r.source),
  );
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

  const teamPsdIds = teams
    .map((t) => t.psdId)
    .filter((id): id is string => id !== null && id !== "");
  const teamMatches = await fetchTeamMatches(teamPsdIds);
  const now = new Date();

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

export default sitemap;

const xmlEscape = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
