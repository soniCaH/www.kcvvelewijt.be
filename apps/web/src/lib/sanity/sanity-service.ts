/**
 * The one way the web reads Sanity (#3943 rule 7, #3981). It owns the client,
 * the read token and the preview decision; a repository is a module of plain
 * query functions that require it.
 *
 * The result type of a query comes from Sanity typegen (`SanityQueries` in
 * `sanity.types.ts`), so a caller writes no result type and a test row of the
 * wrong shape fails `type-check`.
 */
import type { ClientReturn } from "@sanity/client";
import { draftMode } from "next/headers";
import { Context, Effect, Layer, Schema } from "effect";
import { makeSanityClients, type SanityClients } from "./client";

/** Next.js Data Cache directives forwarded to `@sanity/client`'s 3rd arg. */
export interface GroqCacheOptions {
  /** Seconds the result is served before the cache revalidates. */
  readonly revalidate?: number;
  /** Cache tags for on-demand `revalidateTag` invalidation. */
  readonly tags?: string[];
}

/** What a query returns: typegen's type for a query it knows, else `unknown`. */
export type QueryResult<Q extends string> = ClientReturn<Q, unknown>;

/**
 * A Sanity read's typed failure. Every call site must resolve it on purpose:
 * `degradeSection` (`lib/effect/degrade.ts`) for a **section** read, or a
 * call-site `Effect.orDie` with a one-line reason for a **subject** read
 * (#2433 rule 2/3), because `runPromise` (`lib/effect/runtime.ts`) refuses an
 * effect whose error channel is not `never`.
 */
export class SanityReadError extends Schema.TaggedError<SanityReadError>()(
  "SanityReadError",
  { cause: Schema.Defect() },
) {
  override get message() {
    return `Sanity fetch failed: ${String(this.cause)}`;
  }

  /**
   * True for a failure a retry can fix: a transport error (no HTTP status), a
   * 5xx, or a 429. False for every other status (an invalid GROQ query, a bad
   * token, an unknown project), which is the code or the config being wrong.
   * `runPromise` only lets a transient failure leave a page out of the build
   * (#3135); a permanent one still fails it.
   */
  get transient(): boolean {
    const status = (this.cause as { statusCode?: unknown } | null)?.statusCode;
    return typeof status !== "number" || status >= 500 || status === 429;
  }
}

/**
 * Preview mode for the current request (#3619): the editor's draft-mode
 * cookie. The one place `draftMode()` is read for a read of data (R127): a
 * route that must keep a preview answer out of a shared cache calls this, not
 * `draftMode()`. Read per call, because it belongs to the request.
 */
export const isPreviewMode = async (): Promise<boolean> =>
  (await draftMode()).isEnabled;

/** `isPreviewMode` inside the typed failure: outside a Next request scope it is a `SanityReadError`. */
export const readPreviewMode: Effect.Effect<boolean, SanityReadError> =
  Effect.tryPromise({
    try: isPreviewMode,
    catch: (cause) => new SanityReadError({ cause }),
  });

export interface SanityServiceInterface {
  /**
   * Runs one GROQ query. In preview mode it reads unpublished changes, with
   * no API CDN and no Next data cache: the cache options are ignored, so a
   * preview never lands in a cache that visitors read.
   */
  readonly query: <const Q extends string>(
    query: Q,
    params?: Record<string, unknown>,
    cache?: GroqCacheOptions,
  ) => Effect.Effect<QueryResult<Q>, SanityReadError>;
}

const make = ({ published, preview }: SanityClients) =>
  SanityService.of({
    query: Effect.fn("SanityService.query")(function* <const Q extends string>(
      query: Q,
      params: Record<string, unknown> = {},
      cache?: GroqCacheOptions,
    ) {
      const isPreview = yield* readPreviewMode;
      return yield* Effect.tryPromise({
        // A tags-only call (`revalidate: undefined`, #3483) sets no lifetime
        // of its own, so the route segment's `revalidate` still applies.
        try: (): Promise<QueryResult<Q>> => {
          if (isPreview) return preview.fetch(query, params);
          if (cache) {
            return published.fetch(query, params, {
              next: { revalidate: cache.revalidate, tags: cache.tags },
            });
          }
          return published.fetch(query, params);
        },
        catch: (cause) => new SanityReadError({ cause }),
      });
    }),
  });

type AnswerHandler<A> = (
  params: Record<string, unknown>,
  cache: GroqCacheOptions | undefined,
) => Effect.Effect<A, SanityReadError>;

/**
 * One answer per query a test expects, typed by Sanity typegen: its rows, or a
 * handler that gets the call's params and cache options (to check them, or to
 * fail the read).
 */
type SanityRows = {
  readonly [Q in keyof SanityQueries]?:
    SanityQueries[Q] | AnswerHandler<SanityQueries[Q]>;
};

export class SanityService extends Context.Service<
  SanityService,
  SanityServiceInterface
>()("@kcvv/web/SanityService") {
  /** The clients are built here, not at import: the env is read once the app runs. */
  static readonly layer = Layer.sync(SanityService, () =>
    make(makeSanityClients()),
  );

  /**
   * Answers each query from `rows`. A query with no answer dies with a defect
   * that names it, so a test that reads more than it set up fails loudly.
   */
  static readonly layerTest = (rows: SanityRows) =>
    Layer.succeed(
      SanityService,
      SanityService.of({
        query: <const Q extends string>(
          query: Q,
          params: Record<string, unknown> = {},
          cache?: GroqCacheOptions,
        ): Effect.Effect<QueryResult<Q>, SanityReadError> => {
          if (!(query in rows)) {
            return Effect.die(
              new Error(`SanityService.layerTest: no answer for ${query}`),
            );
          }
          // `query` is a key of `rows`, so its answer has this query's type.
          const answer = rows[query as keyof SanityRows] as unknown;
          return typeof answer === "function"
            ? (answer as AnswerHandler<QueryResult<Q>>)(params, cache)
            : Effect.succeed(answer as QueryResult<Q>);
        },
      }),
    );
}
