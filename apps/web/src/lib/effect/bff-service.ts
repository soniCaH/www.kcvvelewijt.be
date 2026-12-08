import { Context, Effect, Layer, Schema, type Cause } from "effect";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientRequest,
  HttpClientError,
} from "effect/http";
import { HttpApiClient } from "effect/http-api";
import {
  PsdApi,
  type Match,
  type MatchDetail,
  type RankingTable,
  type HttpServiceUnavailable,
  type HttpBadGateway,
  type HttpNotFound,
  type OpponentHistory,
  type PlayerSeasonStats,
  type RelatedItem,
} from "@kcvv/api-contract";
import { guardDeclaredErrorBody } from "@/lib/effect/guard-declared-error-body";
import { bffKeyHeader } from "@/lib/server/bff-key";
import { readBffEnvOrThrow } from "@/lib/env/server";

/**
 * Every HTTP or decode failure of a BFF read (#3944 rule 7). `reason` says
 * what a caller does next, so a page never names Effect's own error tags:
 *
 * - `"permanent"`: a retry cannot help. The response no longer matches this
 *   deploy's contract (a decode failure), or the worker refused our request
 *   (its empty 400).
 * - `"transient"`: the next read may well work. A timeout, a transport
 *   error, a 5xx or 429 from the worker or from PSD behind it, a body that
 *   is not the BFF's own error shape (a stale or misconfigured worker, #2924).
 *
 * A missing resource stays the contract's own `HttpNotFound`: callers read it
 * as "no such thing", not as a failure of the read.
 */
export class BffError extends Schema.TaggedError<BffError>()("BffError", {
  reason: Schema.Literals(["permanent", "transient"]),
  /**
   * The upstream status (502 or 503) of a read the worker or PSD behind it
   * refused. A page that survives a refused read tells it from a timeout or a
   * transport failure by this field.
   */
  upstreamStatus: Schema.optional(Schema.Number),
  /**
   * A short text of what failed, never the original error: its request holds
   * the shared secret (`x-kcvv-bff-key`), which no log or inspection may reach.
   */
  cause: Schema.optional(Schema.String),
}) {
  override get message() {
    return this.cause === undefined
      ? `BFF read failed (${this.reason})`
      : `BFF read failed (${this.reason}): ${this.cause}`;
  }
}

/** What a BFF read can fail with. */
export type BffFailure = BffError | HttpNotFound;

/** What the generated client fails with, before `BffService` maps it. */
type ClientFailure =
  | HttpClientError.HttpClientError
  | Schema.SchemaError
  | Cause.TimeoutError
  | HttpServiceUnavailable
  | HttpBadGateway
  | HttpNotFound;

export interface BffServiceInterface {
  readonly getMatches: (
    teamId: number,
  ) => Effect.Effect<readonly Match[], BffFailure>;
  readonly getNextMatches: () => Effect.Effect<readonly Match[], BffFailure>;
  readonly getMatchesWindow: () => Effect.Effect<readonly Match[], BffFailure>;
  readonly getUpcomingMatches: () => Effect.Effect<
    readonly Match[],
    BffFailure
  >;
  readonly getMatchDetail: (
    matchId: number,
  ) => Effect.Effect<MatchDetail, BffFailure>;
  readonly getRanking: (
    teamId: number,
  ) => Effect.Effect<readonly RankingTable[], BffFailure>;
  readonly getRelated: (
    id: string,
    limit?: number,
  ) => Effect.Effect<readonly RelatedItem[], BffFailure>;
  readonly getOpponentHistory: (
    teamId: number,
    clubId: number,
  ) => Effect.Effect<OpponentHistory, BffFailure>;
  readonly getPlayerStats: (
    memberId: number,
  ) => Effect.Effect<PlayerSeasonStats, BffFailure>;
}

const DEFAULT_TIMEOUT = "30 seconds";

/**
 * One `Effect.all` concurrency for every per-team BFF fan-out (`/kalender`,
 * `/scheurkalender`, `sitemap.ts`, `calendar.ics`). Production Sanity returns
 * 17 teams with a psdId, so this clears the real list in a single wave — the
 * old value of 5 cost four sequential waves per visitor, which only went
 * unnoticed while a TTL sat in front of these reads (#2389, #2441).
 *
 * Deliberately a ceiling rather than `"unbounded"`: the BFF owns rate limiting
 * and single-flight (#2328), so the client does not need to throttle, but a
 * bound keeps an unexpectedly long team list from bursting arbitrarily wide.
 */
export const BFF_FAN_OUT_CONCURRENCY = 20;

/**
 * Sorts a client failure into the service's own two: the contract's
 * `HttpNotFound` passes through; the rest become a `BffError`. Permanent: a
 * decode failure (`SchemaError`), and the worker's empty 400, which means it
 * refused our request. Everything else is transient. A 502 or 503 the worker
 * relays also carries its `upstreamStatus`.
 */
const toBffFailure = (error: ClientFailure): BffFailure => {
  if (error._tag === "HttpNotFound") return error;
  if (error._tag === "HttpServiceUnavailable") {
    return new BffError({
      reason: "transient",
      upstreamStatus: 503,
      cause: `HttpServiceUnavailable: ${error.error}`,
    });
  }
  if (error._tag === "HttpBadGateway") {
    return new BffError({
      reason: "transient",
      upstreamStatus: 502,
      cause: `HttpBadGateway: ${error.error}`,
    });
  }
  const refused =
    HttpClientError.isHttpClientError(error) &&
    error.reason._tag === "StatusCodeError" &&
    error.reason.response.status === 400;
  const permanent = error._tag === "SchemaError" || refused;
  return new BffError({
    reason: permanent ? "permanent" : "transient",
    cause: error.message,
  });
};

/** A read `layerTest` was not given an answer for. */
const noAnswer = (method: string) => () =>
  Effect.die(new Error(`BffService.layerTest: no answer for ${method}`));

/** The timeout and the failure mapping every BFF read shares. */
const read = <A, R>(self: Effect.Effect<A, ClientFailure, R>) =>
  self.pipe(Effect.timeout(DEFAULT_TIMEOUT), Effect.mapError(toBffFailure));

/**
 * This service adds no cache of its own — do not put one back (#2389). The BFF
 * owns freshness (#2326) and rate limiting + single-flight (#2328), so a second
 * TTL here bought nothing and actively froze: `unstable_cache`'s
 * stale-while-revalidate schedules its refresh on the serving instance, which a
 * dynamic route tears down as soon as the response is sent. Under this site's
 * one-visitor-at-a-time traffic that refresh never landed and `/wedstrijd/<id>`
 * served a pre-result payload for 10 h.
 *
 * Route-level ISR (`export const revalidate`) is a separate layer and stays —
 * Vercel drives those regenerations platform-side, so they do converge.
 * `apps/web/src/app/api/calendar.ics/route.ts` still wraps its reads in
 * `unstable_cache`; that one is not covered here.
 */
export class BffService extends Context.Service<
  BffService,
  BffServiceInterface
>()("@kcvv/web/BffService") {
  /** For a test that gives its own `HttpClient`. */
  static readonly layerWithoutDependencies = Layer.effect(
    BffService,
    Effect.gen(function* () {
      // #3485: the worker refuses every caller without the shared secret.
      const { KCVV_API_URL: bffUrl, BFF_SHARED_SECRET: secret } =
        readBffEnvOrThrow();
      const bffKey = bffKeyHeader(secret);
      const client = yield* HttpApiClient.make(PsdApi, {
        baseUrl: bffUrl,
        // #2924: a declared-error-status response whose body isn't this BFF's
        // own error shape (a stale/misconfigured worker) must classify as
        // transient, not decode-fail into a permanent SchemaError. See
        // guard-declared-error-body.ts for the full reasoning.
        transformClient: (client) =>
          guardDeclaredErrorBody(client).pipe(
            HttpClient.mapRequest(HttpClientRequest.setHeaders(bffKey)),
          ),
      });
      return BffService.of({
        getMatches: Effect.fn("BffService.getMatches")((teamId: number) =>
          read(client.matches.getMatchesByTeam({ params: { teamId } })),
        ),
        getNextMatches: Effect.fn("BffService.getNextMatches")(() =>
          read(client.matches.getNextMatches({})),
        ),
        getMatchesWindow: Effect.fn("BffService.getMatchesWindow")(() =>
          read(client.matches.getMatchesWindow({})),
        ),
        getUpcomingMatches: Effect.fn("BffService.getUpcomingMatches")(() =>
          read(client.matches.getUpcomingMatches({})),
        ),
        getMatchDetail: Effect.fn("BffService.getMatchDetail")(
          (matchId: number) =>
            read(client.matches.getMatchDetail({ params: { matchId } })),
        ),
        getRanking: Effect.fn("BffService.getRanking")((teamId: number) =>
          read(client.ranking.getRanking({ params: { teamId } })),
        ),
        getRelated: Effect.fn("BffService.getRelated")(
          (id: string, limit?: number) =>
            read(client.related.getRelated({ query: { id, limit } })),
        ),
        getOpponentHistory: Effect.fn("BffService.getOpponentHistory")(
          (teamId: number, clubId: number) =>
            read(
              client.opponent.getOpponentHistory({
                params: { teamId, clubId },
              }),
            ),
        ),
        getPlayerStats: Effect.fn("BffService.getPlayerStats")(
          (memberId: number) =>
            read(client.matches.getPlayerStats({ params: { memberId } })),
        ),
      });
    }),
  );

  static readonly layer = this.layerWithoutDependencies.pipe(
    Layer.provide(FetchHttpClient.layer),
  );

  /**
   * Answers the reads a test names; a read it does not name dies with a
   * defect that names it, so a test that reads more than it set up fails
   * loudly. A page test fails a read with `new BffError({ reason })`.
   */
  static readonly layerTest = (answers: Partial<BffServiceInterface> = {}) =>
    Layer.succeed(
      BffService,
      BffService.of({
        getMatches: noAnswer("getMatches"),
        getNextMatches: noAnswer("getNextMatches"),
        getMatchesWindow: noAnswer("getMatchesWindow"),
        getUpcomingMatches: noAnswer("getUpcomingMatches"),
        getMatchDetail: noAnswer("getMatchDetail"),
        getRanking: noAnswer("getRanking"),
        getRelated: noAnswer("getRelated"),
        getOpponentHistory: noAnswer("getOpponentHistory"),
        getPlayerStats: noAnswer("getPlayerStats"),
        ...answers,
      }),
    );
}
