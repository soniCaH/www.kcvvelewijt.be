import { Effect } from "effect";

// Daily KV counters and ceilings, shared by the PSD on-demand budget
// (`kv-cache.ts`) and the AI answer cap (`search/ai-answer.ts`) (#3468).

/** UTC date as `YYYY-MM-DD` — the day key of every daily counter. */
export const utcDay = (d: Date): string => d.toISOString().slice(0, 10);

/** A raw KV counter value as a number: absent or malformed reads as `0`, so a
 * stray "NaN" can never persist and poison every later increment. */
export const parseCount = (raw: string | null): number => {
  const n = Number.parseInt(raw ?? "0", 10);
  return Number.isFinite(n) ? n : 0;
};

/** The two KV calls `oncePerDay` needs; `KvCacheInterface` (`kv-cache.ts`) extends it. Declared
 * here so this file stays a leaf: `kv-cache.ts` imports from it, never the other way (#4163). */
export interface MarkerKv {
  readonly get: (key: string) => Effect.Effect<string | null>;
  readonly set: (
    key: string,
    value: string,
    ttl: number,
  ) => Effect.Effect<void>;
}

/** How long a once-per-day marker lives: two days, so it outlives its day. */
const MARKER_TTL = 60 * 60 * 48;

/** Runs `act` only if `markerKey` (a key carrying the UTC day) is not yet
 * set, writing the marker first. Approximate — KV is not atomic. */
export const oncePerDay = <E, R>(
  cache: MarkerKv,
  markerKey: string,
  act: Effect.Effect<void, E, R>,
): Effect.Effect<void, E, R> =>
  Effect.gen(function* () {
    if ((yield* cache.get(markerKey)) !== null) return;
    yield* cache.set(markerKey, "1", MARKER_TTL);
    yield* act;
  });
