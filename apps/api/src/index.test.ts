/**
 * The worker's front door (#3485): every request except the Sanity webhook
 * must carry `x-kcvv-bff-key` equal to `BFF_SHARED_SECRET`, checked before
 * any service layer is built.
 */
import { timingSafeEqual } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BFF_KEY_HEADER, CLIENT_IP_HEADER } from "@kcvv/api-contract";
import { makeTestEnv, type TestEnv } from "./test-helpers/env-layer";
import { TEST_SECRET, signPayload } from "./test-helpers/webhook-signing";

// gate-do.ts imports `cloudflare:workers`, which only workerd can load.
vi.mock("./psd/gate-do", () => ({ PsdGate: class {} }));

// The app is "reached" when a request gets past the front door: the router (or
// a handler) answers instead of the 401, and a KV read happens only then. A
// refused request touches no binding at all.
const kvReads = vi.fn<(key: string) => Promise<string | null>>(
  async () => null,
);
const kv = {
  get: kvReads,
  put: async () => {},
  delete: async () => {},
} as unknown as KVNamespace;

// Lets one test make the webhook handler throw; every other test runs the
// real one.
const webhookOverride = vi.hoisted(() => ({
  fail: undefined as Error | undefined,
}));
vi.mock("./webhooks/index-handler", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("./webhooks/index-handler")>();
  return {
    ...actual,
    handleIndexWebhook: (
      ...args: Parameters<typeof actual.handleIndexWebhook>
    ) => {
      if (webhookOverride.fail) throw webhookOverride.fail;
      return actual.handleIndexWebhook(...args);
    },
  };
});

const { default: worker } = await import("./index");

const SECRET = "test-bff-shared-secret";
const ctx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

const env = (overrides: Partial<TestEnv> = {}) =>
  makeTestEnv({
    BFF_SHARED_SECRET: SECRET,
    SANITY_WEBHOOK_SECRET: TEST_SECRET,
    SANITY_DATASET: "production",
    PSD_CACHE: kv,
    ...overrides,
  });

const get = (path: string, headers: Record<string, string> = {}) =>
  new Request(`https://kcvv-api.workers.dev${path}`, { headers });

beforeEach(() => {
  // Node has no `crypto.subtle.timingSafeEqual` (a Workers extension); the
  // workerd project tests the real one (auth/bff-key.workerd.test.ts).
  Object.defineProperty(crypto.subtle, "timingSafeEqual", {
    configurable: true,
    value: (a: Uint8Array, b: Uint8Array) => timingSafeEqual(a, b),
  });
});

afterEach(() => {
  webhookOverride.fail = undefined;
  kvReads.mockClear();
  vi.restoreAllMocks();
});

describe("worker fetch — BFF shared secret", () => {
  it("refuses a request without the header with 401 before any service runs", async () => {
    const res = await worker.fetch(get("/matches/next"), env(), ctx);
    expect(res.status).toBe(401);
    expect(await res.text()).toBe("Unauthorized");
    expect(kvReads).not.toHaveBeenCalled();
  });

  it("refuses a wrong header with 401 before any service runs", async () => {
    const res = await worker.fetch(
      get("/matches/next", { [BFF_KEY_HEADER]: "wrong-value" }),
      env(),
      ctx,
    );
    expect(res.status).toBe(401);
    expect(kvReads).not.toHaveBeenCalled();
  });

  it("hands a request with the right header to the router: the same method, URL and headers", async () => {
    // `/search` reads the visitor's IP header and keys its limiter on it, so the
    // limiter's key proves the router saw this POST, its path and its header.
    const limit = vi.fn(async () => ({ success: false }));
    const res = await worker.fetch(
      new Request("https://kcvv-api.workers.dev/search", {
        method: "POST",
        headers: {
          [BFF_KEY_HEADER]: SECRET,
          [CLIENT_IP_HEADER]: "203.0.113.9",
          "content-type": "application/json",
        },
        body: JSON.stringify({ query: "kantine" }),
      }),
      env({ SEARCH_IP_LIMITER: { limit } }),
      ctx,
    );
    expect(res.status).toBe(429);
    expect(limit).toHaveBeenCalledWith({ key: "ip:203.0.113.9" });
  });

  it("answers an unknown route with the router's 404, not the 401", async () => {
    const res = await worker.fetch(
      get("/no-such-route", { [BFF_KEY_HEADER]: SECRET }),
      env(),
      ctx,
    );
    expect(res.status).toBe(404);
  });

  it("writes no request log line, not even for a refused request", async () => {
    // Effect 4's router logs every request and the full decode error of a
    // refused one unless told not to; the Worker has never logged either.
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    for (const path of ["/no-such-route", "/matches/abc", "/ranking/%20"]) {
      await worker.fetch(get(path, { [BFF_KEY_HEADER]: SECRET }), env(), ctx);
    }
    const written = [...logSpy.mock.calls, ...infoSpy.mock.calls]
      .flat()
      .join(" ");
    expect(written).not.toContain("Sent HTTP response");
    expect(written).not.toContain("SchemaError");
  });

  it("refuses every request and logs an error when BFF_SHARED_SECRET is unset", async () => {
    // Effect's default logger writes every level through `console.log`.
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const res = await worker.fetch(
      get("/matches/next", { [BFF_KEY_HEADER]: "" }),
      env({ BFF_SHARED_SECRET: undefined }),
      ctx,
    );
    expect(res.status).toBe(401);
    expect(kvReads).not.toHaveBeenCalled();
    expect(logSpy.mock.calls.flat().join(" ")).toContain(
      "[auth] BFF_SHARED_SECRET not set — refusing all requests",
    );
  });

  it("sends no CORS header, even on a preflight", async () => {
    const res = await worker.fetch(
      new Request("https://kcvv-api.workers.dev/search", {
        method: "OPTIONS",
        headers: {
          [BFF_KEY_HEADER]: SECRET,
          origin: "https://evil.example",
          "access-control-request-method": "POST",
        },
      }),
      env(),
      ctx,
    );
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("worker fetch — /webhooks/index is exempt and keeps its HMAC", () => {
  const webhook = (headers: Record<string, string>, body: string) =>
    new Request("https://kcvv-api.workers.dev/webhooks/index", {
      method: "POST",
      headers,
      body,
    });

  it("refuses an unsigned webhook with its own HMAC check", async () => {
    const res = await worker.fetch(
      webhook({ "content-type": "application/json" }, "{}"),
      env(),
      ctx,
    );
    expect(res.status).toBe(401);
    expect(kvReads).not.toHaveBeenCalled();
  });

  it("lets a signed webhook past the shared-secret check without the header", async () => {
    const body = JSON.stringify({ _id: "a", _type: "article" });
    const res = await worker.fetch(
      webhook(
        {
          "content-type": "application/json",
          "sanity-webhook-signature": await signPayload(body),
        },
        body,
      ),
      // No SEARCH_INDEX_NAME → the webhook's own dataset guard answers 409,
      // which proves the request got past both the secret and the HMAC.
      env({ BFF_SHARED_SECRET: undefined }),
      ctx,
    );
    expect(res.status).toBe(409);
  });
});

describe("worker fetch — /webhooks/darts-paid is exempt and keeps its HMAC (#3812)", () => {
  const webhook = (headers: Record<string, string>, body: string) =>
    new Request("https://kcvv-api.workers.dev/webhooks/darts-paid", {
      method: "POST",
      headers,
      body,
    });

  it("refuses an unsigned webhook with its own HMAC check, without the BFF key", async () => {
    const res = await worker.fetch(
      webhook({ "content-type": "application/json" }, "{}"),
      env({ BFF_SHARED_SECRET: undefined }),
      ctx,
    );
    expect(res.status).toBe(401);
    expect(await res.text()).toBe("Unauthorized");
    expect(kvReads).not.toHaveBeenCalled();
  });

  it("lets a signed webhook past the shared-secret check without the header", async () => {
    // A 401 above could also be the BFF gate; this 200 can only come from the
    // webhook route's own HMAC path (another type: no Sanity read, no mail).
    const body = JSON.stringify({ _id: "a", _type: "article" });
    const res = await worker.fetch(
      webhook(
        {
          "content-type": "application/json",
          "sanity-webhook-signature": await signPayload(body),
        },
        body,
      ),
      env({ BFF_SHARED_SECRET: undefined }),
      ctx,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      action: "skipped_not_applicable",
    });
    expect(kvReads).not.toHaveBeenCalled();
  });
});

describe("worker fetch — a missing required var", () => {
  it("fails the PSD request with an upstream-unavailable answer, and logs the ConfigError naming the var", async () => {
    // Effect's default logger writes every level through `console.log`.
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const res = await worker.fetch(
      get("/matches/next", { [BFF_KEY_HEADER]: SECRET }),
      env({ PSD_API_KEY: undefined }),
      ctx,
    );
    expect(res.status).toBe(503);
    expect(logSpy.mock.calls.flat().join(" ")).toContain("PSD_API_KEY");
  });

  it("reads the Sanity vars when Sanity is touched, never while the app layer builds", async () => {
    // Every request builds the whole app layer, so a Sanity var read there would
    // 500 PSD-only routes too. An empty token reads anonymously, as before.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 503 })),
    );
    const status = async (overrides: Partial<TestEnv>) =>
      (
        await worker.fetch(
          get("/matches/next", { [BFF_KEY_HEADER]: SECRET }),
          env(overrides),
          ctx,
        )
      ).status;

    const baseline = await status({});
    expect(baseline).not.toBe(500);
    expect(await status({ SANITY_API_TOKEN: "" })).toBe(baseline);
    expect(await status({ SANITY_API_TOKEN: undefined })).toBe(baseline);
    expect(await status({ SANITY_PROJECT_ID: undefined })).toBe(baseline);
    vi.unstubAllGlobals();
  });

  it("leaves a route that never reads it alone", async () => {
    const res = await worker.fetch(
      get("/no-such-route", { [BFF_KEY_HEADER]: SECRET }),
      env({ PSD_API_KEY: undefined }),
      ctx,
    );
    expect(res.status).toBe(404);
  });
});

describe("worker fetch — /calendar redirects old subscribers (#3578)", () => {
  const calendar = (query: string, method = "GET") =>
    new Request(`https://footbalisto.be/calendar${query}`, { method });

  it("renames teams to teamIds, keeps side, needs no BFF key", async () => {
    const res = await worker.fetch(
      calendar("?teams=1,2&side=home&x=y"),
      env(),
      ctx,
    );
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe(
      "https://www.kcvvelewijt.be/api/calendar.ics?teamIds=1%2C2&side=home",
    );
    expect(kvReads).not.toHaveBeenCalled();
  });

  it("sends no teamIds without teams (the all-teams feed)", async () => {
    const res = await worker.fetch(calendar(""), env(), ctx);
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe(
      "https://www.kcvvelewijt.be/api/calendar.ics",
    );
  });

  it("redirects HEAD too", async () => {
    const res = await worker.fetch(calendar("?side=away", "HEAD"), env(), ctx);
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe(
      "https://www.kcvvelewijt.be/api/calendar.ics?side=away",
    );
  });

  it("does not redirect a POST: the BFF key check still applies", async () => {
    const res = await worker.fetch(calendar("?teams=1", "POST"), env(), ctx);
    expect(res.status).toBe(401);
    expect(res.headers.get("location")).toBeNull();
    expect(kvReads).not.toHaveBeenCalled();
  });
});

describe("worker fetch — /webhooks/index catch-all (#3477)", () => {
  it("answers internal_error without echoing the exception message", async () => {
    webhookOverride.fail = new Error("secret internal detail");
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await worker.fetch(
      new Request("https://kcvv-api.workers.dev/webhooks/index", {
        method: "POST",
        body: "{}",
      }),
      env(),
      ctx,
    );

    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ ok: false, code: "internal_error" });
    expect(text).not.toContain("secret internal detail");
  });
});

describe("worker fetch — /related validates its id (#3468)", () => {
  it.each([
    ["a space", "doc%20one"],
    ["a slash", "doc%2Fone"],
    ["129 characters", "a".repeat(129)],
  ])("answers 400 to an id with %s", async (_label, id) => {
    const res = await worker.fetch(
      get(`/related?id=${id}`, { [BFF_KEY_HEADER]: SECRET }),
      env(),
      ctx,
    );
    expect(res.status).toBe(400);
  });
});

describe("worker fetch — /search per-visitor limit (#3468)", () => {
  it("keys the limit on x-kcvv-client-ip and answers 429 with the fixed body", async () => {
    const limit = vi.fn(async () => ({ success: false }));
    const res = await worker.fetch(
      new Request("https://kcvv-api.workers.dev/search", {
        method: "POST",
        headers: {
          [BFF_KEY_HEADER]: SECRET,
          [CLIENT_IP_HEADER]: "198.51.100.4",
          "content-type": "application/json",
        },
        body: JSON.stringify({ query: "kantine" }),
      }),
      env({ SEARCH_IP_LIMITER: { limit } }),
      ctx,
    );
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({
      error: "Too many searches, try again in a minute",
    });
    expect(limit).toHaveBeenCalledWith({ key: "ip:198.51.100.4" });
  });
});

describe("worker fetch — the env's vars reach a read inside a handler", () => {
  // PSD config is read per call inside `PsdService`, not while the layer is
  // built. Effect 4 gives a config provider only to what the layer it rides in
  // outputs, so the app layer must merge the env layer in (`provideMerge`).
  it("calls PSD with the key that is on env", async () => {
    const psd = vi.fn(
      async (_url: unknown, _init?: RequestInit) =>
        new Response("", { status: 503 }),
    );
    vi.stubGlobal("fetch", psd);

    await worker.fetch(
      get("/matches/1", { [BFF_KEY_HEADER]: SECRET }),
      env({ PSD_API_KEY: "key-from-env" }),
      ctx,
    );

    const init = psd.mock.calls[0]?.[1] as RequestInit | undefined;
    expect((init?.headers as Record<string, string>)["x-api-key"]).toBe(
      "key-from-env",
    );
    vi.unstubAllGlobals();
  });
});

describe("worker fetch — a request builds the service layers once", () => {
  // `KvCacheService.layer` reads `env.PSD_CACHE` when it is built, and every other
  // service layer sits in the same composed layer, so one build of it is one
  // build of each. The layer holds the binding it read, so a read of the
  // property is a build, unless it is the config provider enumerating `env`.
  it.each(["/ranking/1", "/matches/next"])(
    "%s: one build of KvCacheService.layer and so of the layers around it",
    async (path) => {
      const seen = { propReads: 0, enumerations: 0, kvCalls: 0 };
      const kvCall = async <T>(value: T) => {
        seen.kvCalls++;
        return value;
      };
      const counting = {
        get: () => kvCall(null),
        put: () => kvCall(undefined),
        delete: () => kvCall(undefined),
        list: () => kvCall({ keys: [], list_complete: true }),
      } as unknown as KVNamespace;
      const counted = new Proxy(env({ PSD_CACHE: counting }), {
        get: (target, key, receiver) => {
          if (key === "PSD_CACHE") seen.propReads++;
          return Reflect.get(target, key, receiver);
        },
        ownKeys: (target) => {
          seen.enumerations++;
          return Reflect.ownKeys(target);
        },
      });
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response("", { status: 503 })),
      );

      await worker.fetch(get(path, { [BFF_KEY_HEADER]: SECRET }), counted, ctx);
      vi.unstubAllGlobals();

      expect(seen.kvCalls).toBeGreaterThan(0);
      expect(seen.propReads - seen.enumerations).toBe(1);
    },
  );
});
