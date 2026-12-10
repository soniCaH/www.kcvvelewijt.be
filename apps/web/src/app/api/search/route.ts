/**
 * Search API Route
 * Handles search queries across multiple content types
 */

import { NextRequest, NextResponse } from "next/server";
import { Effect, Schema as S } from "effect";
import { unstable_cache } from "next/cache";
import { draftMode } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { proxyPostToBff } from "@/lib/server/bff-proxy";
import { runPromise } from "@/lib/effect/runtime";
import { findPlayers } from "@/lib/repositories/player.repository";
import { LexicalSearchResponse } from "@/types/search";
import {
  debugLog,
  loadSearchResults,
  parseSearchRequest,
  searchCacheControl,
} from "./loader";

const encodeSearchResponse = S.encodeSync(LexicalSearchResponse);

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Fetch all players with caching
 * Cached for 5 minutes since player data changes infrequently
 */
const getAllPlayers = unstable_cache(
  async () => {
    const players = await runPromise(
      findPlayers().pipe(
        // Subject read: the player results are this route's entire purpose, and the
        // caller never catches a rejection either, so a failure bubbles to `GET`'s catch (#2864).
        Effect.orDie,
      ),
    );
    debugLog(`[Search API] Fetched ${players.length} players`);
    return players;
  },
  ["all-players"],
  {
    revalidate: 300, // 5 minutes
    tags: ["players"],
  },
);

/**
 * Handle GET /api/search requests and return matching articles, players, staff, and teams.
 *
 * Accepts query parameter `q` (required, at least 2 characters) and optional `type`
 * filter (`"article"`, `"player"`, `"staff"`, or `"team"`). Performs searches across the
 * requested content types, ranks results by a simple relevance heuristic
 * (exact title match, then starts-with, then alphabetical), and returns a JSON
 * payload with the original query, result count, and ordered results.
 *
 * Validation responses:
 * - 400 when `q` is missing, empty, or shorter than 2 characters, or when `type`
 *   is not one of the allowed values.
 * - 500 on internal server error (generic error message returned to the client).
 *
 * @returns A JSON object `{ query: string, count: number, results: SearchResult[] }` on success;
 *          on error returns `{ error: string }` with an appropriate HTTP status.
 */
/**
 * Handle POST /api/search — proxies semantic search to the BFF.
 *
 * Forwards the request body to `KCVV_API_URL/search` and streams the response
 * back to the client. Using a server-side proxy avoids CORS and keeps the BFF
 * URL out of the client bundle.
 */
export const POST = async (request: NextRequest) => {
  return proxyPostToBff(request, "/search");
};

export const GET = async (request: NextRequest) => {
  const parsed = parseSearchRequest(request.nextUrl.searchParams);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  const { query, type } = parsed;

  try {
    const results = await runPromise(
      loadSearchResults(
        query,
        type,
        Effect.promise(() => getAllPlayers()),
      ).pipe(
        // Subject read: the results are this route's entire purpose, so a failure bubbles
        // to the `catch` below (#2864).
        Effect.orDie,
      ),
    );

    // In preview mode the Sanity reads above returned unpublished changes, so
    // the answer must never reach a shared cache (#3619). Errors stay uncached.
    const preview = (await draftMode()).isEnabled;
    return NextResponse.json(
      encodeSearchResponse({
        query,
        count: results.length,
        results,
      }),
      { headers: { "Cache-Control": searchCacheControl(preview) } },
    );
  } catch (error) {
    // Next's own control flow (a dynamic-usage bailout) is not a search failure.
    unstable_rethrow(error);
    // Log full error server-side for debugging
    console.error("[Search API] Error:", error);
    // Return only generic error message to client (no internal details)
    return NextResponse.json(
      {
        error: "Internal server error",
      },
      { status: 500 },
    );
  }
};
