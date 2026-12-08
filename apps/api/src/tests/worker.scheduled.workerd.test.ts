/**
 * The Worker's `scheduled` entry point, in real workerd (#3987, spec #3965
 * seam 4): one test per cron path proves the env layer reaches a read made
 * deep inside the job. Effect 4 hands a config provider only to what the layer
 * it rides in outputs, so a read INSIDE a service method (config is read per
 * call, by design: see `config.ts`) sees the worker's `env` only when the entry
 * point merges the env layer in with `Layer.provideMerge`. A missed merge fails
 * only at run time, so each path asserts a var the test put on `env`.
 *
 * The Worker is built over fakes of its edges (`makeWorker`): a fake `HttpClient`
 * and `SanityClientService.layerTest`. No test replaces the global `fetch`.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeWorker } from "../worker";
import { SanityClientService } from "../sanity/client";
import { makeTestEnv } from "../test-helpers/env-layer";
import { fakeHttpClient } from "../test-helpers/fake-http-client";
import { fakeSlack } from "../test-helpers/fake-slack";
import { BIRTHDAY_CRON } from "../sync/birthday-post";
import { STAFF_GAPS_CRON } from "../sync/staff-gaps-check";

const WEBHOOK = "https://hooks.slack.test/abc";
const ctx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;
const kvKeys: string[] = [];
const kv = {
  get: async (key: string) => {
    kvKeys.push(key);
    return null;
  },
  put: async () => {},
  delete: async () => {},
} as unknown as KVNamespace;
const weekly = { cron: STAFF_GAPS_CRON } as ScheduledEvent;
const sanityFetch = vi.fn();

/** The Worker over a fake Sanity client and the given `HttpClient`. */
const workerWith = (http: ReturnType<typeof fakeSlack>["layer"]) =>
  makeWorker({
    http,
    sanityClient: SanityClientService.layerTest({ fetch: sanityFetch }),
  });

/** The Worker over a real Sanity layer: a test that needs no Sanity answer. */
const workerWithRealSanity = (http: ReturnType<typeof fakeSlack>["layer"]) =>
  makeWorker({ http, sanityClient: SanityClientService.layer });

const logged = () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  return () => [...log.mock.calls, ...error.mock.calls].flat().join(" ");
};

afterEach(() => {
  sanityFetch.mockReset();
  kvKeys.length = 0;
  vi.restoreAllMocks();
});

describe("scheduled() — weekly staff-gaps check", () => {
  it("runs the check and skips Slack when there is nothing to report", async () => {
    sanityFetch.mockResolvedValueOnce({
      emptyRoles: [],
      noPhoto: [],
      coordinators: [],
      missingRoleCodes: [],
    });
    const slack = fakeSlack();

    await workerWith(slack.layer).scheduled(
      weekly,
      makeTestEnv({ PSD_CACHE: kv, SLACK_ALERT_WEBHOOK_URL: WEBHOOK }),
      ctx,
    );

    expect(sanityFetch).toHaveBeenCalledTimes(1);
    expect(slack.posts).toEqual([]);
    expect(kvKeys).toContain("job-alert:staff-gaps-check");
  });

  it("posts the nudge when there are gaps", async () => {
    sanityFetch.mockResolvedValueOnce({
      emptyRoles: [],
      noPhoto: [{ id: "s1", firstName: "An", lastName: "Smet" }],
      coordinators: [],
      missingRoleCodes: [],
    });
    const slack = fakeSlack();

    await workerWith(slack.layer).scheduled(
      weekly,
      makeTestEnv({ PSD_CACHE: kv, SLACK_ALERT_WEBHOOK_URL: WEBHOOK }),
      ctx,
    );

    expect(slack.posts).toHaveLength(1);
    expect(slack.posts[0]?.text).toContain("An Smet");
  });

  it("reports a failed read under its own job name and rethrows", async () => {
    logged();
    sanityFetch.mockRejectedValueOnce(new Error("sanity down"));
    const slack = fakeSlack();

    await expect(
      workerWith(slack.layer).scheduled(
        weekly,
        makeTestEnv({ PSD_CACHE: kv, SLACK_ALERT_WEBHOOK_URL: WEBHOOK }),
        ctx,
      ),
    ).rejects.toThrow();

    expect(kvKeys).toEqual(["job-alert:staff-gaps-check"]);
    expect(slack.posts[0]?.text).toContain("staff-gaps-check");
  });
});

describe("scheduled() — a missing required var", () => {
  const settled = (name: string) => {
    const out = logged();
    return { logged: () => out().includes(name) };
  };

  it("fails the nightly PSD sync with the ConfigError naming PSD_API_KEY", async () => {
    sanityFetch.mockResolvedValue([]);
    const job = settled("PSD_API_KEY");

    await expect(
      workerWith(fakeSlack().layer).scheduled(
        { cron: "0 2 * * *" } as ScheduledEvent,
        makeTestEnv({ PSD_CACHE: kv, PSD_API_KEY: undefined }),
        ctx,
      ),
    ).rejects.toThrow(/PSD_API_KEY/);
    expect(job.logged()).toBe(true);
  });

  it("fails the weekly staff-gaps check, and logs SANITY_PROJECT_ID, when it is missing", async () => {
    const job = settled("SANITY_PROJECT_ID");

    await expect(
      workerWithRealSanity(fakeSlack().layer).scheduled(
        weekly,
        makeTestEnv({
          PSD_CACHE: kv,
          SANITY_PROJECT_ID: undefined,
          SLACK_ALERT_WEBHOOK_URL: WEBHOOK,
        }),
        ctx,
      ),
    ).rejects.toThrow();
    expect(job.logged()).toBe(true);
    expect(sanityFetch).not.toHaveBeenCalled();
  });
});

describe("scheduled() — daily birthday post (#3570)", () => {
  const daily = {
    cron: BIRTHDAY_CRON,
    scheduledTime: Date.parse("2026-10-22T07:00:00Z"),
  } as ScheduledEvent;

  it("posts today's birthdays under its own job name", async () => {
    sanityFetch.mockResolvedValueOnce([
      {
        firstName: "An",
        lastName: "Smet",
        birthDate: "2012-10-22",
        team: "U15",
        role: null,
      },
    ]);
    const slack = fakeSlack();

    await workerWith(slack.layer).scheduled(
      daily,
      makeTestEnv({ PSD_CACHE: kv, SLACK_BIRTHDAY_WEBHOOK_URL: WEBHOOK }),
      ctx,
    );

    expect(sanityFetch).toHaveBeenCalledTimes(1);
    expect(slack.posts).toHaveLength(1);
    expect(slack.posts[0]?.text).toContain("An Smet");
    expect(kvKeys).toContain("job-alert:birthday-post");
  });
});

// One test per cron path: each asserts a var the test put on `env` reaches a
// read made deep inside the job.
describe("every scheduled() path hands its env to the reads inside the job", () => {
  it("0 2 * * *: the PSD sync calls PSD with the key on env", async () => {
    sanityFetch.mockResolvedValue([]);
    const psd = fakeHttpClient(() => new Response("[]", { status: 503 }));
    logged();

    await expect(
      workerWith(psd.layer).scheduled(
        { cron: "0 2 * * *" } as ScheduledEvent,
        makeTestEnv({ PSD_CACHE: kv, PSD_API_KEY: "key-from-env" }),
        ctx,
      ),
    ).rejects.toThrow();

    expect(psd.requests[0]?.headers["x-api-key"]).toBe("key-from-env");
  });

  it("30 2 * * *: the search-index sweep reads SANITY_DATASET from env", async () => {
    const out = logged();

    await expect(
      workerWith(fakeSlack().layer).scheduled(
        { cron: "30 2 * * *" } as ScheduledEvent,
        makeTestEnv({ PSD_CACHE: kv, SANITY_DATASET: "staging" }),
        ctx,
      ),
    ).rejects.toThrow();

    // The guard names the dataset it read: `staging`, not the process default.
    expect(out()).toContain('SANITY_DATASET "staging"');
  });

  it("the staff-gaps check posts to SLACK_ALERT_WEBHOOK_URL from env", async () => {
    sanityFetch.mockResolvedValueOnce({
      emptyRoles: [],
      noPhoto: [{ id: "s1", firstName: "An", lastName: "Smet" }],
      coordinators: [],
      missingRoleCodes: [],
    });
    const slack = fakeSlack();

    await workerWith(slack.layer).scheduled(
      weekly,
      makeTestEnv({ PSD_CACHE: kv, SLACK_ALERT_WEBHOOK_URL: WEBHOOK }),
      ctx,
    );

    expect(slack.posts.map(({ url }) => url)).toEqual([WEBHOOK]);
  });

  it("the birthday post posts to SLACK_BIRTHDAY_WEBHOOK_URL from env", async () => {
    sanityFetch.mockResolvedValueOnce([
      {
        firstName: "An",
        lastName: "Smet",
        birthDate: "2012-10-22",
        team: "U15",
        role: null,
      },
    ]);
    const slack = fakeSlack();

    await workerWith(slack.layer).scheduled(
      {
        cron: BIRTHDAY_CRON,
        scheduledTime: Date.parse("2026-10-22T07:00:00Z"),
      } as ScheduledEvent,
      makeTestEnv({ PSD_CACHE: kv, SLACK_BIRTHDAY_WEBHOOK_URL: WEBHOOK }),
      ctx,
    );

    expect(slack.posts.map(({ url }) => url)).toEqual([WEBHOOK]);
  });

  it("the job-alert report posts a failed job to SLACK_ALERT_WEBHOOK_URL from env", async () => {
    logged();
    sanityFetch.mockRejectedValueOnce(new Error("sanity down"));
    const slack = fakeSlack();

    await expect(
      workerWith(slack.layer).scheduled(
        weekly,
        makeTestEnv({ PSD_CACHE: kv, SLACK_ALERT_WEBHOOK_URL: WEBHOOK }),
        ctx,
      ),
    ).rejects.toThrow();

    expect(slack.posts.map(({ url }) => url)).toEqual([WEBHOOK]);
  });

  it("an unknown cron runs nothing and says so", async () => {
    const out = logged();
    const slack = fakeSlack();

    await workerWith(slack.layer).scheduled(
      { cron: "5 4 3 2 1" } as ScheduledEvent,
      makeTestEnv({ PSD_CACHE: kv }),
      ctx,
    );

    expect(out()).toContain("unknown cron expression: 5 4 3 2 1");
    expect(sanityFetch).not.toHaveBeenCalled();
    expect(slack.posts).toEqual([]);
  });
});
