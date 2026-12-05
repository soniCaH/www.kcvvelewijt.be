/**
 * `scheduled()` dispatch for the weekly staff-gaps nudge (#3561): its own
 * cron, its own job name in the job-alert state, never the nightly sync.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeTestEnv } from "./test-helpers/env-layer";
import { BIRTHDAY_CRON } from "./sync/birthday-post";
import { STAFF_GAPS_CRON } from "./sync/staff-gaps-check";

// gate-do.ts imports `cloudflare:workers`, which only workerd can load.
vi.mock("./psd/gate-do", () => ({ PsdGate: class {} }));

const sanityFetch = vi.fn();
vi.mock("@sanity/client", () => ({
  createClient: () => ({ fetch: sanityFetch }),
}));

const { default: worker } = await import("./index");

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

afterEach(() => {
  sanityFetch.mockReset();
  kvKeys.length = 0;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("scheduled() — weekly staff-gaps check", () => {
  it("wrangler.toml schedules the exact cron string the handler matches", () => {
    // Cloudflare numbers weekdays 1 = Sunday, so the cron names its day.
    const toml = readFileSync(join(__dirname, "../wrangler.toml"), "utf8");
    expect(toml).toContain(`"${STAFF_GAPS_CRON}"`);
  });

  it("runs the check and skips Slack when there is nothing to report", async () => {
    sanityFetch.mockResolvedValueOnce({
      emptyRoles: [],
      noPhoto: [],
      coordinators: [],
      missingRoleCodes: [],
    });
    const slack = vi.fn();
    vi.stubGlobal("fetch", slack);

    await worker.scheduled(
      weekly,
      makeTestEnv({ PSD_CACHE: kv, SLACK_ALERT_WEBHOOK_URL: WEBHOOK }),
      ctx,
    );

    expect(sanityFetch).toHaveBeenCalledTimes(1);
    expect(slack).not.toHaveBeenCalled();
    expect(kvKeys).toContain("job-alert:staff-gaps-check");
  });

  it("posts the nudge when there are gaps", async () => {
    sanityFetch.mockResolvedValueOnce({
      emptyRoles: [],
      noPhoto: [{ id: "s1", firstName: "An", lastName: "Smet" }],
      coordinators: [],
      missingRoleCodes: [],
    });
    const slack = vi.fn(async () => new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", slack);

    await worker.scheduled(
      weekly,
      makeTestEnv({ PSD_CACHE: kv, SLACK_ALERT_WEBHOOK_URL: WEBHOOK }),
      ctx,
    );

    expect(slack).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(slack.mock.calls[0])).toContain("An Smet");
  });

  it("reports a failed read under its own job name and rethrows", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    sanityFetch.mockRejectedValueOnce(new Error("sanity down"));
    const slack = vi.fn(async () => new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", slack);

    await expect(
      worker.scheduled(
        weekly,
        makeTestEnv({ PSD_CACHE: kv, SLACK_ALERT_WEBHOOK_URL: WEBHOOK }),
        ctx,
      ),
    ).rejects.toThrow();

    expect(kvKeys).toEqual(["job-alert:staff-gaps-check"]);
    expect(JSON.stringify(slack.mock.calls[0])).toContain("staff-gaps-check");
  });
});

describe("scheduled() — a missing required var", () => {
  const settled = (name: string, env: ReturnType<typeof makeTestEnv>) => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    return {
      run: (cron: string) =>
        worker.scheduled({ cron } as ScheduledEvent, env, ctx),
      logged: () =>
        [...log.mock.calls, ...error.mock.calls]
          .flat()
          .join(" ")
          .includes(name),
    };
  };

  it("fails the nightly PSD sync with the ConfigError naming PSD_API_KEY", async () => {
    sanityFetch.mockResolvedValue([]);
    const job = settled(
      "PSD_API_KEY",
      makeTestEnv({ PSD_CACHE: kv, PSD_API_KEY: undefined }),
    );

    await expect(job.run("0 2 * * *")).rejects.toThrow(/PSD_API_KEY/);
    expect(job.logged()).toBe(true);
  });

  it("fails the weekly staff-gaps check, and logs SANITY_PROJECT_ID, when it is missing", async () => {
    const job = settled(
      "SANITY_PROJECT_ID",
      makeTestEnv({
        PSD_CACHE: kv,
        SANITY_PROJECT_ID: undefined,
        SLACK_ALERT_WEBHOOK_URL: WEBHOOK,
      }),
    );

    await expect(job.run(STAFF_GAPS_CRON)).rejects.toThrow();
    expect(job.logged()).toBe(true);
    expect(sanityFetch).not.toHaveBeenCalled();
  });
});

describe("scheduled() — daily birthday post (#3570)", () => {
  const daily = {
    cron: BIRTHDAY_CRON,
    scheduledTime: Date.parse("2026-10-22T07:00:00Z"),
  } as ScheduledEvent;

  it("wrangler.toml schedules the exact cron string the handler matches", () => {
    const toml = readFileSync(join(__dirname, "../wrangler.toml"), "utf8");
    expect(toml).toContain(`"${BIRTHDAY_CRON}"`);
  });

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
    const slack = vi.fn(async () => new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", slack);

    await worker.scheduled(
      daily,
      makeTestEnv({ PSD_CACHE: kv, SLACK_BIRTHDAY_WEBHOOK_URL: WEBHOOK }),
      ctx,
    );

    expect(sanityFetch).toHaveBeenCalledTimes(1);
    expect(slack).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(slack.mock.calls[0])).toContain("An Smet");
    expect(kvKeys).toContain("job-alert:birthday-post");
  });
});

// Effect 4 hands a config provider only to what the layer it rides in outputs,
// so a read INSIDE a service method (config is read per call, by design: see
// `config.ts`) sees the worker's `env` only when the entry point merges the env
// layer in with `Layer.provideMerge`. One test per entry point, each asserting a
// var the test put on `env` reaches a read made deep inside the job.
describe("every scheduled() path hands its env to the reads inside the job", () => {
  const logged = () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    return () => [...log.mock.calls, ...error.mock.calls].flat().join(" ");
  };
  const fetched = (stub: ReturnType<typeof vi.fn>) =>
    stub.mock.calls.map(([url, init]) => ({
      url: String(url),
      headers: (init as RequestInit | undefined)?.headers as
        Record<string, string> | undefined,
    }));

  it("0 2 * * *: the PSD sync calls PSD with the key on env", async () => {
    sanityFetch.mockResolvedValue([]);
    const psd = vi.fn(async () => new Response("[]", { status: 503 }));
    vi.stubGlobal("fetch", psd);
    logged();

    await expect(
      worker.scheduled(
        { cron: "0 2 * * *" } as ScheduledEvent,
        makeTestEnv({ PSD_CACHE: kv, PSD_API_KEY: "key-from-env" }),
        ctx,
      ),
    ).rejects.toThrow();

    expect(fetched(psd)[0]?.headers?.["x-api-key"]).toBe("key-from-env");
  });

  it("30 2 * * *: the search-index sweep reads SANITY_DATASET from env", async () => {
    const out = logged();

    await expect(
      worker.scheduled(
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
    const slack = vi.fn(async () => new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", slack);

    await worker.scheduled(
      weekly,
      makeTestEnv({ PSD_CACHE: kv, SLACK_ALERT_WEBHOOK_URL: WEBHOOK }),
      ctx,
    );

    expect(fetched(slack).map(({ url }) => url)).toEqual([WEBHOOK]);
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
    const slack = vi.fn(async () => new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", slack);

    await worker.scheduled(
      {
        cron: BIRTHDAY_CRON,
        scheduledTime: Date.parse("2026-10-22T07:00:00Z"),
      } as ScheduledEvent,
      makeTestEnv({ PSD_CACHE: kv, SLACK_BIRTHDAY_WEBHOOK_URL: WEBHOOK }),
      ctx,
    );

    expect(fetched(slack).map(({ url }) => url)).toEqual([WEBHOOK]);
  });

  it("the job-alert report posts a failed job to SLACK_ALERT_WEBHOOK_URL from env", async () => {
    logged();
    sanityFetch.mockRejectedValueOnce(new Error("sanity down"));
    const slack = vi.fn(async () => new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", slack);

    await expect(
      worker.scheduled(
        weekly,
        makeTestEnv({ PSD_CACHE: kv, SLACK_ALERT_WEBHOOK_URL: WEBHOOK }),
        ctx,
      ),
    ).rejects.toThrow();

    expect(fetched(slack).map(({ url }) => url)).toEqual([WEBHOOK]);
  });

  it("an unknown cron runs nothing and says so", async () => {
    const out = logged();
    const slack = vi.fn();
    vi.stubGlobal("fetch", slack);

    await worker.scheduled(
      { cron: "5 4 3 2 1" } as ScheduledEvent,
      makeTestEnv({ PSD_CACHE: kv }),
      ctx,
    );

    expect(out()).toContain("unknown cron expression: 5 4 3 2 1");
    expect(sanityFetch).not.toHaveBeenCalled();
    expect(slack).not.toHaveBeenCalled();
  });
});
