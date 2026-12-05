import {
  Context,
  Effect,
  Layer,
  Option,
  Schema as S,
  type Config,
} from "effect";
import {
  footbalistoLogoCdnUrl,
  logConfigError,
  psdApiRequest,
} from "../config";
import { KvCacheService, TTL } from "../cache/kv-cache";
import { PsdGateService, withFlight } from "./gate";
import { SanityProjection } from "../sanity/projection";
import {
  UpstreamUnavailableError,
  UpstreamClientError,
  UpstreamDecodeError,
  ResourceNotFoundError,
  type BffError,
} from "./errors";
import {
  CompetitionType,
  MatchStatus,
  type Match,
  type MatchDetail,
  type RankingTable,
  type OpponentHistory,
  type PlayerSeasonStats,
} from "@kcvv/api-contract";
import {
  PsdSeason,
  PsdSeasonsSchema,
  PsdMatchListSchema,
  PsdCompetitionsSchema,
  FootbalistoMatchDetailResponse,
  FootbalistoRankingArray,
  FootbalistoRankingEntry,
  PsdGame,
  PsdPlayerGameStatisticsResponse,
} from "./schemas";
import { PsdTeamsSchema } from "./schemas-player-team";
import {
  derivePsdTeamLabel,
  deriveOwnClubId,
  transformPsdGame,
  resolveIsHome,
  hidesScores,
  withoutDetailScores,
  buildCompetitionLabelMap,
  CompetitionLabelMapSchema,
  type CompetitionLabelMap,
  resolveCompetitionType,
  mapGameStatus,
  isSettledMatchStatus,
  transformFootbalistoMatchDetail,
  transformFootbalistoRankingEntry,
  stripPsdName,
  extractId,
  computeOpponentSummary,
  psdGameToMs,
} from "./transforms";
import { resolveVenue } from "./venue";
import { kickoffMs, startOfBrusselsDayMs } from "./wall-clock";

// The club's PSD teams by id: name and competition band (`age`). Cached as one
// KV entry (`psd:teams-by-id`), so a value of the wrong shape is a miss.
const TeamsByIdSchema = S.Record(
  S.String,
  S.Struct({ name: S.String, age: S.String }),
);
type TeamsById = typeof TeamsByIdSchema.Type;
const decodeTeamsById = S.decodeUnknownOption(
  S.fromJsonString(TeamsByIdSchema),
);

const MatchTeamIndexEntrySchema = S.Struct({
  teamId: S.Number,
  competitionType: CompetitionType,
  // Season-list-derived status + score. The list reflects the final result
  // before the `/info` match report catches up, so `getMatchDetail` can
  // backfill a settled result while `/info` is still preview-shaped.
  status: MatchStatus,
  homeScore: S.optional(S.Number),
  awayScore: S.optional(S.Number),
  // Whether the queried team played at home for this fixture (#2491) —
  // `transformPsdGame`'s own `homeTeamId === teamId`, falling back to a
  // derived `ownClubId`, against `game.teamId` normalised to the queried
  // team exactly like every list path normalises it before calling
  // `transformPsdGame` (`game.teamId ?? teamId`/`team.id` in
  // `getTeamMatches`/`getNextMatches`/`getMatchesWindow`) — the same
  // fixture must not read home on `/kalender` and away (or unresolved)
  // on `/wedstrijd/{id}`. The match-detail endpoint has no club context
  // of its own to compute this, so `getMatchDetail` reads it from here.
  // Feeds `resolveVenue` only — deliberately NOT copied onto the
  // `MatchDetail` this index enriches; see the `is_home` comment above
  // `getMatchDetail`'s `Effect.flatMap`.
  isHome: S.optional(S.Boolean),
  // The team's band withholds scores (#3428). Stored with the team id, so
  // the detail gate can never see a team without its band.
  hideScores: S.Boolean,
});
const MatchTeamIndexSchema = S.Record(
  S.String,
  S.mutableKey(MatchTeamIndexEntrySchema),
);
type MatchTeamIndex = typeof MatchTeamIndexSchema.Type;
const decodeMatchTeamIndex = S.decodeUnknownOption(
  S.fromJsonString(MatchTeamIndexSchema),
);

// One decoder per cached schema, built once at module load (#3877).
const decodeSeasons = S.decodeUnknownOption(S.fromJsonString(PsdSeasonsSchema));
const decodeSeason = S.decodeUnknownOption(S.fromJsonString(PsdSeason));
const decodeCompetitionLabels = S.decodeUnknownOption(
  S.fromJsonString(CompetitionLabelMapSchema),
);

// ─── Service definition ────────────────────────────────────────────────────────

export interface PsdServiceInterface {
  readonly getTeamMatches: (
    teamId: number,
  ) => Effect.Effect<readonly Match[], BffError>;
  readonly getNextMatches: () => Effect.Effect<readonly Match[], BffError>;
  readonly getMatchesWindow: () => Effect.Effect<readonly Match[], BffError>;
  readonly getUpcomingMatches: () => Effect.Effect<readonly Match[], BffError>;
  readonly getMatchDetail: (
    matchId: number,
  ) => Effect.Effect<MatchDetail, BffError>;
  readonly getRanking: (
    teamId: number,
  ) => Effect.Effect<readonly RankingTable[], BffError>;
  readonly getOpponentHistory: (
    teamId: number,
    clubId: number,
  ) => Effect.Effect<OpponentHistory, BffError>;
  readonly getPlayerStats: (
    memberId: number,
  ) => Effect.Effect<PlayerSeasonStats, BffError>;
  readonly getCurrentSeasonId: () => Effect.Effect<number, BffError>;
}

export class PsdService extends Context.Service<
  PsdService,
  PsdServiceInterface
>()("PsdService") {}

// A PSD var that cannot be read is an upstream failure the cache can ride out
// by serving stale, not a defect that skips the stale path (#3880). The log
// names the var.
const unavailableOnConfigError = <A>(
  read: Effect.Effect<A, Config.ConfigError>,
): Effect.Effect<A, UpstreamUnavailableError> =>
  read.pipe(
    Effect.tapError(logConfigError),
    Effect.mapError(
      (error) =>
        new UpstreamUnavailableError({
          message: `PSD is not configured: ${error}`,
        }),
    ),
  );

const classifyHttpError = (
  url: string,
  status: number,
  statusText: string,
): BffError => {
  if (status === 404) {
    return new ResourceNotFoundError({
      message: `HTTP 404: ${statusText}`,
      resourceType: "psd-resource",
      resourceId: url,
    });
  }
  if (status === 429 || status >= 500) {
    return new UpstreamUnavailableError({
      message: `HTTP ${status}: ${statusText}`,
      status,
    });
  }
  return new UpstreamClientError({
    message: `HTTP ${status}: ${statusText}`,
    status,
    url,
  });
};

// Reused by both fetchJson branches below so the two error messages stay
// identical whichever path produced the raw JSON value.
const decodeAgainstSchema = <A, I>(
  json: unknown,
  schema: S.Codec<A, I>,
): Effect.Effect<A, UpstreamDecodeError> =>
  S.decodeUnknownEffect(schema)(json).pipe(
    Effect.mapError(
      (cause) =>
        new UpstreamDecodeError({
          message: "Schema validation failed",
          cause,
        }),
    ),
  );

// Opt-in per call site (see `fetchJson`'s `emptyBodyIsNotFound` option): PSD's
// not-found signal on some endpoints — confirmed for match detail — is an
// HTTP 200 with a zero-length body, not a 404 (#2911). Deliberately not a
// global rule: a PSD *list* endpoint could in principle use an empty body to
// mean "no rows" rather than "no such resource", which a blanket rule would
// silently turn into a false 404. Every other endpoint is unaffected.
interface EmptyBodyNotFoundOptions {
  readonly resourceType: string;
  readonly resourceId: string | number;
}

// A PSD call that has not answered by now is hung, not slow (#3489). Without
// it a hung socket holds its caller until the runtime gives up.
const PSD_FETCH_TIMEOUT_MS = 8_000;

// The match-detail team label is optional: past this, the detail ships without it.
const TEAMS_LABEL_TIMEOUT_MS = 3_000;

const fetchJson = <A, I>(
  url: string,
  schema: S.Codec<A, I>,
  headers: Record<string, string>,
  options?: { readonly emptyBodyIsNotFound: EmptyBodyNotFoundOptions },
): Effect.Effect<A, BffError> => {
  return Effect.gen(function* () {
    // One signal for the request AND its body read: the timeout also aborts a
    // body that stalls mid-stream, which must surface as a transient upstream
    // failure (stale-servable), not as a decode error.
    const signal = AbortSignal.timeout(PSD_FETCH_TIMEOUT_MS);
    const bodyError = (message: string, cause: unknown) =>
      signal.aborted
        ? new UpstreamUnavailableError({
            message: `PSD fetch timed out after ${PSD_FETCH_TIMEOUT_MS}ms: ${url}`,
            cause,
          })
        : new UpstreamDecodeError({ message, cause });

    const response = yield* Effect.tryPromise({
      try: () => fetch(url, { headers, signal }),
      catch: (cause) =>
        new UpstreamUnavailableError({
          message: signal.aborted
            ? `PSD fetch timed out after ${PSD_FETCH_TIMEOUT_MS}ms: ${url}`
            : `Failed to fetch ${url}`,
          cause,
        }),
    });

    if (!response.ok) {
      return yield* Effect.fail(
        classifyHttpError(url, response.status, response.statusText),
      );
    }

    if (options?.emptyBodyIsNotFound) {
      // `response.json()` throws the same way on an empty body as on a
      // malformed one — it gives no way to tell "no such resource" apart
      // from "PSD sent something broken". Read the raw text first so the
      // two stay distinguishable.
      const text = yield* Effect.tryPromise({
        try: () => response.text(),
        catch: (cause) => bodyError("Failed to read response body", cause),
      });

      if (text.trim().length === 0) {
        const { resourceType, resourceId } = options.emptyBodyIsNotFound;
        return yield* Effect.fail(
          new ResourceNotFoundError({
            message: `PSD returned an empty body for ${resourceType} ${resourceId}`,
            resourceType,
            resourceId,
          }),
        );
      }

      const json = yield* Effect.try({
        try: () => JSON.parse(text) as unknown,
        catch: (cause) =>
          new UpstreamDecodeError({ message: "Failed to parse JSON", cause }),
      });

      return yield* decodeAgainstSchema(json, schema);
    }

    const json = yield* Effect.tryPromise({
      try: () => response.json(),
      catch: (cause) => bodyError("Failed to parse JSON", cause),
    });

    return yield* decodeAgainstSchema(json, schema);
  });
};

// Identifies the single `ResourceNotFoundError` raised by `getCurrentSeason`
// below when PSD's `/seasons` holds no season spanning today (a gap between
// seasons, or the next one unpublished) — as opposed to every other
// `ResourceNotFound`, e.g. a 404 on the seasons endpoint itself
// (`classifyHttpError`) or an empty body on some other resource
// (`emptyBodyIsNotFound`). Colocated with the raise site so the two field
// values used to tell them apart cannot drift out of sync.
const NO_ACTIVE_SEASON_RESOURCE = {
  resourceType: "season",
  resourceId: "current",
} as const;

const isNoActiveSeasonError = (error: ResourceNotFoundError): boolean =>
  error.resourceType === NO_ACTIVE_SEASON_RESOURCE.resourceType &&
  error.resourceId === NO_ACTIVE_SEASON_RESOURCE.resourceId;

// A fan-out result built while one of its team/season fetches failed (#3489).
// Tagged by identity, not by a field: the value must stay a plain
// `Match[]` / `OpponentHistory` for the contract and the service's callers, and
// the handler reads the tag right after the fetch, before the value is stored.
const partialFanouts = new WeakSet<object>();
export const isPartialFanout = (result: object): boolean =>
  partialFanouts.has(result);
export const markPartial = <T extends object>(
  result: T,
  partial: boolean,
): T => {
  if (partial) partialFanouts.add(result);
  return result;
};

export const PsdServiceLive = Layer.effect(
  PsdService,
  Effect.gen(function* () {
    const cache = yield* KvCacheService;
    const gate = yield* PsdGateService;
    const projection = yield* SanityProjection;

    // Every PSD call passes the global gate first: `acquireToken` blocks until a
    // ≤5/s worldwide token is free (best-effort — proceeds if the gate is down),
    // capping the fan-out below PSD's rate limit. The grant also counts the call (#3490).
    // `path` is relative to PSD_API_BASE_URL. The credentials are read here, per
    // call, ahead of the token: a missing one is a transient upstream failure
    // naming the var, so the SWR cache serves stale instead of dying (#3880).
    const countedFetch = <A, I>(
      path: string,
      schema: S.Codec<A, I>,
      options?: { readonly emptyBodyIsNotFound: EmptyBodyNotFoundOptions },
    ) =>
      unavailableOnConfigError(psdApiRequest).pipe(
        Effect.flatMap(({ baseUrl, headers }) =>
          gate.acquireToken.pipe(
            Effect.andThen(
              fetchJson(`${baseUrl}${path}`, schema, headers, options),
            ),
          ),
        ),
      );

    // A KV value run through `decode`; None when absent or undecodable.
    const readCached = <A>(
      key: string,
      decode: (raw: string) => Option.Option<A>,
    ) =>
      Effect.map(cache.get(key), (raw) =>
        raw === null ? Option.none<A>() : decode(raw),
      );

    // Every season PSD knows. Cached for a day (#3468): every opponent
    // lookup reads the whole list, so uncached it cost one PSD call each.
    const SEASONS_CACHE_KEY = "psd:seasons";
    const getAllSeasons = (): Effect.Effect<readonly PsdSeason[], BffError> =>
      Effect.gen(function* () {
        const cached = yield* readCached(SEASONS_CACHE_KEY, decodeSeasons);
        if (Option.isSome(cached)) return cached.value;
        const seasons = yield* countedFetch("/seasons", PsdSeasonsSchema);
        yield* cache.set(
          SEASONS_CACHE_KEY,
          JSON.stringify(seasons),
          TTL.SEASONS,
        );
        return seasons;
      });

    const getCurrentSeason = (): Effect.Effect<PsdSeason, BffError> =>
      Effect.gen(function* () {
        const cacheKey = "psd:current-season-id";
        const cached = yield* readCached(cacheKey, decodeSeason);
        if (Option.isSome(cached)) return cached.value;

        const seasons = yield* getAllSeasons();
        const now = Date.now();
        const current = seasons.find(
          (s) =>
            new Date(s.start).getTime() <= now &&
            new Date(s.end).getTime() >= now,
        );
        if (!current)
          return yield* Effect.fail(
            new ResourceNotFoundError({
              message: "No active season found",
              ...NO_ACTIVE_SEASON_RESOURCE,
            }),
          );
        yield* cache.set(cacheKey, JSON.stringify(current), 60 * 60 * 24);
        return current;
      });

    // /competitions is the club's competition catalogue — it changes rarely, so
    // cache the derived id→label map for a week. Best-effort: on any failure the
    // map is empty and transforms fall back to the generic competitionType label.
    const COMPETITION_LABELS_CACHE_KEY = "psd:competition-labels";
    const COMPETITION_LABELS_TTL = 60 * 60 * 24 * 7; // 7 days

    const getCompetitionLabels = (): Effect.Effect<
      CompetitionLabelMap,
      never
    > =>
      Effect.gen(function* () {
        const cached = yield* readCached(
          COMPETITION_LABELS_CACHE_KEY,
          decodeCompetitionLabels,
        );
        if (Option.isSome(cached)) return cached.value;
        const map = yield* countedFetch(
          "/competitions",
          PsdCompetitionsSchema,
        ).pipe(
          Effect.map(buildCompetitionLabelMap),
          Effect.catch((e) =>
            Effect.log(
              `getCompetitionLabels: /competitions unavailable, using generic labels: ${String(e)}`,
            ).pipe(Effect.as<CompetitionLabelMap>({})),
          ),
        );
        if (Object.keys(map).length > 0) {
          yield* cache.set(
            COMPETITION_LABELS_CACHE_KEY,
            JSON.stringify(map),
            COMPETITION_LABELS_TTL,
          );
        }
        return map;
      });

    // The club's PSD teams by id — name and competition band (`age`) — for
    // the youth score gate (#3428) on the paths that know only a team id
    // (`getTeamMatches`, `getOpponentHistory`; match detail reads the band
    // from the match-team index entry instead). Bands change
    // once a season, so a day is plenty.
    //
    // NOT best-effort, unlike the labels above: a failed `/teams` fails the
    // read. Failing open here would let a one-off 429 ship a U10 team's scores
    // into a payload the handler then caches for a day (365 on staging); a
    // failed read serves the previous, gated entry stale instead. The gate
    // fails open only for a team PSD gives no band.
    const TEAMS_BY_ID_CACHE_KEY = "psd:teams-by-id";
    const TEAMS_BY_ID_TTL = 60 * 60 * 24; // 1 day

    const teamLabelOf = (team: TeamsById[string] | undefined) =>
      team ? derivePsdTeamLabel(team.name, team.age) : undefined;

    const getTeamsById = (): Effect.Effect<TeamsById, BffError> =>
      Effect.gen(function* () {
        const cached = yield* readCached(
          TEAMS_BY_ID_CACHE_KEY,
          decodeTeamsById,
        );
        if (Option.isSome(cached)) return cached.value;
        const teams = yield* countedFetch("/teams", PsdTeamsSchema);
        const byId: TeamsById = Object.fromEntries(
          teams.map((t) => [String(t.id), { name: t.name, age: t.age }]),
        );
        yield* cache.set(
          TEAMS_BY_ID_CACHE_KEY,
          JSON.stringify(byId),
          TEAMS_BY_ID_TTL,
        );
        return byId;
      });

    const VISIBLE_TEAM_IDS_CACHE_KEY = "sanity:visible-team-ids";
    const VISIBLE_TEAM_IDS_TTL = 60 * 60; // 1 hour

    const getVisibleTeamIds = (): Effect.Effect<string[] | undefined, never> =>
      Effect.gen(function* () {
        const cached = yield* cache.get(VISIBLE_TEAM_IDS_CACHE_KEY);
        if (cached) {
          const parsed = yield* Effect.try({
            try: () => JSON.parse(cached),
            catch: () => null,
          }).pipe(Effect.option);
          if (
            Option.isSome(parsed) &&
            Array.isArray(parsed.value) &&
            parsed.value.every(
              (item) => typeof item === "string" && item.trim().length > 0,
            )
          ) {
            return parsed.value as string[];
          }
        }
        const ids = yield* projection
          .getVisibleTeamPsdIds()
          .pipe(
            Effect.catch((e) =>
              Effect.log(
                `getVisibleTeamIds: Sanity unavailable, skipping visibility filter: ${e.message}`,
              ).pipe(Effect.as(undefined as string[] | undefined)),
            ),
          );
        if (ids === undefined) return undefined;
        yield* cache.set(
          VISIBLE_TEAM_IDS_CACHE_KEY,
          JSON.stringify(ids),
          VISIBLE_TEAM_IDS_TTL,
        );
        return ids;
      });

    // The club-wide fan-outs (getNextMatches, getMatchesWindow,
    // getUpcomingMatches) fetch matches per visible team: Sanity's visible ids
    // first, then the cached team map (#3631) — they need only id, name and
    // age, so a warm map costs no PSD call. A failed `/teams` on a cold map still fails the fan-out.
    const getVisibleTeams = () =>
      Effect.gen(function* () {
        const visiblePsdIds = yield* getVisibleTeamIds();
        const teamsById = yield* getTeamsById();
        const teams = Object.entries(teamsById).map(([id, t]) => ({
          id: Number(id),
          ...t,
        }));
        return visiblePsdIds
          ? teams.filter((t) => visiblePsdIds.includes(String(t.id)))
          : teams;
      });

    // Every visible team's current-season matches whose real kickoff instant
    // passes `keep`, flattened, labelled and sorted by kickoff. A team whose
    // fetch fails is logged and skipped (the list is marked partial); all
    // teams failing fails the call. `label` names the caller in the logs.
    const getSeasonMatchesWhere = (
      label: string,
      keep: (kickoffMs: number) => boolean,
    ) =>
      Effect.gen(function* () {
        const visibleTeams = yield* getVisibleTeams();
        const season = yield* getCurrentSeason();
        const competitionLabels = yield* getCompetitionLabels();

        const teamMatches = yield* Effect.all(
          visibleTeams.map((team) =>
            countedFetch(
              `/games/team/${team.id}/seasons/${season.id}`,
              PsdMatchListSchema,
            ).pipe(
              Effect.flatMap((data) =>
                Effect.gen(function* () {
                  const [games, errors] = yield* Effect.partition(
                    data.content,
                    (item) =>
                      S.decodeUnknownEffect(PsdGame)(item).pipe(
                        Effect.mapError((parseError) => ({
                          id: extractId(item),
                          parseError,
                        })),
                      ),
                  );

                  if (errors.length > 0) {
                    const ids = errors.map((e) => e.id).join(", ");
                    yield* Effect.log(
                      `${label}(${team.id}): filtered ${errors.length} invalid game(s) — IDs: [${ids}]`,
                    );
                  }

                  const ownClubId = deriveOwnClubId(games);
                  return games
                    .filter((m) => keep(psdGameToMs(m)))
                    .map((game) =>
                      transformPsdGame(
                        { ...game, teamId: team.id },
                        {
                          ownClubId,
                          competitionLabels,
                          hideScores: hidesScores(team.age),
                        },
                      ),
                    );
                }),
              ),
              Effect.map((matches) => ({ _tag: "ok" as const, matches })),
              Effect.catch((e) =>
                Effect.log(
                  `${label}: team ${team.id} failed: ${String(e)}`,
                ).pipe(
                  Effect.as({
                    _tag: "failed" as const,
                    matches: [] as Match[],
                  }),
                ),
              ),
            ),
          ),
          { concurrency: 5 },
        );

        const allFailed =
          visibleTeams.length > 0 &&
          teamMatches.every((r) => r._tag === "failed");

        if (allFailed) {
          return yield* Effect.fail(
            new UpstreamUnavailableError({
              message: `${label}: all ${visibleTeams.length} team fetches failed`,
            }),
          );
        }

        // Tag each game with its KCVV team label, then sort by kickoff.
        const matches: Match[] = teamMatches.flatMap((entry, i) => {
          if (entry._tag !== "ok") return [];
          const team = visibleTeams[i]!;
          const teamLabel = derivePsdTeamLabel(team.name, team.age);
          return entry.matches.map((match) => ({
            ...match,
            kcvv_team_label: teamLabel,
          }));
        });
        matches.sort(
          (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
        );
        return markPartial(
          matches,
          teamMatches.some((r) => r._tag === "failed"),
        );
      });

    const fetchRawMatchDetail = (matchId: number) =>
      countedFetch(`/games/${matchId}/info`, FootbalistoMatchDetailResponse, {
        emptyBodyIsNotFound: { resourceType: "match", resourceId: matchId },
      });

    // ─── Match → team/competition index ───────────────────────────────────────
    // The match-detail endpoint (`/games/{id}/info`, queried by match id) carries
    // NEITHER a reliable competition type (it inlines a display string) NOR a team
    // id. Both live only on the per-team season-games endpoint. We build a
    // `matchId → {teamId, competitionType}` index from every team's
    // current-season games and reuse it to enrich `getMatchDetail`.
    //
    // Caching is deliberate (owner-flagged PSD + Workers-KV quota): the build
    // fans out one fetch per team, so the whole index is cached as a SINGLE KV
    // entry with a long TTL. Match→team assignments change at most weekly
    // (new/rescheduled fixtures), and the index is independent of standings
    // freshness (that's `getRanking`'s concern) — so a long TTL costs nothing in
    // live-site accuracy while keeping us far under quota.
    // v2: entries now carry the season-list status + score for the detail
    // backfill. v3: entries now also carry `isHome` (#2491), the same
    // homeTeamId/teamId-then-ownClubId derivation `transformPsdGame` uses,
    // so `getMatchDetail` can source a fixture's venue. v4: v3's `isHome`
    // read the raw, possibly-absent `game.teamId` instead of normalising it
    // to the queried team the way every list path does (`game.teamId ??
    // teamId`/`team.id`) — a review caught the resulting home/away parity
    // gap between `/kalender` and `/wedstrijd/{id}` before it shipped. Bump
    // again so a v3 entry computed with the bug is never read as correct.
    // v5: entries carry `hideScores` (#3428), so the youth score gate on match
    // detail reads the same index that names the team.
    const MATCH_TEAM_INDEX_CACHE_KEY = "psd:match-team-index:v5";
    const MATCH_TEAM_INDEX_TTL = 60 * 60 * 12; // 12h
    // Negative-cache a failed build briefly so a partial upstream outage (e.g.
    // /info ok but the per-team fetches fail) can't trigger a ~20-fetch rebuild
    // on every request, while still recovering within minutes once PSD heals.
    const MATCH_TEAM_INDEX_EMPTY_TTL = 120; // 2m
    // The negative-cache value: "index unknown", distinct from an index that
    // was built and holds no matches.
    const MATCH_TEAM_INDEX_UNKNOWN = "null";

    const buildMatchTeamIndex = (): Effect.Effect<MatchTeamIndex, BffError> =>
      Effect.gen(function* () {
        const teams = yield* countedFetch("/teams", PsdTeamsSchema);
        const season = yield* getCurrentSeason();

        const perTeam = yield* Effect.all(
          teams.map(
            (team) =>
              countedFetch(
                `/games/team/${team.id}/seasons/${season.id}`,
                PsdMatchListSchema,
              ).pipe(Effect.map((data) => ({ team, content: data.content }))),
            // No per-team fallback: one failed team fails the build. A partial
            // index would read that team's matches as "not ours" and show a
            // U6–U13 score on match detail (#3428).
          ),
          { concurrency: 5 },
        );

        const index: MatchTeamIndex = {};
        for (const { team, content } of perTeam) {
          // Decoded up front, not per-item: `isHome`'s ownClubId fallback
          // (mirrors `transformPsdGame`) needs the whole team's season to
          // derive the club id, the same way `getTeamMatches` does.
          const games: PsdGame[] = [];
          for (const item of content) {
            const decoded = S.decodeUnknownOption(PsdGame)(item);
            if (Option.isSome(decoded)) games.push(decoded.value);
          }
          const ownClubId = deriveOwnClubId(games);

          for (const game of games) {
            const key = String(game.id);
            // First write wins — deterministic for the rare KCVV-internal match
            // that appears in two teams' lists (always a friendly → no standings).
            if (index[key]) continue;
            // Normalised exactly like every list path normalises it before
            // calling `transformPsdGame` (`game.teamId ?? teamId`/`team.id`)
            // — PSD's season-games rows can omit `teamId` outright, and an
            // un-normalised `undefined` here silently fell through to the
            // `ownClubId` branch while the list paths never would have.
            const queriedTeamId = game.teamId ?? team.id;
            const isHome = resolveIsHome(
              game.homeTeamId,
              queriedTeamId,
              game.homeClub.id,
              ownClubId,
            );
            index[key] = {
              teamId: team.id,
              competitionType: resolveCompetitionType(game.competitionType),
              status: mapGameStatus(
                game.status,
                game.goalsHomeTeam,
                game.goalsAwayTeam,
                game.cancelled,
              ),
              homeScore: game.goalsHomeTeam ?? undefined,
              awayScore: game.goalsAwayTeam ?? undefined,
              isHome,
              hideScores: hidesScores(team.age),
            };
          }
        }
        return index;
      });

    // The cached index: `Some(undefined)` = known-unknown (a recent build
    // failed), `None` = nothing usable cached.
    const readCachedIndex = (): Effect.Effect<
      Option.Option<MatchTeamIndex | undefined>
    > =>
      Effect.gen(function* () {
        const cached = yield* cache.get(MATCH_TEAM_INDEX_CACHE_KEY);
        if (cached === MATCH_TEAM_INDEX_UNKNOWN) return Option.some(undefined);
        if (!cached) return Option.none();
        return decodeMatchTeamIndex(cached);
      });

    // Any build failure (typed error OR defect) yields "unknown", never an
    // empty index: an empty index would read every match as not ours and
    // show youth scores (#3428). Always cached — a built index for 12h, an
    // unknown one only briefly, so we never re-fan-out the full build on every
    // request during an incident yet recover quickly afterwards.
    const buildAndCacheMatchTeamIndex = (): Effect.Effect<
      MatchTeamIndex | undefined
    > =>
      Effect.gen(function* () {
        const built = yield* buildMatchTeamIndex().pipe(
          Effect.catchCause((cause) =>
            Effect.log(
              `getMatchTeamIndex: build failed: ${String(cause)}`,
            ).pipe(Effect.as(undefined)),
          ),
        );
        yield* cache.set(
          MATCH_TEAM_INDEX_CACHE_KEY,
          built ? JSON.stringify(built) : MATCH_TEAM_INDEX_UNKNOWN,
          built ? MATCH_TEAM_INDEX_TTL : MATCH_TEAM_INDEX_EMPTY_TTL,
        );
        return built;
      });

    // `undefined` = index unknown (the build failed): `getMatchDetail` then
    // fails closed rather than guess whether a match is a youth match.
    //
    // Single-flight (#3489), `withFlight`, as in `getOrFetch`'s miss path: one
    // caller builds (~21 PSD calls) while the rest wait and re-read the cache,
    // instead of every concurrent caller on an expired index rebuilding it. A
    // leader that leaves nothing cached (KV write lost, lease reclaimed) hands
    // the next waiter the lead, so the builds serialize and nobody waits forever.
    const MATCH_TEAM_INDEX_FLIGHT_KEY = "flight:match-team-index";
    const getMatchTeamIndex = (): Effect.Effect<
      MatchTeamIndex | undefined,
      never
    > =>
      Effect.gen(function* () {
        const cached = yield* readCachedIndex();
        if (Option.isSome(cached)) return cached.value;
        return yield* withFlight(
          gate,
          MATCH_TEAM_INDEX_FLIGHT_KEY,
          buildAndCacheMatchTeamIndex(),
          readCachedIndex(),
        );
      });

    return {
      getTeamMatches: (teamId: number) =>
        Effect.gen(function* () {
          // "No active season" is not a failed read — PSD's `/seasons` simply
          // holds no season spanning today, which happens in the gap between
          // two seasons and while the next one is unpublished. A team then
          // genuinely has no fixtures, so this answers `[]` and lets the page
          // say so, rather than letting `getCurrentSeason`'s
          // `ResourceNotFoundError` map to `HttpNotFound` and take every
          // `/ploegen/*/wedstrijden` page to an error boundary for the 24h
          // the seasons cache holds (#3041). Only that specific case is
          // absorbed — `isNoActiveSeasonError` re-fails any other
          // `ResourceNotFound` (e.g. PSD 404ing the `/seasons` endpoint
          // itself) unchanged, so `HttpNotFound` on this read still means
          // PSD 404'd the endpoint.
          const season = yield* getCurrentSeason().pipe(
            Effect.catchTag("ResourceNotFound", (error) =>
              isNoActiveSeasonError(error)
                ? Effect.succeed(null)
                : Effect.fail(error),
            ),
          );
          if (season === null) return [];

          const data = yield* countedFetch(
            `/games/team/${teamId}/seasons/${season.id}`,
            PsdMatchListSchema,
          );

          const [games, errors] = yield* Effect.partition(
            data.content,
            (item) =>
              S.decodeUnknownEffect(PsdGame)(item).pipe(
                Effect.mapError((parseError) => ({
                  id: extractId(item),
                  parseError,
                })),
              ),
          );

          if (errors.length > 0) {
            const ids = errors.map((e) => e.id).join(", ");
            yield* Effect.log(
              `getTeamMatches(${teamId}): filtered ${errors.length} invalid game(s) — IDs: [${ids}]`,
            );
          }

          const ownClubId = deriveOwnClubId(games);
          const [competitionLabels, teams] = yield* Effect.all(
            [getCompetitionLabels(), getTeamsById()],
            { concurrency: "unbounded" },
          );
          const team = teams[String(teamId)];
          const hideScores = hidesScores(team?.age);
          const kcvvTeamLabel = teamLabelOf(team);
          return games.map((game) => ({
            ...transformPsdGame(
              { ...game, teamId: game.teamId ?? teamId },
              { ownClubId, competitionLabels, hideScores },
            ),
            kcvv_team_label: kcvvTeamLabel,
          }));
        }),

      getNextMatches: () =>
        Effect.gen(function* () {
          const visibleTeams = yield* getVisibleTeams();
          const season = yield* getCurrentSeason();
          const competitionLabels = yield* getCompetitionLabels();
          const now = Date.now();

          const teamNextMatches = yield* Effect.all(
            visibleTeams.map((team) =>
              countedFetch(
                `/games/team/${team.id}/seasons/${season.id}`,
                PsdMatchListSchema,
              ).pipe(
                Effect.flatMap((data) =>
                  Effect.gen(function* () {
                    const [games, errors] = yield* Effect.partition(
                      data.content,
                      (item) =>
                        S.decodeUnknownEffect(PsdGame)(item).pipe(
                          Effect.mapError((parseError) => ({
                            id: extractId(item),
                            parseError,
                          })),
                        ),
                    );

                    if (errors.length > 0) {
                      const ids = errors.map((e) => e.id).join(", ");
                      yield* Effect.log(
                        `getNextMatches(${team.id}): filtered ${errors.length} invalid game(s) — IDs: [${ids}]`,
                      );
                    }

                    const ownClubId = deriveOwnClubId(games);
                    // `[0]` — one fixture per team, never a team's season. The
                    // homepage agenda renders this list uncapped and leans on
                    // that bound (#2405); widening it here needs a cap there.
                    const next = [...games]
                      .filter((m) => psdGameToMs(m) >= now)
                      .sort((a, b) => psdGameToMs(a) - psdGameToMs(b))[0];
                    return next
                      ? transformPsdGame(
                          { ...next, teamId: team.id },
                          {
                            ownClubId,
                            competitionLabels,
                            hideScores: hidesScores(team.age),
                          },
                        )
                      : null;
                  }),
                ),
                Effect.map((match) => ({ _tag: "ok" as const, match })),
                Effect.catch((e) =>
                  Effect.log(
                    `getNextMatches: team ${team.id} failed: ${String(e)}`,
                  ).pipe(Effect.as({ _tag: "failed" as const, match: null })),
                ),
              ),
            ),
            { concurrency: 5 },
          );

          const allFailed =
            visibleTeams.length > 0 &&
            teamNextMatches.every((r) => r._tag === "failed");

          if (allFailed) {
            return yield* Effect.fail(
              new UpstreamUnavailableError({
                message: `getNextMatches: all ${visibleTeams.length} team fetches failed`,
              }),
            );
          }

          // Pair each result with its team so we can derive the label
          const matches: Match[] = teamNextMatches.flatMap((entry, i) => {
            if (entry._tag !== "ok" || !entry.match) return [];
            const team = visibleTeams[i]!;
            return [
              {
                ...entry.match,
                kcvv_team_label: derivePsdTeamLabel(team.name, team.age),
              },
            ];
          });
          return markPartial(
            matches,
            teamNextMatches.some((r) => r._tag === "failed"),
          );
        }),

      // Window: [start of today (Brussels), now + 7 days], both as real
      // instants — the same space psdGameToMs returns (#3491). A match that
      // already kicked off earlier today still qualifies — the key
      // difference from getNextMatches, which drops it once
      // psdGameToMs(m) < now. The 7-day upper bound covers pre-game posts.
      getMatchesWindow: () =>
        Effect.suspend(() => {
          const now = Date.now();
          const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
          const startOfTodayMs = startOfBrusselsDayMs(now);
          const windowEndMs = now + SEVEN_DAYS_MS;
          return getSeasonMatchesWhere(
            "getMatchesWindow",
            (ms) => ms >= startOfTodayMs && ms <= windowEndMs,
          );
        }),

      // From the start of today (Brussels) to the end of the season: the
      // season list ends there, so there is no upper bound (#3920).
      getUpcomingMatches: () =>
        Effect.suspend(() => {
          const startOfTodayMs = startOfBrusselsDayMs(Date.now());
          return getSeasonMatchesWhere(
            "getUpcomingMatches",
            (ms) => ms >= startOfTodayMs,
          );
        }),

      getMatchDetail: (matchId: number) =>
        fetchRawMatchDetail(matchId).pipe(
          Effect.map(transformFootbalistoMatchDetail),
          // Enrich with the team id and structured competition type that
          // `/games/{id}/info` cannot provide (see the match-team index
          // above). Strictly additive: an index miss/failure leaves the
          // detail exactly as transformed.
          //
          // `is_home` is read from the index (#2491) but deliberately NOT
          // written onto the returned `MatchDetail` — see the review that
          // caught this on the first pass. `page.tsx`'s `kcvvSide` (and so
          // `enrichLineupWithKeeperFlag`'s Sanity-vs-jersey-#1 choice) and
          // `toHeroMatchData`'s crest side are both keyed off
          // `match.is_home`, and on `main` it is always absent for a
          // `MatchDetail` — every detail-page reader falls back to its own
          // id-based or jersey-#1 logic. Exposing a newly-resolved value
          // here would silently switch a KCVV keeper missing from Sanity's
          // keeper set from "marked via jersey #1" to "not marked at all".
          // A venue ticket must not change who gets a keeper badge, so
          // `is_home` stays an internal input to `resolveVenue` below, and
          // this app-facing field is left exactly as `transformFootbalisto-
          // MatchDetail` set it (always absent).
          Effect.flatMap((detail) =>
            getMatchTeamIndex().pipe(
              Effect.flatMap((index) =>
                // Index unknown: fail closed, so the handler serves the
                // previous (gated) entry stale instead of caching a youth
                // score for days (#3428).
                index
                  ? Effect.succeed(index)
                  : Effect.fail(
                      new UpstreamUnavailableError({
                        message: "match-team index unavailable",
                      }),
                    ),
              ),
              Effect.zip(
                // Best-effort: a failed or slow `/teams` read drops only the
                // label (#3705). The cap keeps it from eating the detail's
                // miss budget (`MISS_FETCH_TIMEOUT_MS`).
                getTeamsById().pipe(
                  Effect.timeout(TEAMS_LABEL_TIMEOUT_MS),
                  Effect.option,
                ),
                { concurrent: true },
              ),
              Effect.map(([index, teamsRead]) => {
                const teams = Option.getOrElse(
                  teamsRead,
                  (): TeamsById => ({}),
                );
                const entry = index[String(matchId)];
                // No index entry → no team → no band: the score shows. The
                // index holds this season only, so a U6–U13 match from an
                // earlier season, or one added since the last 12h build, still
                // shows its score here. Known gap (#3428): `/info` names no
                // KCVV team, and the side ids it carries share no id space we
                // can trust against ours.
                if (!entry) return detail;
                // The season-games list is authoritative for status + score and
                // reflects the outcome before `/info` catches up (PSD fills
                // goals/lineups a while after full-time). When the list already
                // has any outcome — a result, but also stopped / postponed /
                // cancelled — while `/info` is still preview-shaped (null goals
                // → "scheduled"), backfill status + score forward so the page
                // stops showing a preview for a match that already happened.
                // A settled result also overrides a non-settled `/info` (a
                // stopped match later ruled a forfeit). Never downgrade a result
                // `/info` already reports. Stopped / postponed / cancelled can
                // be undone (the match is put back on the calendar under the
                // same id) and the index may be 12h stale, so those only win
                // once kickoff has passed.
                //
                // Best-effort: this reads the match-team index, cached up to 12h
                // (MATCH_TEAM_INDEX_TTL) since team assignments change weekly. So
                // the backfill fires only once the index has itself refreshed to
                // the settled result — the immediate post-full-time window is not
                // guaranteed. The reliable cure for that window is `/info` itself
                // settling (a few hours later), which the report-pending TTL in
                // `matchDetailTtl` keeps re-checking rather than pinning stale.
                const backfill =
                  (isSettledMatchStatus(entry.status) &&
                    !isSettledMatchStatus(detail.status)) ||
                  (entry.status !== "scheduled" &&
                    detail.status === "scheduled" &&
                    kickoffMs(detail.date) < Date.now());

                const team = teams[String(entry.teamId)];
                const enriched = {
                  ...detail,
                  kcvv_team_id: entry.teamId,
                  kcvv_team_label: teamLabelOf(team),
                  competitionType: entry.competitionType,
                  ...(backfill
                    ? {
                        status: entry.status,
                        home_team: {
                          ...detail.home_team,
                          score: entry.homeScore ?? detail.home_team.score,
                        },
                        away_team: {
                          ...detail.away_team,
                          score: entry.awayScore ?? detail.away_team.score,
                        },
                      }
                    : {}),
                };

                // Venue (#2491): computed here, not in the transform — the
                // detail transform has no club context of its own, and
                // `entry.isHome` only becomes known once the index above
                // resolves it. Reads the (possibly backfilled) status/scores,
                // so a tournament fixture that just settled claims the venue
                // the same request it gets its scoreline. `entry.isHome`
                // feeds only this call, never `enriched.is_home` — see the
                // comment above `Effect.flatMap`.
                const withVenue = {
                  ...enriched,
                  venue: resolveVenue(entry.isHome, {
                    isPlaceholder: enriched.is_placeholder,
                    competitionType: enriched.competitionType,
                    status: enriched.status,
                    homeScore: enriched.home_team.score,
                    awayScore: enriched.away_team.score,
                  }),
                };
                // Last, after the backfill and the venue have read the real
                // score (#3428). A failed `/teams` read is partial, so the
                // missing label heals in minutes, not at the full TTL.
                return markPartial(
                  entry.hideScores ? withoutDetailScores(withVenue) : withVenue,
                  Option.isNone(teamsRead),
                );
              }),
            ),
          ),
        ),

      getRanking: (teamId: number) =>
        Effect.gen(function* () {
          // Read before the PSD call, so a missing value cannot spend the
          // daily call budget on every request.
          const logoCdnUrl = yield* unavailableOnConfigError(
            footbalistoLogoCdnUrl,
          );
          const competitions = yield* countedFetch(
            `/teams/${teamId}/ranking`,
            FootbalistoRankingArray,
          );

          // Every OFFICIAL table with rows, in feed order — never one picked
          // arbitrarily (#2589). CUP and FRIENDLY are dropped deliberately:
          // the A-team carries two of each, and a cup table is worthless once
          // the league starts. That cup run stays visible in `#wedstrijden`.
          // `resolveCompetitionType` owns the PSD type → league/cup/friendly
          // mapping, including `LEAGUE` as a forward-compat synonym for
          // `OFFICIAL`. Comparing the raw string here instead would drop that
          // synonym, and the day PSD switches strings the whole klassement
          // would go empty club-wide rather than degrade.
          const official = competitions.filter(
            (c) => c.teams.length > 0 && resolveCompetitionType(c) === "league",
          );

          const tables: RankingTable[] = [];

          for (const competition of official) {
            const [entries, errors] = yield* Effect.partition(
              competition.teams,
              (item) =>
                S.decodeUnknownEffect(FootbalistoRankingEntry)(item).pipe(
                  Effect.mapError((parseError) => ({
                    id: extractId(item),
                    parseError,
                  })),
                ),
            );

            if (errors.length > 0) {
              const ids = errors.map((e) => e.id).join(", ");
              yield* Effect.log(
                `getRanking(${teamId}): competition ${competition.id} — filtered ${errors.length} invalid ranking entry(ies) — IDs: [${ids}]`,
              );
            }

            if (entries.length === 0) continue;

            tables.push({
              competition_id: competition.id,
              competition_name: stripPsdName(competition.name),
              entries: entries.map((e) =>
                transformFootbalistoRankingEntry(e, logoCdnUrl),
              ),
            });
          }

          return tables;
        }),

      getOpponentHistory: (teamId: number, clubId: number) =>
        Effect.gen(function* () {
          // All available seasons (not just current), plus the labels and the
          // team's band, read together.
          const [allSeasons, competitionLabels, teams] = yield* Effect.all(
            [getAllSeasons(), getCompetitionLabels(), getTeamsById()],
            { concurrency: "unbounded" },
          );
          // One team, every season: its current band gates every season's
          // scores (PSD keeps a team id on one band across seasons).
          const team = teams[String(teamId)];
          const hideScores = hidesScores(team?.age);

          // Fetch matches for every season in parallel, skipping failed seasons
          const seasonResults = yield* Effect.all(
            allSeasons.map((season) =>
              countedFetch(
                `/games/team/${teamId}/seasons/${season.id}`,
                PsdMatchListSchema,
              ).pipe(
                Effect.flatMap((data) =>
                  Effect.gen(function* () {
                    const [games, errors] = yield* Effect.partition(
                      data.content,
                      (item) =>
                        S.decodeUnknownEffect(PsdGame)(item).pipe(
                          Effect.mapError((parseError) => ({
                            id: extractId(item),
                            parseError,
                          })),
                        ),
                    );
                    if (errors.length > 0) {
                      const ids = errors.map((e) => e.id).join(", ");
                      yield* Effect.log(
                        `getOpponentHistory(${teamId}): season ${season.id}: filtered ${errors.length} invalid game(s) — IDs: [${ids}]`,
                      );
                    }
                    const ownClubId = deriveOwnClubId(games);
                    return games.map((g) => {
                      // Secondary `ownClubId` fallback (#2491 review): when
                      // `deriveOwnClubId` can't resolve (fewer than 2 games
                      // this season), the caller-supplied `clubId` — the
                      // opponent this whole call is about — still pins the
                      // *other* side of THIS game as our own club, exactly
                      // (never a season-wide guess). Feeding it into
                      // `transformPsdGame` here, rather than patching
                      // `is_home` on its output afterward, is what keeps
                      // `is_home` and `venue` from disagreeing — the two
                      // were computed from different `isHome` values before
                      // this fix, so a fixture could ship `is_home: true`
                      // with no venue.
                      const perGameOwnClubId =
                        ownClubId ??
                        (g.homeClub.id === clubId
                          ? g.awayClub.id
                          : g.homeClub.id);
                      return transformPsdGame(
                        { ...g, teamId },
                        {
                          ownClubId: perGameOwnClubId,
                          competitionLabels,
                          hideScores,
                        },
                      );
                    });
                  }),
                ),
                Effect.map((matches) => ({ _tag: "ok" as const, matches })),
                Effect.catch((e) =>
                  Effect.log(
                    `getOpponentHistory: season ${season.id} failed: ${String(e)}`,
                  ).pipe(
                    Effect.as({
                      _tag: "failed" as const,
                      matches: [] as Match[],
                    }),
                  ),
                ),
              ),
            ),
            { concurrency: 5 },
          );

          // Flatten and filter by opponent club ID
          const allMatches = seasonResults.flatMap((r) => r.matches);
          const opponentMatches = allMatches.filter(
            (m) => m.home_team.id === clubId || m.away_team.id === clubId,
          );

          const hasFailed = seasonResults.some((r) => r._tag === "failed");
          if (opponentMatches.length === 0) {
            if (!hasFailed) {
              return yield* Effect.fail(
                new ResourceNotFoundError({
                  message: `No matches found against club ${clubId} for team ${teamId}`,
                  resourceType: "opponent-history",
                  resourceId: String(clubId),
                }),
              );
            }
            // Some seasons failed — can't determine definitively; propagate as upstream error
            return yield* Effect.fail(
              new UpstreamUnavailableError({
                status: 503,
                message: `Partial season fetch failure for team ${teamId}; cannot determine opponent history for club ${clubId}`,
              }),
            );
          }

          const kcvvTeamLabel = teamLabelOf(team);

          // Enrich matches: kcvv_team_label from team metadata (mirrors
          // getNextMatches). `is_home`'s clubId-based safety net now runs
          // *before* `transformPsdGame` (see `perGameOwnClubId` above) so it
          // can't disagree with the `venue` that same call already resolved
          // — a post-hoc override here previously could (#2491 review).
          const enrichedMatches = opponentMatches.map((m) => ({
            ...m,
            kcvv_team_label: kcvvTeamLabel,
          }));

          const summary = computeOpponentSummary(enrichedMatches);

          // Sort descending by date (most recent first)
          const sortedMatches = [...enrichedMatches].sort(
            (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
          );

          // Derive opponent info from the most recent match (newest logo/name)
          const mostRecentMatch = sortedMatches[0]!;
          const opponentClub =
            mostRecentMatch.home_team.id === clubId
              ? mostRecentMatch.home_team
              : mostRecentMatch.away_team;

          return markPartial(
            {
              opponent: {
                id: opponentClub.id,
                name: opponentClub.name,
                logo: opponentClub.logo,
              },
              summary,
              matches: sortedMatches,
            },
            hasFailed,
          );
        }),

      getPlayerStats: (memberId: number) =>
        Effect.gen(function* () {
          const season = yield* getCurrentSeason();
          const formatDate = (iso: string): string => {
            const d = new Date(iso);
            const dd = String(d.getUTCDate()).padStart(2, "0");
            const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
            const yyyy = String(d.getUTCFullYear());
            return `${dd}${mm}${yyyy}`;
          };
          const dateFrom = formatDate(season.start);
          const dateTo = formatDate(season.end);

          const response = yield* countedFetch(
            `/statistics/player/${memberId}/from/${dateFrom}/to/${dateTo}`,
            PsdPlayerGameStatisticsResponse,
            // An unknown member id must end cached, not refetched (#3468).
            {
              emptyBodyIsNotFound: {
                resourceType: "player-stats",
                resourceId: memberId,
              },
            },
          );

          return {
            memberId,
            teams: response.playerStatistics.map((ps) => ({
              team: ps.team ?? "Unknown",
              gamesPlayed: ps.gamesPlayed,
              gamesWon: ps.gamesWon,
              gamesEqual: ps.gamesEqual,
              gamesLost: ps.gamesLost,
              goals: ps.goals,
              assists: ps.assists,
              yellowCards: ps.yellowCards,
              redCards: ps.redCards,
              minutes: ps.minutes,
            })),
          };
        }),

      getCurrentSeasonId: () =>
        getCurrentSeason().pipe(Effect.map((s) => s.id)),
    };
  }),
);
