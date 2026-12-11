/**
 * The search results (#4126, ADR 0003): what each content type matches and how
 * the hits are ranked. `route.ts` validates the request, runs this and sets the
 * HTTP shape; a test gives it `SanityService.layerTest`.
 */
import { Effect } from "effect";
import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { teamHref } from "@/lib/utils/team-href";
import { findArticles } from "@/lib/repositories/article.repository";
import { findOrgChartNodes } from "@/lib/repositories/staff.repository";
import { findTeams } from "@/lib/repositories/team.repository";
import type { PlayerVM } from "@/lib/repositories/player.repository";
import type { SanityService } from "@/lib/sanity/sanity-service";
import type { OrgChartMember } from "@/types/organigram";
import type { SearchResult } from "@/types/search";
import { readOptionalServerEnv } from "@/lib/env/server";

const SEARCH_TYPES = ["article", "player", "staff", "team"] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

/**
 * The request's `q` and `type`, or the 400 message. The query is validated
 * first, then the type against the whitelist (case-insensitive, trimmed).
 */
export const parseSearchRequest = (
  searchParams: URLSearchParams,
): { query: string; type: SearchType | undefined } | { error: string } => {
  const query = searchParams.get("q")?.trim();
  if (!query || query.length === 0)
    return { error: "Search query is required" };
  if (query.length < 2)
    return { error: "Search query must be at least 2 characters" };

  const rawType = searchParams.get("type")?.toLowerCase().trim();
  const type = SEARCH_TYPES.find((allowed) => allowed === rawType);
  if (rawType && !type) return { error: "Invalid type" };
  return { query, type };
};

/**
 * Debug logging helper - only logs in development or when DEBUG_SEARCH is enabled
 */
export const debugLog = (...args: unknown[]) => {
  if (
    readOptionalServerEnv().DEBUG_SEARCH === "true" ||
    process.env.NODE_ENV === "development"
  ) {
    console.log(...args);
  }
};

/**
 * Search across articles by title and tags
 */
const searchArticles = (query: string) =>
  Effect.gen(function* () {
    const allArticles = yield* findArticles();

    debugLog(`[Search API] Total articles fetched: ${allArticles.length}`);

    const queryLower = query.toLowerCase();

    return allArticles
      .filter((article) => {
        const titleMatch = article.title.toLowerCase().includes(queryLower);
        const tagMatch = article.tags.some((tag) =>
          tag.toLowerCase().includes(queryLower),
        );
        return titleMatch || tagMatch;
      })
      .map((article): SearchResult => ({
        id: article.id,
        type: "article",
        title: article.title,
        description: undefined,
        url: `/nieuws/${article.slug}`,
        imageUrl: article.coverImageUrl ?? undefined,
        tags: article.tags,
        date: article.publishedAt ?? "",
      }));
  });

/**
 * Search across players by name
 */
const searchPlayers = (
  query: string,
  readPlayers: Effect.Effect<readonly PlayerVM[], never, SanityService>,
) =>
  Effect.gen(function* () {
    const allPlayers = yield* readPlayers;

    const queryLower = query.toLowerCase();

    const routablePlayers = allPlayers.filter(
      (p): p is PlayerVM & { href: string } => !!p.href,
    );

    const filtered = routablePlayers.filter((player) => {
      const fullName = `${player.firstName} ${player.lastName}`
        .toLowerCase()
        .trim();
      return fullName.includes(queryLower);
    });

    debugLog(`[Search API] Found ${filtered.length} player matches`);

    return filtered.map((player): SearchResult => {
      const fullName =
        `${player.firstName} ${player.lastName}`.trim() || player.id;

      return {
        id: player.id,
        type: "player",
        title: fullName,
        description: player.position || undefined,
        url: player.href,
        imageUrl: player.imageUrl,
      };
    });
  });

/**
 * Search across staff members by name
 */
const searchStaff = (query: string) =>
  Effect.gen(function* () {
    const allNodes = yield* findOrgChartNodes();

    const queryLower = query.toLowerCase();

    const routableMembers = allNodes.flatMap((node) =>
      node.members
        .filter(
          (m): m is OrgChartMember & { href: string; name: string } =>
            !!m.href && !!m.name && m.name.trim() !== "",
        )
        .map((m) => ({ member: m, roleCode: node.roleCode })),
    );

    const filtered = routableMembers.filter((entry) =>
      entry.member.name.toLowerCase().includes(queryLower),
    );

    debugLog(`[Search API] Found ${filtered.length} staff matches`);

    // A staff member can sit in several org-chart nodes (one per role they
    // hold). Without dedup that yields one near-identical /staf/{psdId} row per
    // node (#2140). Group by member.id, keeping the first occurrence's canonical
    // fields and combining the distinct roleCodes (in GROQ node order) into the
    // description.
    const byMember = new Map<
      string,
      { member: (typeof filtered)[number]["member"]; roles: string[] }
    >();
    for (const { member, roleCode } of filtered) {
      const existing = byMember.get(member.id);
      if (existing) {
        if (roleCode && !existing.roles.includes(roleCode)) {
          existing.roles.push(roleCode);
        }
      } else {
        byMember.set(member.id, {
          member,
          roles: roleCode ? [roleCode] : [],
        });
      }
    }

    return Array.from(byMember.values()).map(
      ({ member, roles }): SearchResult => ({
        id: member.id,
        type: "staff",
        title: member.name,
        description: roles.join(" · ") || undefined,
        url: member.href,
        imageUrl: member.imageUrl,
      }),
    );
  });

/**
 * Search across teams by name
 */
const searchTeams = (query: string) =>
  Effect.gen(function* () {
    const teams = yield* findTeams();

    const queryLower = query.toLowerCase();

    // Matches on both names: the visitor may type what the site shows them
    // ("A-ploeg", "U16") or what the federation registered ("Eerste Elftallen
    // A"). Titles with the former, so the result names the page it opens
    // (#2630).
    return teams
      .filter(
        (team) =>
          team.displayName.toLowerCase().includes(queryLower) ||
          team.name.toLowerCase().includes(queryLower),
      )
      .map((team): SearchResult => ({
        id: team.id,
        type: "team",
        title: team.displayName,
        description: team.divisionFull ?? team.division ?? undefined,
        url: teamHref(team.slug),
        imageUrl: team.teamImageUrl ?? undefined,
      }));
  });

/** Exact title match first, then starts-with, then alphabetical. */
export const rankResults = (
  results: readonly SearchResult[],
  query: string,
): SearchResult[] => {
  const queryLower = query.toLowerCase();
  return [...results].sort((a, b) => {
    const aTitle = a.title.toLowerCase();
    const bTitle = b.title.toLowerCase();

    // Exact match first
    if (aTitle === queryLower && bTitle !== queryLower) return -1;
    if (bTitle === queryLower && aTitle !== queryLower) return 1;

    // Starts with query
    if (aTitle.startsWith(queryLower) && !bTitle.startsWith(queryLower))
      return -1;
    if (bTitle.startsWith(queryLower) && !aTitle.startsWith(queryLower))
      return 1;

    // Alphabetical
    return aTitle.localeCompare(bTitle);
  });
};

/**
 * Public, CDN-cacheable per query: repeated/popular terms hit the edge instead
 * of re-running the Sanity fan-out. Short TTL + SWR keeps freshly-published
 * content surfacing quickly. In preview mode the Sanity reads returned
 * unpublished changes, so the answer must never reach a shared cache (#3619).
 */
export const searchCacheControl = (preview: boolean): string =>
  preview
    ? "private, no-store"
    : "public, s-maxage=60, stale-while-revalidate=300";

/**
 * The ranked results for `query` across the requested content types (all of
 * them without `type`). `readPlayers` is the route's cached player list.
 */
export const loadSearchResults = Effect.fn("loadSearchResults")(function* (
  query: string,
  type: SearchType | undefined,
  readPlayers: Effect.Effect<readonly PlayerVM[], never, SanityService>,
) {
  debugLog(`[Search API] Query: "${query}", Type: ${type || "all"}`);

  // One read per requested type, in this order: `Effect.all` keeps it, so the
  // combined list is the same as when the reads ran one after another.
  const read = <E>(
    label: string,
    search: Effect.Effect<SearchResult[], E, SanityService>,
  ) =>
    Effect.gen(function* () {
      debugLog(`[Search API] Searching ${label}...`);
      const found = yield* search;
      debugLog(`[Search API] Found ${found.length} ${label}`);
      return found;
    });

  const reads = [
    ...(!type || type === "article"
      ? [read("articles", searchArticles(query))]
      : []),
    ...(!type || type === "player"
      ? [read("players", searchPlayers(query, readPlayers))]
      : []),
    ...(!type || type === "staff" ? [read("staff", searchStaff(query))] : []),
    ...(!type || type === "team" ? [read("teams", searchTeams(query))] : []),
  ];
  // If two reads fail, the first failure in time fails the search (the others
  // are interrupted); the route answers the same 500 either way.
  const results = (yield* Effect.all(reads, {
    concurrency: "unbounded",
  })).flat();

  debugLog(`[Search API] Total results: ${results.length}`);

  const sorted = rankResults(results, query);
  debugLog(`[Search API] Returning ${sorted.length} sorted results`);
  return sorted;
});

/**
 * What `GET` answers when the search failed: a generic 500, the detail only in
 * the server log. Next's own control flow (a dynamic-usage bailout) is not a
 * search failure and leaves untouched.
 */
export const searchFailureResponse = (error: unknown): NextResponse => {
  unstable_rethrow(error);
  console.error("[Search API] Error:", error);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
};
