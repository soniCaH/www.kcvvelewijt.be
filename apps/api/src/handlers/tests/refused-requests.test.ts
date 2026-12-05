/** What a caller sees of a request the contract refuses; `apps/api/CLAUDE.md` → "Effect 4" says why (#3976). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildHandler, makeKv } from "../../test-helpers/fake-app";
import { validMembershipRaw } from "../../test-helpers/membership-request";

const call = async (path: string, init?: RequestInit) => {
  const { handler, dispose } = buildHandler(makeKv().kv);
  try {
    const response = await handler(
      new Request(`https://kcvv-api.workers.dev${path}`, init),
    );
    return { status: response.status, body: await response.text() };
  } finally {
    await dispose();
  }
};

const post = (body: BodyInit, contentType: string) => ({
  method: "POST",
  headers: { "content-type": contentType },
  body,
});

describe("a request the contract refuses", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-02T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["a path id that is not a number", "/matches/abc"],
    ["a blank path id", "/matches/%20"],
    ["a path id in exponent form", "/matches/1e3"],
    ["a negative path id", "/ranking/-1"],
    ["a query value out of range", "/related?id=doc-1&limit=9"],
    ["a query id with a space", "/related?id=doc%20one"],
  ])("answers an empty 400 to %s", async (_, path) => {
    expect(await call(path)).toEqual({ status: 400, body: "" });
  });

  it("answers an empty 400 to a body that is JSON but not the contract's", async () => {
    expect(
      await call(
        "/search",
        post(JSON.stringify({ query: "" }), "application/json"),
      ),
    ).toEqual({ status: 400, body: "" });
  });

  it("answers 415 to a POST that is not JSON", async () => {
    const answer = await call("/search", post("query=kantine", "text/plain"));
    expect(answer.status).toBe(415);
  });

  it("reads null for an optional field as absent", async () => {
    const answer = await call(
      "/forms/membership",
      post(
        JSON.stringify({ ...validMembershipRaw, gender: null }),
        "application/json",
      ),
    );
    expect(answer.status).toBe(200);
  });
});
