/**
 * `SanityService` (#3981): the real layer over a fake `@sanity/client` (a
 * third-party edge), and the test layer every loader test uses.
 */
import { describe, expect, it } from "@effect/vitest";
import { Cause, Effect, Exit } from "effect";
import { beforeEach, vi } from "vitest";
import {
  type GroqCacheOptions,
  SanityReadError,
  SanityService,
} from "../sanity-service";
import { fetchGroq } from "../fetch-groq";
import { SPONSORS_QUERY } from "../../repositories/sponsor.repository";

const { fetchMock, previewFetchMock, draftModeMock } = vi.hoisted(() => ({
  fetchMock: vi.fn(),
  previewFetchMock: vi.fn(),
  draftModeMock: vi.fn(),
}));

vi.mock("@sanity/client", () => ({
  createClient: () => ({
    fetch: (...args: unknown[]) => fetchMock(...args),
    withConfig: () => ({
      fetch: (...args: unknown[]) => previewFetchMock(...args),
    }),
  }),
}));
vi.mock("next/headers", () => ({ draftMode: () => draftModeMock() }));

const query = (
  groq: string,
  params?: Record<string, unknown>,
  cache?: GroqCacheOptions,
) =>
  Effect.gen(function* () {
    const sanity = yield* SanityService;
    return yield* sanity.query(groq, params, cache);
  }).pipe(Effect.provide(SanityService.layer));

describe("SanityService.layer", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue([]);
    previewFetchMock.mockReset();
    previewFetchMock.mockResolvedValue([]);
    draftModeMock.mockReset();
    draftModeMock.mockResolvedValue({ isEnabled: false });
  });

  it.effect("omits the options arg when no cache options are given", () =>
    Effect.gen(function* () {
      yield* query("*[_type=='x']");
      expect(fetchMock).toHaveBeenCalledWith("*[_type=='x']", {});
    }),
  );

  it.effect("forwards revalidate + tags to the client's next options", () =>
    Effect.gen(function* () {
      yield* query("*[_type=='player']", undefined, {
        revalidate: 3600,
        tags: ["players"],
      });
      expect(fetchMock).toHaveBeenCalledWith(
        "*[_type=='player']",
        {},
        { next: { revalidate: 3600, tags: ["players"] } },
      );
    }),
  );

  describe("in preview mode (#3619)", () => {
    beforeEach(() => {
      draftModeMock.mockResolvedValue({ isEnabled: true });
    });

    it.effect(
      "reads through the drafts client with no Next cache options",
      () =>
        Effect.gen(function* () {
          yield* query(
            "*[_type=='x']",
            { slug: "s" },
            { revalidate: 900, tags: ["a"] },
          );
          expect(previewFetchMock).toHaveBeenCalledWith("*[_type=='x']", {
            slug: "s",
          });
          expect(fetchMock).not.toHaveBeenCalled();
        }),
    );

    it.effect(
      "fails with a typed SanityReadError when the preview read rejects",
      () =>
        Effect.gen(function* () {
          const cause = new Error("preview unreachable");
          previewFetchMock.mockRejectedValue(cause);
          const error = yield* Effect.flip(query("*[_type=='x']"));
          expect(error).toBeInstanceOf(SanityReadError);
          expect(error.cause).toBe(cause);
        }),
    );
  });

  it.effect("fails, not dies, when the preview state cannot be read", () =>
    Effect.gen(function* () {
      draftModeMock.mockRejectedValue(new Error("no request scope"));
      const exit = yield* Effect.exit(query("*[_type=='x']"));
      expect(Exit.isFailure(exit) && Cause.hasFails(exit.cause)).toBe(true);
      expect(Exit.isFailure(exit) && Cause.hasDies(exit.cause)).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
    }),
  );

  // #2864: a rejected client read is a typed Fail of `SanityReadError`, never
  // a Die. Every call site's degrade-or-die decision depends on it.
  describe("on a rejected client read", () => {
    const clientError = new Error("Sanity is unreachable");
    beforeEach(() => {
      fetchMock.mockRejectedValue(clientError);
    });

    it.effect("fails with a SanityReadError that carries the cause", () =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(query("*[_type=='x']"));
        expect(error).toBeInstanceOf(SanityReadError);
        expect(error._tag).toBe("SanityReadError");
        expect(error.cause).toBe(clientError);
        expect(error.message).toBe(
          `Sanity fetch failed: ${String(clientError)}`,
        );
      }),
    );

    it.effect(
      "fetchGroq, the old path, goes through the service and fails the same way",
      () =>
        Effect.gen(function* () {
          const error = yield* Effect.flip(fetchGroq("*[_type=='x']"));
          expect(error).toBeInstanceOf(SanityReadError);
          expect(error.cause).toBe(clientError);
        }),
    );
  });
});

describe("SanityService.layerTest", () => {
  it.effect("dies, naming the query, when a test gave no answer for it", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        SanityService.use((sanity) => sanity.query(SPONSORS_QUERY)).pipe(
          Effect.provide(SanityService.layerTest({})),
        ),
      );
      expect(Exit.isFailure(exit) && Cause.hasDies(exit.cause)).toBe(true);
      expect(
        String(Exit.isFailure(exit) && Cause.squash(exit.cause)),
      ).toContain("no answer for");
    }),
  );

  it("refuses a row of the wrong shape at type-check", () => {
    SanityService.layerTest({
      // @ts-expect-error: `name` is a string in the typegen result.
      [SPONSORS_QUERY]: [{ name: 1 }],
    });
  });
});

describe("SanityReadError.transient", () => {
  const httpError = (statusCode: number) =>
    Object.assign(new Error(`HTTP ${statusCode}`), { statusCode });

  it.each([
    ["a transport failure (no status)", new TypeError("fetch failed")],
    ["a 503", httpError(503)],
    ["a 500", httpError(500)],
    ["a 429", httpError(429)],
  ])("is transient for %s", (_label, cause) => {
    expect(new SanityReadError({ cause }).transient).toBe(true);
  });

  it.each([
    ["an invalid GROQ query (400)", httpError(400)],
    ["a bad token (401)", httpError(401)],
    ["a forbidden dataset (403)", httpError(403)],
    ["an unknown project (404)", httpError(404)],
  ])("is permanent for %s — the build must still fail", (_label, cause) => {
    expect(new SanityReadError({ cause }).transient).toBe(false);
  });
});
