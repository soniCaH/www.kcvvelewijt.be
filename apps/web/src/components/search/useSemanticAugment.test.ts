/**
 * useSemanticAugment Tests
 *
 * Focus: the score gate (answer ≥ 0.5 · related 0.35–0.5 · none < 0.35), the
 * de-dup against lexical URLs, the silent-failure / in-flight guards, and the
 * type → URL derivation.
 *
 * Runs the real `useSemanticSearch` and decoder; only the browser's `fetch`
 * is faked, answering `POST /api/search` with a body in the contract's shape
 * (`SearchResponse`, `@kcvv/api-contract`).
 */

import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  beforeEach,
  afterEach,
} from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { SearchResponse } from "@kcvv/api-contract";
import {
  useSemanticAugment,
  semanticResultUrl,
  type SemanticAugment,
} from "./useSemanticAugment";

type WireResult = SearchResponse["results"][number];

const result = (over: Partial<WireResult> & { score: number }): WireResult => ({
  id: "id-1",
  slug: "slug-1",
  type: "article",
  title: "Titel",
  excerpt: "Een fragment.",
  ...over,
});

const respond = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const fetchMock = vi.fn<typeof fetch>();

/** Answer every `POST /api/search` with this body. */
const serve = (body: unknown, status = 200) => {
  fetchMock.mockImplementation(async () => respond(body, status));
};

/** Step past the 300ms debounce and let the decoder chunk's `import()` land. */
const settle = async () => {
  await act(() => vi.advanceTimersByTimeAsync(300));
  await act(() => vi.dynamicImportSettled());
};

/** Render the hook and wait until its fetch has settled (no longer `pending`). */
const run = async (
  query = "voetbal",
  exclude: string[] = [],
): Promise<SemanticAugment> => {
  const { result: hook } = renderHook(() =>
    useSemanticAugment(query, new Set(exclude)),
  );
  await settle();
  await waitFor(() => expect(hook.current.kind).not.toBe("pending"));
  return hook.current;
};

// The hook loads its decoder chunk with `import()`; take the cold load of
// `effect` out of the first test's budget.
beforeAll(() => import("@/lib/search/search-decoders"));

beforeEach(() => {
  // The 300ms debounce is simulated time; `waitFor` steps Vitest's clock when
  // it sees a `jest` global.
  vi.useFakeTimers();
  vi.stubGlobal("jest", { advanceTimersByTime: vi.advanceTimersByTime });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("useSemanticAugment", () => {
  it("returns an 'answer' state for top score ≥ 0.5 with an answer", async () => {
    serve({
      answer: "Iedereen is welkom.",
      results: [result({ score: 0.72, type: "page", slug: "jeugd" })],
    });

    const augment = await run();

    expect(augment.kind).toBe("answer");
    if (augment.kind !== "answer") throw new Error("expected answer");
    expect(augment.answer).toBe("Iedereen is welkom.");
    expect(augment.sources).toEqual([{ title: "Titel", href: "/club/jeugd" }]);
    // One POST for the committed query, all content types, limit 5.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/search");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      query: "voetbal",
      limit: 5,
    });
  });

  it("returns a 'related' state for a mid-confidence score (no prose)", async () => {
    serve({
      results: [
        result({
          score: 0.42,
          type: "article",
          slug: "jeugddag",
          title: "Jeugddag",
        }),
      ],
    });

    const augment = await run();

    expect(augment.kind).toBe("related");
    if (augment.kind !== "related") throw new Error("expected related");
    expect(augment.items[0]).toMatchObject({
      type: "article",
      title: "Jeugddag",
      href: "/nieuws/jeugddag",
    });
  });

  it("falls back to 'related' when the score is high but no answer arrived", async () => {
    serve({ results: [result({ score: 0.8 })] });

    expect((await run()).kind).toBe("related");
  });

  it("returns 'none' below 0.35", async () => {
    serve({ results: [result({ score: 0.2 })] });

    expect((await run()).kind).toBe("none");
  });

  it("returns 'none' for a missing/NaN score (JSON carries NaN as null, which the contract refuses)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    // `JSON.stringify(NaN)` is `null` on the wire.
    serve({ results: [result({ score: Number.NaN })] });

    expect((await run()).kind).toBe("none");
  });

  it("returns 'none' (silent failure) when the search fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    serve({ error: "unavailable" }, 503);

    expect((await run()).kind).toBe("none");
  });

  it("returns 'pending' while a fetch is in flight — distinct from a settled 'none' (#2824)", async () => {
    fetchMock.mockReturnValue(new Promise(() => {}));

    const { result: hook } = renderHook(() =>
      useSemanticAugment("voetbal", new Set()),
    );

    // Past the 300ms debounce, the request is out and has not answered.
    await settle();
    expect(fetchMock).toHaveBeenCalled();
    expect(hook.current).toEqual({ kind: "pending" });
  });

  it("hands the last settled query's augment to a pending one as `previous`, and none before any 2+ char fetch settled", async () => {
    serve({
      answer: "Het oude antwoord.",
      results: [result({ score: 0.9 })],
    });
    const { result: hook, rerender } = renderHook(
      ({ query }) => useSemanticAugment(query, new Set()),
      { initialProps: { query: "oud" } },
    );
    // Before the first fetch settled there is no `previous` to hand on.
    expect(hook.current).toEqual({ kind: "pending" });
    await settle();
    await waitFor(() => expect(hook.current.kind).toBe("answer"));

    fetchMock.mockReturnValue(new Promise(() => {}));
    rerender({ query: "nieuw" });

    expect(hook.current).toEqual({
      kind: "pending",
      previous: {
        kind: "answer",
        answer: "Het oude antwoord.",
        sources: [{ title: "Titel", href: "/nieuws/slug-1" }],
      },
    });
  });

  it("returns 'none', not 'pending', below the 2-char floor even though no fetch has settled", () => {
    const { result: hook } = renderHook(() =>
      useSemanticAugment("a", new Set()),
    );

    expect(hook.current.kind).toBe("none");
  });

  it("de-dups results whose URL already appears in the lexical results", async () => {
    serve({
      results: [
        result({
          score: 0.4,
          type: "article",
          slug: "shared",
          title: "Gedeeld",
        }),
        result({
          id: "id-2",
          score: 0.38,
          type: "article",
          slug: "uniek",
          title: "Uniek",
        }),
      ],
    });

    const augment = await run("voetbal", ["/nieuws/shared"]);

    expect(augment.kind).toBe("related");
    if (augment.kind !== "related") throw new Error("expected related");
    expect(augment.items).toHaveLength(1);
    expect(augment.items[0].href).toBe("/nieuws/uniek");
  });

  it("returns 'none' when de-dup empties a related list", async () => {
    serve({
      results: [result({ score: 0.4, type: "article", slug: "shared" })],
    });

    expect((await run("voetbal", ["/nieuws/shared"])).kind).toBe("none");
  });
});

describe("semanticResultUrl", () => {
  it("derives a URL per content type", () => {
    expect(
      semanticResultUrl(result({ score: 1, type: "article", slug: "a" })),
    ).toBe("/nieuws/a");
    expect(
      semanticResultUrl(result({ score: 1, type: "page", slug: "b" })),
    ).toBe("/club/b");
    expect(
      semanticResultUrl(
        result({ score: 1, type: "responsibility", slug: "c" }),
      ),
    ).toBe("/hulp#c");
  });
});
