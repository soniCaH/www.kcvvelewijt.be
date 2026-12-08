/**
 * #3467: the kickoff stampede, against the REAL KV + Durable Object gate.
 *
 * Right after a listed kickoff the `matches:next` key is stale and every
 * concurrent reader used to take a blocking refresh — N foreground PSD
 * fan-outs queued behind the 5/s gate. Now a stale read is served at once
 * (minus the kicked-off match) and exactly one single-flight background
 * refresh runs.
 */
import { env } from "cloudflare:test";
import { describe, it, expect } from "vitest";
import { Effect, Layer } from "effect";
import { HttpServer } from "effect/http";
import { HttpApiTest } from "effect/http-api";
import { PsdApi, type Match } from "@kcvv/api-contract";
import { CACHE_VERSION, MatchesHandlers } from "../matches";
import { KvCacheService, TypedKvCacheService } from "../../cache/kv-cache";
import { PsdGateService } from "../../psd/gate";
import { PsdService, type PsdServiceInterface } from "../../psd/service";
import { BackgroundRunnerService } from "../../psd/background";
import { makeTestEnvLayer } from "../../test-helpers/env-layer";
import { wireDate } from "../../test-helpers/wire-date";

const HOUR = 60 * 60 * 1000;

// The real clock, not a `TestClock`: the real KV and the real gate run on real
// time (the gate makes followers wait, KV sets its own expiry).

const match = (id: number, offsetMs: number): Match => ({
  id,
  date: wireDate(Date.now() + offsetMs),
  time: "15:00",
  home_team: { id: 123, name: "KCVV Elewijt" },
  away_team: { id: 456, name: "Opponent FC" },
  status: "scheduled",
  competition: "LEAGUE",
});

const matchesClient = HttpApiTest.groups(PsdApi, ["matches"]);

describe("the next matches: a stale read after a kickoff (workerd)", () => {
  it("50 concurrent stale reads: 0 blocking fan-outs, exactly 1 background refresh", async () => {
    const key = `matches:next:${CACHE_VERSION}`;
    await env.PSD_CACHE.put(
      key,
      JSON.stringify({
        value: [match(1, -HOUR), match(2, HOUR)],
        fetchedAt: Date.now() - 2 * HOUR, // stale: past the 15 min matchday TTL
      }),
    );

    const seen = { fanOuts: 0, readsDone: false, startedBeforeReadsDone: 0 };
    const service = {
      getNextMatches: () =>
        Effect.gen(function* () {
          seen.fanOuts++;
          if (!seen.readsDone) seen.startedBeforeReadsDone++;
          yield* Effect.sleep("50 millis");
          return [match(2, HOUR)];
        }),
    } as unknown as PsdServiceInterface;

    // Each refresh runs on its own, with no services around it: the group
    // holds the ones it needs.
    const detached: Promise<void>[] = [];
    const runner = Layer.succeed(BackgroundRunnerService, {
      fork: (_label, effect) =>
        Effect.sync(() => {
          detached.push(
            Effect.runPromise(effect as Effect.Effect<void, unknown>),
          );
        }),
    });

    // The real KV and the real Durable Object gate; a request builds its own
    // group, as the worker does.
    const layer = () =>
      MatchesHandlers.pipe(
        Layer.provideMerge(
          Layer.mergeAll(
            Layer.succeed(PsdService, service),
            TypedKvCacheService.layerWithoutDependencies,
          ).pipe(
            Layer.provideMerge(
              Layer.mergeAll(
                KvCacheService.layer,
                PsdGateService.layer,
                runner,
              ),
            ),
            Layer.provideMerge(
              makeTestEnvLayer({
                PSD_CACHE: env.PSD_CACHE,
                PSD_GATE: env.PSD_GATE,
              }),
            ),
          ),
        ),
        Layer.provideMerge(HttpServer.layerServices),
      );

    const read = () =>
      Effect.runPromise(
        Effect.scoped(
          Effect.flatMap(matchesClient, (client) =>
            client.matches.getNextMatches(),
          ),
        ).pipe(Effect.provide(layer())),
      );

    const results = await Promise.all(Array.from({ length: 50 }, read));
    seen.readsDone = true;

    // Every reader is served at once, without the kicked-off match.
    for (const r of results) expect(r.map((m) => m.id)).toEqual([2]);
    // No fan-out started while the readers were still being served.
    expect(seen.startedBeforeReadsDone).toBe(0);

    await Promise.all(detached);
    expect(seen.fanOuts).toBe(1);
  });
});
