import { Effect, Result, Schedule, Schema as S } from "effect";
import {
  HARD_TTL_LONG,
  type DurableKvScoped,
  KvError,
} from "../cache/kv-cache";

// Same shape as sanity-index-sync.ts's UPSERT_RETRY — duplicated rather than
// imported, since sanity-index-sync.ts imports from this module and the
// reverse would be circular. Unifying the two retry schedules belongs to
// #2854 (consolidating this reconciliation shape with psd-sanity-sync's),
// not here.
const MANIFEST_RETRY = Schedule.max([
  Schedule.exponential("100 millis").pipe(Schedule.jittered),
  Schedule.recurs(3),
]);

/**
 * The manifest of ids the search index is believed to hold: a single KV
 * array value, written only by `reconcileManifest` below, which the nightly
 * sweep (`sanity-index-sync.ts`) calls once per run. `writeManifest` is
 * private, so TypeScript refuses any other writer, and lint rule
 * `kcvv/no-write-manifest-outside-sweep` refuses any other caller of
 * `reconcileManifest` (#4161).
 *
 * A sweep alone only ever observes "what matched a query during this sweep
 * window," which misses a document whose entire visible life fits between
 * two sweeps (an article published and unpublished the same day;
 * `unpublishAt` passing fires no webhook of its own, so nothing else would
 * ever record it left). The webhook's upsert path closes that gap — not by
 * writing the manifest array directly, but by dropping a put-only "pending"
 * marker per id (`pendingKey`, below), which the next sweep absorbs into the
 * manifest before diffing and then deletes (#2831, #2856). Two concurrent
 * webhooks for different ids write to two different marker keys, so there
 * is no shared read to race on and no last-write-wins — the lost-update
 * race a read-modify-write manifest update had is gone by construction, not
 * mitigated by retrying (a retry re-reads the same stale cached value and
 * loses the same way).
 *
 * Goes through `KvCacheService`'s `durable` operations (#2873) rather than
 * the SWR-path get/set/delete: those swallow every KV error into the same
 * `null` a genuinely absent key returns, which is indistinguishable from
 * "no manifest yet" — and the caller would then treat that as license to
 * write a fresh manifest, silently forgetting everything the old one
 * tracked on a transient KV blip (#2831). `durable.get` fails instead, so
 * `readManifest` below can fail too, letting the caller skip reconciliation
 * rather than mistake "unreadable" for "empty."
 *
 * Every function below takes an already-`forDataset`-scoped `DurableKvScoped`
 * handle rather than a raw `dataset: string` — see that method's doc comment
 * in `cache/kv-cache.ts` for why. The local-dev KV preview namespace is
 * byte-identical to staging's `PSD_CACHE` namespace (`wrangler.toml`'s
 * `preview_id` vs `[[env.staging.kv_namespaces]].id`), so an unscoped key
 * would have a local `wrangler dev` sweep and staging read and write the
 * exact same manifest.
 *
 * Exported so tests can derive the exact key instead of hard-coding a
 * parallel copy of this string that could silently drift from it.
 */
export const manifestKey = (dataset: string) =>
  `search-index:manifest:${dataset}`;

/**
 * One id's pending-marker key. Put-only — the webhook writes it with no
 * read, so there is nothing to race with a concurrent write to a
 * *different* id's key. Writing the same marker twice (a re-edit of an
 * already-indexed document) is idempotent by construction: same key, same
 * value, no state to corrupt — unlike the old read-modify-write version,
 * nothing here needs an `includes` check to avoid a duplicate.
 */
const pendingKey = (dataset: string, id: string) =>
  `search-index:pending:${dataset}:${id}`;

const pendingKeyPrefix = (dataset: string) =>
  `search-index:pending:${dataset}:`;

export class ManifestError extends S.TaggedError<ManifestError>()(
  "ManifestError",
  {
    message: S.String,
    cause: S.optional(S.Defect()),
  },
) {}

const toManifestError = (e: KvError) =>
  new ManifestError({ message: e.message, cause: e.cause });

// Reuses PSD_CACHE rather than provisioning a dedicated KV namespace for a
// ~200-id list plus a handful of pending markers: no new wrangler.toml
// binding, nothing for a human to create before merge.
// ponytail: revisit only if PSD_CACHE's own eviction policy (built for PSD
// response caching) ever conflicts with a value this manifest expects to
// persist indefinitely — HARD_TTL_LONG (365 days) is refreshed on every
// sweep write, and is also the marker TTL as a safety net if a sweep never
// runs to absorb one.

/**
 * Reads the manifest. An absent key is a genuine first run and resolves to
 * `[]`; a KV error, a non-JSON value, or valid JSON that isn't an array all
 * FAIL rather than resolve to `[]` — those three are "unreadable," not
 * "empty," and the caller must not treat them the same way (#2831).
 */
export const readManifest = (
  kv: DurableKvScoped,
): Effect.Effect<string[], ManifestError> =>
  kv.get(manifestKey(kv.dataset)).pipe(
    Effect.mapError(toManifestError),
    Effect.flatMap((raw) =>
      raw === null
        ? Effect.succeed([] as string[])
        : Effect.try({
            try: (): unknown => JSON.parse(raw),
            catch: (cause) =>
              new ManifestError({
                message: `manifest value is not valid JSON: ${String(cause)}`,
                cause,
              }),
          }).pipe(
            Effect.flatMap((parsed) =>
              Array.isArray(parsed)
                ? Effect.succeed(
                    parsed.filter((id): id is string => typeof id === "string"),
                  )
                : Effect.fail(
                    new ManifestError({
                      message: "manifest value is not a JSON array",
                    }),
                  ),
            ),
          ),
    ),
  );

const writeManifest = (
  kv: DurableKvScoped,
  ids: readonly string[],
): Effect.Effect<void, ManifestError> =>
  kv
    .set(manifestKey(kv.dataset), JSON.stringify(ids), HARD_TTL_LONG)
    .pipe(Effect.mapError(toManifestError));

/**
 * Marks an id as belonging in the manifest — the webhook's upsert path
 * calls this after a successful upsert so a document whose entire visible
 * life fits between two sweeps still gets tracked, and can therefore still
 * be pruned once it drops out.
 *
 * A single put to a per-id key (see `pendingKey` above), not a
 * read-modify-write of the manifest array — see the module docblock for
 * why that closes the concurrent-webhook lost-update race (#2856) rather
 * than just narrowing its window.
 *
 * Retries the put on a transient failure (same backoff as `UPSERT_RETRY`)
 * before giving up. Still never fails the caller even after retries
 * exhaust: this is best-effort bookkeeping riding along on a successful
 * index write, not something a KV blip should turn into a failed webhook
 * response — and the write already moved off that response path via
 * `ctx.waitUntil` (`webhooks/index-handler.ts`). Logged at ERROR once
 * retries are exhausted (not WARN) — by that point it's no longer routine.
 */
export const addToManifest = (
  kv: DurableKvScoped,
  id: string,
): Effect.Effect<void> =>
  kv
    .set(pendingKey(kv.dataset, id), "1", HARD_TTL_LONG)
    .pipe(Effect.mapError(toManifestError))
    .pipe(Effect.retry(MANIFEST_RETRY))
    .pipe(
      Effect.catch((e) =>
        Effect.logError(
          `[index-manifest] giving up on manifest update for ${id} after retries: ${String(e)}`,
        ),
      ),
    );

/**
 * Lists every pending marker for this dataset, absorbed by
 * `reconcileManifest` (below) before the prune diffs — see the module
 * docblock. Paginates via the port's `list`'s `complete`/`cursor` rather
 * than assuming one page; the volume between sweeps is normally tiny, but
 * nothing here should silently drop ids past KV's per-call `list` limit if
 * it ever isn't.
 */
export const listPendingIds = (
  kv: DurableKvScoped,
): Effect.Effect<
  { readonly ids: string[]; readonly keys: string[] },
  ManifestError
> => {
  const prefix = pendingKeyPrefix(kv.dataset);
  const drain = (
    cursor: string | undefined,
    acc: readonly string[],
  ): Effect.Effect<string[], ManifestError> =>
    kv.list({ prefix, cursor }).pipe(
      Effect.mapError(toManifestError),
      Effect.flatMap((page) => {
        const next = [...acc, ...page.keys];
        return page.complete ? Effect.succeed(next) : drain(page.cursor, next);
      }),
    );
  return drain(undefined, []).pipe(
    Effect.map((keys) => ({
      keys,
      ids: keys.map((k) => k.slice(prefix.length)),
    })),
  );
};

/**
 * Deletes the pending-marker keys a sweep just absorbed into the manifest,
 * so they don't accumulate. Best-effort: a failed delete just means the
 * marker gets absorbed again next sweep — a no-op union, not a correctness
 * problem — so failures are logged and swallowed rather than propagated.
 */
const deletePendingKeys = (
  kv: DurableKvScoped,
  keys: readonly string[],
): Effect.Effect<void> =>
  Effect.forEach(
    keys,
    (key) =>
      kv
        .delete(key)
        .pipe(
          Effect.catch((e) =>
            Effect.logWarning(
              `[index-manifest] failed to delete absorbed marker ${key}: ${String(e)}`,
            ),
          ),
        ),
    { concurrency: 5, discard: true },
  );

/**
 * The nightly sweep's whole manifest step, in the order that protects data
 * (#4161): read the manifest → absorb the pending markers → `prune` → write
 * (tracked ∪ current) − confirmed → delete the absorbed markers. The caller
 * gives only the middle step, like `Effect.acquireUseRelease`.
 *
 * - A failed manifest read skips `prune` (no vector is deleted) and leaves
 *   manifest and markers untouched: "unreadable" is not "empty" (#2831).
 * - A failed marker list means "nothing absorbed": `prune` gets the
 *   manifest ids only, and the markers stay for the next sweep.
 * - A failed manifest write fails the call and keeps the markers, so they
 *   are absorbed again next time instead of being lost.
 * - A failed `prune` fails the call before the write: manifest and markers
 *   stay as they were.
 *
 * Markers are absorbed BEFORE `prune`, not just before the write, so a
 * document whose whole life fit between two sweeps is pruned by this sweep.
 *
 * @param prune gets the tracked ids (manifest ∪ markers) and returns the ids
 *   it really deleted; only those leave the manifest.
 */
export const reconcileManifest = <E, R>(
  kv: DurableKvScoped,
  currentIds: readonly string[],
  prune: (
    trackedIds: readonly string[],
  ) => Effect.Effect<readonly string[], E, R>,
): Effect.Effect<void, ManifestError | E, R> =>
  Effect.gen(function* () {
    // These two logs keep the sweep's `[search-sync]` prefix: the reconciliation
    // outcome is found by that log query (docs/agents/api-ops.md).
    const manifestRead = yield* Effect.result(readManifest(kv));
    if (Result.isFailure(manifestRead)) {
      return yield* Effect.logWarning(
        `[search-sync] Skipping reconciliation — manifest read failed, leaving it untouched: ${String(manifestRead.failure)}`,
      );
    }

    const pendingRead = yield* Effect.result(listPendingIds(kv));
    if (Result.isFailure(pendingRead)) {
      yield* Effect.logWarning(
        `[search-sync] Could not list pending markers this sweep, will retry next time: ${String(pendingRead.failure)}`,
      );
    }
    const pending = Result.getOrElse(pendingRead, () => ({
      ids: [] as string[],
      keys: [] as string[],
    }));
    const tracked = [...new Set([...manifestRead.success, ...pending.ids])];

    const confirmed = new Set(yield* prune(tracked));

    const next = [...new Set([...tracked, ...currentIds])].filter(
      (id) => !confirmed.has(id),
    );
    yield* writeManifest(kv, next);

    if (pending.keys.length > 0) yield* deletePendingKeys(kv, pending.keys);
  });
