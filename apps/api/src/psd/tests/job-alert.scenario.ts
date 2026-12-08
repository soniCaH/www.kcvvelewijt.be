/**
 * The scheduled-job failure signal's tests, run on Node (`job-alert.test.ts`)
 * and in real workerd (`job-alert.workerd.test.ts`): the real report over a
 * fake KV and a fake Slack (#3987).
 */
import { describe, it, expect } from "vitest";
import { Effect, Layer, Schema as S } from "effect";
import {
  decideJobAlert,
  reportScheduledJobOutcome,
  jobAlertKey,
  JOB_ALERT_STATE_TTL,
  type JobAlertState,
} from "../job-alert";
import { KvCacheService, type KvCacheInterface } from "../../cache/kv-cache";
import { noopDurableKv } from "../../test-helpers/kv-cache-mock";
import { makeTestEnvLayer } from "../../test-helpers/env-layer";
import { fakeSlack } from "../../test-helpers/fake-slack";

const makeCacheDouble = () => {
  const store = new Map<string, string>();
  const cache: KvCacheInterface = {
    get: (key) => Effect.sync(() => store.get(key) ?? null),
    set: (key, value) =>
      Effect.sync(() => {
        store.set(key, value);
      }),
    delete: (key) =>
      Effect.sync(() => {
        store.delete(key);
      }),
    durable: noopDurableKv,
  };
  return { cache, store };
};

const decodeJobAlertState = S.decodeUnknownSync(
  S.fromJsonString(
    S.Struct({ consecutiveFailures: S.Number, announced: S.Boolean }),
  ),
);

/** Read back the persisted state the way `reportScheduledJobOutcome` writes it. */
const readState = (
  store: Map<string, string>,
  job: string,
): JobAlertState | undefined => {
  const raw = store.get(jobAlertKey(job));
  return raw === undefined ? undefined : decodeJobAlertState(raw);
};

const run = (
  job: string,
  outcome: Parameters<typeof reportScheduledJobOutcome>[1],
  cache: KvCacheInterface,
  slack: ReturnType<typeof fakeSlack>,
  webhookUrl?: string,
) => {
  return Effect.runPromise(
    reportScheduledJobOutcome(job, outcome).pipe(
      Effect.provide(
        Layer.mergeAll(
          Layer.succeed(KvCacheService, cache),
          slack.layer,
          makeTestEnvLayer({ SLACK_ALERT_WEBHOOK_URL: webhookUrl }),
        ),
      ),
    ),
  );
};

export const jobAlertScenarios = () => {
  describe("decideJobAlert", () => {
    it("healthy + success: no alert, state unchanged", () => {
      const { next, alert } = decideJobAlert(
        { consecutiveFailures: 0, announced: false },
        true,
      );
      expect(alert).toBeNull();
      expect(next.consecutiveFailures).toBe(0);
    });

    it("healthy + failure: opens with a job-failure alert", () => {
      const { next, alert } = decideJobAlert(
        { consecutiveFailures: 0, announced: false },
        false,
      );
      expect(alert).toEqual({ kind: "job-failure" });
      expect(next.consecutiveFailures).toBe(1);
    });

    it("already failing and announced + failure: debounced — no alert, count still increments", () => {
      const { next, alert } = decideJobAlert(
        { consecutiveFailures: 3, announced: true },
        false,
      );
      expect(alert).toBeNull();
      expect(next.consecutiveFailures).toBe(4);
      expect(next.announced).toBe(true);
    });

    it("already failing but NOT YET announced + failure: alerts again (retry) — this is the fix, not the original bug", () => {
      // A previous failure alert never got a confirmed Slack POST — the streak
      // must keep trying, not silently debounce an outage nobody was told
      // about (#2870 review).
      const { next, alert } = decideJobAlert(
        { consecutiveFailures: 2, announced: false },
        false,
      );
      expect(alert).toEqual({ kind: "job-failure" });
      expect(next.consecutiveFailures).toBe(3);
    });

    it("already failing + success: recovers with a job-recovery alert and resets", () => {
      const { next, alert } = decideJobAlert(
        { consecutiveFailures: 6, announced: true },
        true,
      );
      expect(alert).toEqual({ kind: "job-recovery" });
      expect(next.consecutiveFailures).toBe(0);
    });
  });

  describe("reportScheduledJobOutcome", () => {
    const webhook = "https://hooks.slack.test/abc";
    const failure = { ok: false, error: new Error("PSD 429") } as const;

    it("no-ops (no POST) when SLACK_ALERT_WEBHOOK_URL is absent, even on failure", async () => {
      const slack = fakeSlack();
      const { cache } = makeCacheDouble();

      await run("psd-sanity-sync", failure, cache, slack, undefined);

      expect(slack.posts).toEqual([]);
    });

    it("sends a failure Slack message naming the job and the error on the first failure", async () => {
      const slack = fakeSlack();
      const { cache, store } = makeCacheDouble();

      await run("psd-sanity-sync", failure, cache, slack, webhook);

      expect(slack.posts).toHaveLength(1);
      expect(slack.posts[0]?.url).toBe(webhook);
      expect(slack.posts[0]?.text).toContain("psd-sanity-sync");
      expect(slack.posts[0]?.text).toContain("PSD 429");
      expect(readState(store, "psd-sanity-sync")).toEqual({
        consecutiveFailures: 1,
        announced: true,
      });
    });

    it("seven consecutive nightly failures send fewer than seven Slack pings once the first one is confirmed delivered", async () => {
      const slack = fakeSlack();
      const { cache } = makeCacheDouble();

      for (const _i of Array.from({ length: 7 }, (_, k) => k)) {
        await run("psd-sanity-sync", failure, cache, slack, webhook);
      }

      // Mirrors IncidentTracker's open/recover debounce: exactly one ping, on
      // the first failure — the remaining six are the same ongoing incident.
      expect(slack.posts).toHaveLength(1);
    });

    it("a dropped Slack POST on the first failure retries on the very next failure instead of debouncing forever", async () => {
      // The first POST gets a 500, every later one lands.
      const slack = fakeSlack((n) =>
        n === 0 ? new Response("error", { status: 500 }) : new Response("ok"),
      );
      const { cache, store } = makeCacheDouble();

      // Night 1: webhook 500s — the outage is NOT yet announced.
      await run("psd-sanity-sync", failure, cache, slack, webhook);
      expect(slack.posts).toHaveLength(1);
      expect(readState(store, "psd-sanity-sync")).toEqual({
        consecutiveFailures: 1,
        announced: false,
      });

      // Night 2: still failing, still not announced → retries, this time it lands.
      await run("psd-sanity-sync", failure, cache, slack, webhook);
      expect(slack.posts).toHaveLength(2);
      expect(readState(store, "psd-sanity-sync")).toEqual({
        consecutiveFailures: 2,
        announced: true,
      });

      // Night 3: now announced → debounced, no third POST.
      await run("psd-sanity-sync", failure, cache, slack, webhook);
      expect(slack.posts).toHaveLength(2);
    });

    it("a success after failures sends a recovery message and resets the counter", async () => {
      const slack = fakeSlack();
      const { cache, store } = makeCacheDouble();

      for (const _i of Array.from({ length: 3 }, (_, k) => k)) {
        await run("psd-sanity-sync", failure, cache, slack, webhook);
      }
      // Only the first failure announced; the recovery is the second POST.
      expect(slack.posts).toHaveLength(1);

      await run("psd-sanity-sync", { ok: true }, cache, slack, webhook);

      expect(slack.posts).toHaveLength(2);
      expect(slack.posts[1]?.url).toBe(webhook);
      expect(slack.posts[1]?.text).toContain("recovered");
      expect(slack.posts[1]?.text).toContain("3");
      expect(store.has(jobAlertKey("psd-sanity-sync"))).toBe(false);
    });

    it("a dropped recovery POST still resets the streak (best-effort, unlike the failure alert)", async () => {
      // The failure alert lands, the recovery drops.
      const slack = fakeSlack((n) =>
        n === 0 ? new Response("ok") : new Response("error", { status: 500 }),
      );
      const { cache, store } = makeCacheDouble();

      await run("psd-sanity-sync", failure, cache, slack, webhook);
      await run("psd-sanity-sync", { ok: true }, cache, slack, webhook);

      expect(slack.posts).toHaveLength(2);
      // Reset regardless of delivery — a future failure starts a fresh streak.
      expect(store.has(jobAlertKey("psd-sanity-sync"))).toBe(false);
    });

    it("a success while already healthy sends nothing", async () => {
      const slack = fakeSlack();
      const { cache } = makeCacheDouble();

      await run("psd-sanity-sync", { ok: true }, cache, slack, webhook);

      expect(slack.posts).toEqual([]);
    });

    it("tracks each job's streak independently", async () => {
      const slack = fakeSlack();
      const { cache, store } = makeCacheDouble();

      await run(
        "psd-sanity-sync",
        { ok: false, error: new Error("x") },
        cache,
        slack,
        webhook,
      );
      await run(
        "sanity-index-sync",
        { ok: false, error: new Error("y") },
        cache,
        slack,
        webhook,
      );

      expect(slack.posts).toHaveLength(2);
      expect(readState(store, "psd-sanity-sync")?.consecutiveFailures).toBe(1);
      expect(readState(store, "sanity-index-sync")?.consecutiveFailures).toBe(
        1,
      );
    });

    it("JOB_ALERT_STATE_TTL comfortably outlives the daily cron interval", () => {
      expect(JOB_ALERT_STATE_TTL).toBeGreaterThan(24 * 60 * 60);
    });
  });
};
