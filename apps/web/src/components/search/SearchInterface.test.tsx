/**
 * SearchInterface Component Tests
 * Most complex component - handles state, URL sync, fetch, and coordination
 */

import {
  Profiler,
  StrictMode,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  beforeAll,
} from "vitest";
import { render, screen, waitFor, within, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SearchResponse } from "@kcvv/api-contract";
import { SearchInterface } from "./SearchInterface";
import { createMockSearchResponse } from "@/../tests/helpers/search.helpers";
import { dataLayerEventsNamed } from "@/lib/analytics/data-layer-events.mocks";
import { failDecoderChunk } from "@/lib/search/search-decoders.mocks";

// Mock Next.js navigation hooks — reactive: `push` feeds back into what
// `useSearchParams()` returns and notifies every mounted consumer, the way a
// real client-side navigation does. Mirrors the store `HulpFinder.test.tsx`
// uses. Before #2784 this mock was a bare `vi.fn()` that never touched
// `useSearchParams()`'s return value, which is exactly why the double-fetch
// this file now guards against went untested: the `currentUrlQueryValue`
// effect that `router.push` retriggers in real Next.js never actually fired
// here.
const searchParamsStore = vi.hoisted(() => {
  const state = { current: new URLSearchParams() };
  const listeners = new Set<() => void>();
  return {
    get: () => state.current,
    set: (next: URLSearchParams) => {
      state.current = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
});

const setMockSearchParams = (params: Record<string, string>) => {
  const next = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => next.set(key, value));
  searchParamsStore.set(next);
};

const mockPush = vi.fn((url: string) => {
  searchParamsStore.set(new URLSearchParams(url.split("?")[1] ?? ""));
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
  }),
  useSearchParams: () =>
    useSyncExternalStore(searchParamsStore.subscribe, searchParamsStore.get),
}));

// Mock child components' dependencies
// Note: Kept in file due to Vitest hoisting requirements
vi.mock("next/link", () => ({
  useLinkStatus: () => ({ pending: false }),
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    <img src={src} alt={alt} />
  ),
}));

// The page runs two lanes through the one global `fetch`: the lexical
// `GET /api/search?q=` (`fetchMock`, the lane most of this file drives) and
// the semantic augment `POST /api/search` (`semanticFetch`, through the real
// `useSemanticAugment` → `useSemanticSearch`). Routing on the method keeps the
// lexical fetch-count assertions about the lexical lane only.
type SemanticBody = SearchResponse;

/** A settled `POST /api/search` reply, in the contract's wire shape. */
const semanticReply = (body: SemanticBody | { error: string }, status = 200) =>
  Response.json(body, { status });

/** Top score ≥ 0.5 plus an answer: the lane settles to the "Slim antwoord" card. */
const answerBody = (answer: string): SemanticBody => ({
  answer,
  results: [
    {
      id: "page-speeldag",
      slug: "speeldag",
      type: "page",
      score: 0.9,
      title: "Speeldag",
      excerpt: "Wanneer speelt welke ploeg.",
    },
  ],
});

/** 0.35 ≤ score < 0.5: the lane settles to the "Gerelateerd" links. */
const relatedBody: SemanticBody = {
  results: [
    {
      id: "page-kalender",
      slug: "kalender",
      type: "page",
      score: 0.4,
      title: "Kalender",
      excerpt: "Alle wedstrijden.",
    },
  ],
};

/** No result worth showing: the lane settles to nothing. */
const noneBody: SemanticBody = { results: [] };

const setupUser = () =>
  userEvent.setup({ advanceTimers: vi.advanceTimersByTimeAsync });

// The code under test loads its decoder chunk with a dynamic `import()`. This
// preload only removes the first, cold load of `effect`; every later `import()`
// is still a real hop to the main thread, which `settleSearch` waits out.
beforeAll(() => import("@/lib/search/search-decoders"));

// Under fake timers `waitFor` is ~20 loop turns, not a clock, and a busy
// runner's `import()` hop outlasts them (#4037). Call this after a search
// starts and before the `waitFor` that expects it to have settled.
const settleSearch = () => act(() => vi.dynamicImportSettled());

describe("SearchInterface", () => {
  const fetchMock = vi.fn();
  const semanticFetch = vi.fn<(init: RequestInit) => Promise<unknown>>();
  const routeFetch = (input: RequestInfo | URL, init?: RequestInit) =>
    init?.method === "POST" ? semanticFetch(init) : fetchMock(input, init);

  /**
   * Hold every semantic request until the returned function answers them, so
   * the lane stays `pending` — the real request order on a lexical failure,
   * where the semantic POST is still debouncing (#2824).
   */
  const holdSemantic = () => {
    const gate = Promise.withResolvers<ReturnType<typeof semanticReply>>();
    semanticFetch.mockImplementation(() => gate.promise);
    return gate.resolve;
  };

  beforeEach(() => {
    // Fake timers, so SearchForm's 350ms typeahead debounce is simulated
    // time, not a stopwatch race against the `waitFor` budget (#3143).
    // `setupUser` steps this clock between keystrokes; Testing Library's
    // `waitFor` steps it only when it sees a `jest` global, so hand it
    // Vitest's clock under that name.
    vi.useFakeTimers();
    vi.stubGlobal("jest", { advanceTimersByTime: vi.advanceTimersByTime });

    // Reset the URL store to prevent cross-test leakage
    searchParamsStore.set(new URLSearchParams());

    // Setup fetch mock using vi.stubGlobal for proper cleanup
    fetchMock.mockReset();
    vi.stubGlobal("fetch", routeFetch);

    // The semantic lane settles to nothing unless a test says otherwise.
    // `mockReset` here, not `vi.clearAllMocks()` (afterEach), drops an
    // earlier test's implementation.
    semanticFetch.mockReset();
    semanticFetch.mockImplementation(async () => semanticReply(noneBody));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  describe("Initial Rendering", () => {
    it("should render search form", () => {
      render(<SearchInterface />);

      expect(screen.getByRole("textbox")).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /^zoeken$/i }),
      ).toBeInTheDocument();
    });

    it("should display help text initially when no query", () => {
      render(<SearchInterface />);

      expect(screen.getByText(/niet zeker waar te/i)).toBeInTheDocument();
      // A type-hint chip, unique to the pre-search card.
      expect(screen.getByText("Een spelersnaam")).toBeInTheDocument();
    });

    it("should not display filters initially", () => {
      render(<SearchInterface />);

      expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    });

    it("should not display results initially", () => {
      render(<SearchInterface />);

      expect(screen.queryByText(/resultaten voor/i)).not.toBeInTheDocument();
    });
  });

  describe("Initial Props", () => {
    it("should ignore initialQuery prop when no URL params are present", async () => {
      // URL state takes precedence - initialQuery is intentionally not applied
      render(<SearchInterface initialQuery="initial search" />);

      const input = screen.getByRole("textbox");
      expect(input).toHaveValue("");
    });

    it("should initialize with initialType prop", async () => {
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      setMockSearchParams({ q: "test", type: "article" });

      render(<SearchInterface initialType="article" />);

      // Wait for filters to appear
      await settleSearch();
      await waitFor(() => {
        expect(screen.getByRole("group")).toBeInTheDocument();
      });

      // Article tab should be active
      const articleTab = screen.getByRole("button", { name: /nieuws/i });
      expect(articleTab).toHaveAttribute("aria-pressed", "true");
    });

    it("should respect URL params over initial props", async () => {
      setMockSearchParams({ q: "url query", type: "player" });

      const mockResponse = createMockSearchResponse("url query");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      render(
        <SearchInterface initialQuery="prop query" initialType="article" />,
      );

      const input = screen.getByRole("textbox");
      expect(input).toHaveValue("url query");

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByRole("group")).toBeInTheDocument();
      });

      const playerTab = screen.getByRole("button", { name: /spelers/i });
      expect(playerTab).toHaveAttribute("aria-pressed", "true");
    });
  });

  describe("Search Submission", () => {
    it("should perform search when form is submitted", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          expect.stringContaining("/api/search?q=test"),
          expect.any(Object),
        );
      });
    });

    it("should update URL when search is submitted", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(mockPush).toHaveBeenCalledWith("/zoeken?q=test");
      });
    });

    it("should include type in URL when filter is active", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      setMockSearchParams({ q: "test" });

      render(<SearchInterface />);

      // Wait for search to complete and filters to appear
      await settleSearch();
      await waitFor(() => {
        expect(screen.getByRole("group")).toBeInTheDocument();
      });

      // Click article filter
      const articleTab = screen.getByRole("button", { name: /nieuws/i });
      await user.click(articleTab);

      expect(mockPush).toHaveBeenCalledWith("/zoeken?q=test&type=article");
    });

    it("should trim whitespace from query", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("trimmed");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "  trimmed  ");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          expect.stringContaining("q=trimmed"),
          expect.any(Object),
        );
      });
    });
  });

  describe("Fetch Behavior", () => {
    it("should display loading state during fetch", async () => {
      const user = setupUser();
      const pending = Promise.withResolvers<unknown>();

      fetchMock.mockReturnValueOnce(pending.promise);

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      // Should show loading spinner
      await waitFor(() => {
        expect(screen.getByRole("status")).toBeInTheDocument();
      });

      // Resolve promise
      pending.resolve({
        ok: true,
        json: async () => createMockSearchResponse("test"),
      });

      // Wait for loading to finish
      await settleSearch();
      await waitFor(() => {
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
      });
    });

    it("should display error when fetch fails", async () => {
      const user = setupUser();
      fetchMock.mockRejectedValueOnce(new Error("Network error"));

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/er ging iets mis/i)).toBeInTheDocument();
      });
    });

    it("should display error when response is not ok", async () => {
      const user = setupUser();
      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 500,
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/er ging iets mis/i)).toBeInTheDocument();
      });
    });

    it("should display error when a 200 body is not the route's response (#3878)", async () => {
      const user = setupUser();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      // No `results`/`count`: a cast stored `undefined` and crashed the render.
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ query: "test" }),
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/er ging iets mis/i)).toBeInTheDocument();
      });
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining("does not match the schema"),
      );
      warn.mockRestore();
    });

    it("should display error when the decoder chunk fails to load (#3878)", async () => {
      const user = setupUser();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      failDecoderChunk();
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => createMockSearchResponse("test"),
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/er ging iets mis/i)).toBeInTheDocument();
      });
      warn.mockRestore();
    });

    it("should display error when a 200 body does not parse (#3878)", async () => {
      const user = setupUser();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => {
          throw new SyntaxError("Unexpected token '<'");
        },
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/er ging iets mis/i)).toBeInTheDocument();
      });
      warn.mockRestore();
    });

    it("should not count a search failure that lands after the query was cleared (#3878)", async () => {
      const user = setupUser();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const gate = Promise.withResolvers<void>();
      // Not an `AbortError`: the fake fetch ignores the signal, so only the
      // aborted controller can tell this failure is stale.
      fetchMock.mockReturnValueOnce(
        gate.promise.then(() => {
          throw new TypeError("Failed to fetch");
        }),
      );

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");
      await user.click(screen.getByRole("button", { name: /^zoeken$/i }));
      await waitFor(() => expect(fetchMock).toHaveBeenCalled());

      await user.click(
        screen.getByRole("button", { name: /wis zoekopdracht/i }),
      );
      // Let the clear settle (it aborts the request and resets the state), and
      // only then let the request fail.
      await act(() => vi.advanceTimersByTimeAsync(350));
      window.dataLayer = [];
      gate.resolve();
      await act(() => vi.advanceTimersByTimeAsync(350));

      // The failure state of a request nobody waits for must not be counted.
      expect(screen.queryByText(/er ging iets mis/i)).not.toBeInTheDocument();
      expect(dataLayerEventsNamed("search_failed")).toHaveLength(0);
      warn.mockRestore();
    });

    it("should display results after successful fetch", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/resultaten voor/i)).toBeInTheDocument();
      });
    });

    it("should not fetch when query is less than 2 characters", async () => {
      const user = setupUser();

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "a");

      // Submit button should be disabled
      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      expect(submitButton).toBeDisabled();

      // Attempt submission via Enter key (should be prevented by validation)
      await user.keyboard("{Enter}");

      // Fetch should not have been called due to 2-char minimum validation —
      // neither on submit nor once the typeahead debounce has run out.
      await act(() => vi.advanceTimersByTimeAsync(350));
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("should clear results when query becomes empty", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/resultaten voor/i)).toBeInTheDocument();
      });

      // Clear search
      const clearButton = screen.getByRole("button", {
        name: /wis zoekopdracht/i,
      });
      await user.click(clearButton);

      // Results should be hidden, help text shown
      await settleSearch();
      await waitFor(() => {
        expect(screen.queryByText(/resultaten voor/i)).not.toBeInTheDocument();
        expect(screen.getByText(/niet zeker waar te/i)).toBeInTheDocument();
      });
    });
  });

  describe("Request Cancellation", () => {
    it("should use AbortController for fetch requests", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          expect.any(String),
          expect.objectContaining({
            signal: expect.any(AbortSignal),
          }),
        );
      });
    });

    it("should abort previous request when new search is submitted", async () => {
      const user = setupUser();
      const onFirstAbort = vi.fn();

      // First request that never resolves (manually controlled)
      const firstRequestPromise = new Promise(() => {
        // Never resolves - will be aborted
      });

      fetchMock.mockImplementationOnce((_url, options) => {
        options?.signal?.addEventListener("abort", () => {
          onFirstAbort();
        });
        return firstRequestPromise;
      });

      // Second request returns immediately
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => createMockSearchResponse("second"),
      });

      render(<SearchInterface />);

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });

      // First search - type directly (input is empty initially)
      const input = screen.getByRole("textbox");
      await user.type(input, "first");
      await user.click(submitButton);

      // Wait for the submit button to disable (loading started) — the input
      // itself stays enabled now (ZOEK-2 typeahead).
      await waitFor(() => {
        expect(submitButton).toBeDisabled();
      });

      // Clear via clear button and type second query
      const clearButton = screen.getByRole("button", {
        name: /wis zoekopdracht/i,
      });
      await user.click(clearButton);

      await user.type(input, "second");
      await user.click(submitButton);

      // First request should be aborted when second request starts
      await waitFor(() => {
        expect(onFirstAbort).toHaveBeenCalled();
      });
    });

    it("should not update state when request is aborted", async () => {
      const user = setupUser();

      // Mock that throws AbortError
      fetchMock.mockImplementationOnce(() => {
        const error = new Error("Aborted");
        error.name = "AbortError";
        throw error;
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      // Let the aborted fetch settle before asserting an absence — a negative
      // `waitFor` passes on its first, synchronous check.
      await act(() => vi.advanceTimersByTimeAsync(350));

      // Should not display error for aborted request
      expect(screen.queryByText(/er ging iets mis/i)).not.toBeInTheDocument();
    });

    it("should abort in-flight request on unmount", async () => {
      const user = setupUser();
      const captured: { signal?: AbortSignal } = {};

      fetchMock.mockImplementationOnce(
        (_url: string, options?: RequestInit) => {
          captured.signal = options?.signal as AbortSignal;
          return new Promise(() => {}); // never resolves
        },
      );

      const { unmount } = render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");
      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(captured.signal).toBeDefined();
      });

      unmount();

      expect(captured.signal!.aborted).toBe(true);
    });
  });

  describe("Filter Changes", () => {
    it("should update URL when filter is changed", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      setMockSearchParams({ q: "test" });

      render(<SearchInterface />);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByRole("group")).toBeInTheDocument();
      });

      const articleTab = screen.getByRole("button", { name: /nieuws/i });
      await user.click(articleTab);

      expect(mockPush).toHaveBeenCalledWith("/zoeken?q=test&type=article");
    });

    it("should not refetch when filter is changed", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      setMockSearchParams({ q: "test" });

      render(<SearchInterface />);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByRole("group")).toBeInTheDocument();
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);

      const articleTab = screen.getByRole("button", { name: /nieuws/i });
      await user.click(articleTab);

      // Should still only have 1 fetch call (no refetch)
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("should remove type from URL when 'all' filter is selected", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      setMockSearchParams({ q: "test", type: "article" });

      render(<SearchInterface />);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByRole("group")).toBeInTheDocument();
      });

      const allTab = screen.getByRole("button", { name: /alles/i });
      await user.click(allTab);

      expect(mockPush).toHaveBeenCalledWith("/zoeken?q=test");
    });

    it("does not fire search_filter_changed or push the URL when the active chip is re-pressed (dedup guard, #2449)", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      setMockSearchParams({ q: "test" });

      render(<SearchInterface />);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByRole("group")).toBeInTheDocument();
      });

      // "Alles" is already active (no ?type= param) → re-pressing it is a
      // no-op: no analytics event, no URL push.
      const allTab = screen.getByRole("button", { name: /alles/i });
      await user.click(allTab);

      expect(dataLayerEventsNamed("search_filter_changed")).toHaveLength(0);
      expect(mockPush).not.toHaveBeenCalled();
    });

    it("still fires exactly one search_filter_changed carrying the new type when a different type is selected (#2449)", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      setMockSearchParams({ q: "test" });

      render(<SearchInterface />);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByRole("group")).toBeInTheDocument();
      });

      const articleTab = screen.getByRole("button", { name: /nieuws/i });
      await user.click(articleTab);

      const filterChangedCalls = dataLayerEventsNamed("search_filter_changed");
      expect(filterChangedCalls).toEqual([
        { event: "search_filter_changed", filter_type: "article" },
      ]);
      expect(mockPush).toHaveBeenCalledWith("/zoeken?q=test&type=article");
    });
  });

  describe("URL Synchronization", () => {
    it("should initialize state from URL params on mount", async () => {
      setMockSearchParams({ q: "initial", type: "article" });

      const mockResponse = createMockSearchResponse("initial");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      render(<SearchInterface />);

      // Should initialize input with URL query
      await waitFor(() => {
        expect(screen.getByRole("textbox")).toHaveValue("initial");
      });

      // Should perform search with URL query
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("q=initial"),
        expect.any(Object),
      );

      // Should initialize filter with URL type
      await settleSearch();
      await waitFor(() => {
        expect(screen.getByRole("group")).toBeInTheDocument();
      });

      const articleTab = screen.getByRole("button", { name: /nieuws/i });
      expect(articleTab).toHaveAttribute("aria-pressed", "true");
    });

    it("should validate type param from URL", async () => {
      setMockSearchParams({ q: "test", type: "invalid" });

      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      render(<SearchInterface />);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByRole("group")).toBeInTheDocument();
      });

      // Should default to 'all' for invalid type
      const allTab = screen.getByRole("button", { name: /alles/i });
      expect(allTab).toHaveAttribute("aria-pressed", "true");
    });
  });

  describe("Loading States", () => {
    it("disables the submit button during loading; the input stays enabled (ZOEK-2)", async () => {
      const user = setupUser();
      const pending = Promise.withResolvers<unknown>();

      fetchMock.mockReturnValueOnce(pending.promise);

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      // Submit disables during the fetch, but the input must stay enabled so a
      // debounced typeahead doesn't blur the field mid-type.
      await waitFor(() => {
        expect(submitButton).toBeDisabled();
      });
      expect(input).not.toBeDisabled();

      pending.resolve({
        ok: true,
        json: async () => createMockSearchResponse("test"),
      });

      await waitFor(() => {
        expect(submitButton).not.toBeDisabled();
      });
    });

    it("keeps the search field focused while a debounced auto-search loads (ZOEK-2)", async () => {
      const user = setupUser();
      // Every fetch hangs so isLoading stays true through the typing window.
      const pending = new Promise(() => {});
      fetchMock.mockReturnValue(pending);

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      // Typing focuses the field; the SearchForm debounce (350ms) then fires the
      // auto-search, flipping isLoading WHILE the field is focused — and crucially
      // without a click that would hand focus off to a button.
      await user.type(input, "test");
      expect(input).toHaveFocus();

      // The debounced auto-search fires a request.
      await waitFor(() => expect(fetchMock).toHaveBeenCalled());

      // Regression guard (ZOEK-2): during loading the field must stay enabled AND
      // keep focus — disabling it (the old behaviour) blurred the typeahead
      // mid-type. This fails if focus is lost during the isLoading transition.
      expect(input).not.toBeDisabled();
      expect(input).toHaveFocus();

      // …and the user can keep typing without interruption.
      await user.type(input, "x");
      expect(input).toHaveValue("testx");
      expect(input).toHaveFocus();
    });

    it("should show spinner during loading", async () => {
      const user = setupUser();
      // Promise intentionally left unresolved - AbortController cleanup
      // on test teardown prevents post-test state update warnings
      const promise = new Promise(() => {});

      fetchMock.mockReturnValueOnce(promise);

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByRole("status")).toBeInTheDocument();
      });
    });

    it("should hide spinner after loading completes", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await settleSearch();
      await waitFor(() => {
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
      });
    });
  });

  describe("Error Handling", () => {
    it("should clear error when new search is started", async () => {
      const user = setupUser();

      // First search fails
      fetchMock.mockRejectedValueOnce(new Error("Network error"));

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/er ging iets mis/i)).toBeInTheDocument();
      });

      // Second search succeeds
      const mockResponse = createMockSearchResponse("test2");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      await user.clear(input);
      await user.type(input, "test2");
      await user.click(submitButton);

      await settleSearch();
      await waitFor(() => {
        expect(screen.queryByText(/er ging iets mis/i)).not.toBeInTheDocument();
      });
    });
  });

  describe("Failed search — semantic-answer suppression & search_failed (#2824)", () => {
    // The REAL request order (review finding on the first version of this
    // PR): the semantic POST debounces 300ms before it even starts
    // (`useSemanticSearch`), so on a genuine lexical failure `augment` is
    // still "pending" — not yet "answer"/"related"/"none" — when `error`
    // first goes true. Every scenario below drives the mock through that
    // same sequence: hold the semantic request ("pending"), let the lexical
    // fetch fail and settle, assert the notice/event both wait, THEN answer
    // the semantic request and assert the outcome. A test that starts `augment`
    // already settled (the shape the previous version of this file used)
    // would pass against a component that gets the ordering wrong — this is
    // exactly how that regression shipped.
    //
    // Round 3: while waiting, the results-slot spinner (`role="status"`)
    // stays up instead of leaving a bare gap — so it can no longer be used
    // to detect "the lexical fetch has settled" (it's visible through both
    // `isLoading` and the wait that follows). `submitFailingSearch` below
    // waits on the submit button re-enabling instead, which only happens
    // once the lexical fetch settles either way, and asserts the spinner
    // is still up and the notice/event are still absent at that point. Each
    // scenario then asserts the spinner is gone once `augment` settles.
    const failedSearchCalls = () => dataLayerEventsNamed("search_failed");

    const submitFailingSearch = async (user: ReturnType<typeof setupUser>) => {
      fetchMock.mockRejectedValueOnce(new Error("Network error"));
      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");
      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      // The results-area spinner (`role="status"`) now stays up through
      // BOTH `isLoading` and the post-failure `awaitingSemantic` wait — by
      // design, so there's no gap or flash between them (#2824 review,
      // round 3) — so its presence alone can't distinguish "still fetching"
      // from "lexical failed, waiting on the semantic lane". The submit
      // button can: `<SearchForm isLoading>` is deliberately NOT wired to
      // `awaitingSemantic` (the form must stay usable/retriable through the
      // wait), so it re-enables the instant the lexical fetch settles,
      // whichever way, while the spinner is still showing. That's the
      // signal this waits on.
      await settleSearch();
      await waitFor(() => {
        expect(submitButton).toBeEnabled();
      });

      // `error` is now true, but the semantic lane (its request still held)
      // hasn't settled — the spinner must still be up, and neither the
      // notice nor the count may appear yet.
      expect(screen.getByRole("status")).toBeInTheDocument();
      expect(screen.queryByText(/er ging iets mis/i)).not.toBeInTheDocument();
      expect(failedSearchCalls()).toHaveLength(0);
    };

    /** Answer the held semantic request; the real hook's own `setState`
     * re-renders the otherwise-idle component, without touching
     * `error`/`isLoading`/`query`. */
    const settleAugment = async (
      release: ReturnType<typeof holdSemantic>,
      reply: ReturnType<typeof semanticReply>,
    ) => {
      await act(async () => release(reply));
    };

    it("suppresses the failure notice once the semantic lane settles to a high-confidence answer, and still counts the failure", async () => {
      const user = setupUser();
      const release = holdSemantic();
      await submitFailingSearch(user);

      await settleAugment(
        release,
        semanticReply(answerBody("Het eerste elftal speelt zaterdag om 15u.")),
      );

      // The answer card carries the visitor — it and the filters render
      // unchanged (AC bullet 1).
      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText("Slim antwoord")).toBeInTheDocument();
      });
      expect(screen.getByRole("group")).toBeInTheDocument();

      // The wait is over — the spinner is gone, replaced by the answer.
      expect(screen.queryByRole("status")).not.toBeInTheDocument();

      // The failure notice never rendered, at any point in the sequence.
      expect(screen.queryByText(/er ging iets mis/i)).not.toBeInTheDocument();

      // The failure is still counted, with the TRUE answer_shown value —
      // not the `false` it would have carried had this fired while
      // "pending".
      await settleSearch();
      await waitFor(() => {
        expect(failedSearchCalls()).toHaveLength(1);
      });
      expect(failedSearchCalls()).toEqual([
        {
          event: "search_failed",
          query_text: "test",
          query_length: 4,
          answer_shown: true,
        },
      ]);
    });

    it("renders the failure notice, once settled, when the semantic lane has no high-confidence answer", async () => {
      const user = setupUser();
      const release = holdSemantic();
      await submitFailingSearch(user);

      // The semantic lane resolved but scored below the "answer" threshold
      // (`useSemanticAugment`'s `related`/`none` split).
      await settleAugment(release, semanticReply(noneBody));

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/er ging iets mis/i)).toBeInTheDocument();
      });
      expect(screen.queryByText("Slim antwoord")).not.toBeInTheDocument();
      // The wait is over — the spinner is gone, replaced by the notice.
      expect(screen.queryByRole("status")).not.toBeInTheDocument();

      await settleSearch();
      await waitFor(() => {
        expect(failedSearchCalls()).toHaveLength(1);
      });
      expect(failedSearchCalls()).toEqual([
        {
          event: "search_failed",
          query_text: "test",
          query_length: 4,
          answer_shown: false,
        },
      ]);
    });

    it("renders the failure notice, once settled, when both the lexical and semantic lanes are down", async () => {
      const user = setupUser();
      const release = holdSemantic();
      await submitFailingSearch(user);

      // The semantic lane's own fetch failing settles to `{ kind: "none" }`
      // too (`useSemanticAugment`'s documented "POST error / 503 → none"
      // fallback, and `useSemanticSearch`'s `catch` sets `executedQuery`
      // just like its success path does) — the real 503 this time.
      vi.spyOn(console, "warn").mockImplementation(() => {});
      await settleAugment(
        release,
        semanticReply({ error: "semantic search unavailable" }, 503),
      );

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/er ging iets mis/i)).toBeInTheDocument();
      });
      // The wait is over — the spinner is gone, replaced by the notice.
      expect(screen.queryByRole("status")).not.toBeInTheDocument();

      await settleSearch();
      await waitFor(() => {
        expect(failedSearchCalls()).toHaveLength(1);
      });
      expect(failedSearchCalls()).toEqual([
        {
          event: "search_failed",
          query_text: "test",
          query_length: 4,
          answer_shown: false,
        },
      ]);
    });

    it("never suppresses the notice for the low-confidence 'Gerelateerd' lane", async () => {
      const user = setupUser();
      const release = holdSemantic();
      await submitFailingSearch(user);

      await settleAugment(release, semanticReply(relatedBody));

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/er ging iets mis/i)).toBeInTheDocument();
      });
      // The wait is over — the spinner is gone, replaced by the notice
      // (alongside "Gerelateerd", which never suppresses it).
      expect(screen.getByText("Kalender")).toBeInTheDocument();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      await settleSearch();
      await waitFor(() => {
        expect(failedSearchCalls()).toHaveLength(1);
      });
      expect(failedSearchCalls()).toEqual([
        {
          event: "search_failed",
          query_text: "test",
          query_length: 4,
          answer_shown: false,
        },
      ]);
    });

    it("fires search_failed exactly once per failed search, across the semantic lane settling", async () => {
      const release = holdSemantic();
      const user = setupUser();
      await submitFailingSearch(user);

      await settleAugment(release, semanticReply(noneBody));

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/er ging iets mis/i)).toBeInTheDocument();
      });
      // The wait is over — the spinner is gone, replaced by the notice.
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      await settleSearch();
      await waitFor(() => {
        expect(failedSearchCalls()).toHaveLength(1);
      });
      expect(failedSearchCalls()[0]).toEqual({
        event: "search_failed",
        query_text: "test",
        query_length: 4,
        answer_shown: false,
      });

      // Nothing re-fires once the lane has settled and the page is idle.
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(failedSearchCalls()).toHaveLength(1);
    });
  });

  describe("Results Display", () => {
    it("should show filters when results are loaded", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByRole("group")).toBeInTheDocument();
      });
    });

    it("should pass correct counts to filters", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("test");
      // Mock response has specific counts from mockSearchResults
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      // The filters render while the fetch is still loading, with zero counts —
      // wait for the results, not for the group.
      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/resultaten voor/i)).toBeInTheDocument();
      });

      // Verify total count is displayed on the "Alles" tab
      const tablist = screen.getByRole("group");
      const allesTab = within(tablist).getByRole("button", { name: /alles/i });
      expect(
        within(allesTab).getByText(mockResponse.count.toString()),
      ).toBeInTheDocument();
    });
  });

  describe("Conditional Rendering", () => {
    it("should show help text when query is empty", () => {
      render(<SearchInterface />);

      expect(screen.getByText(/niet zeker waar te/i)).toBeInTheDocument();
    });

    it("should show help text when query is 1 character", async () => {
      const user = setupUser();

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "a");

      expect(screen.getByText(/niet zeker waar te/i)).toBeInTheDocument();
    });

    it("should hide help text when query is 2+ characters", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("ab");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "ab");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await settleSearch();
      await waitFor(() => {
        expect(
          screen.queryByText(/niet zeker waar te/i),
        ).not.toBeInTheDocument();
      });
    });

    it("should not show results during loading", async () => {
      const user = setupUser();
      // Promise intentionally left unresolved - AbortController cleanup
      // on test teardown prevents post-test state update warnings
      const promise = new Promise(() => {});

      fetchMock.mockReturnValueOnce(promise);

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByRole("status")).toBeInTheDocument();
      });

      expect(screen.queryByText(/resultaten voor/i)).not.toBeInTheDocument();
    });

    it("should not show results when error occurs", async () => {
      const user = setupUser();
      fetchMock.mockRejectedValueOnce(new Error("Network error"));

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/er ging iets mis/i)).toBeInTheDocument();
      });

      expect(screen.queryByText(/resultaten voor/i)).not.toBeInTheDocument();
    });
  });

  describe("Integration", () => {
    it("should complete full search flow", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("football");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      render(<SearchInterface />);

      // 1. Type query
      const input = screen.getByRole("textbox");
      await user.type(input, "football");

      // 2. Submit search
      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      // 3. Wait for results
      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/resultaten voor/i)).toBeInTheDocument();
      });

      // 4. Verify URL was updated
      expect(mockPush).toHaveBeenCalledWith("/zoeken?q=football");

      // 5. Verify fetch was called
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("q=football"),
        expect.any(Object),
      );

      // 6. Verify filters are shown
      expect(screen.getByRole("group")).toBeInTheDocument();
    });

    it("should handle search, filter, then new search", async () => {
      const user = setupUser();

      // First search
      const mockResponse1 = createMockSearchResponse("first");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse1,
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "first");

      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByRole("group")).toBeInTheDocument();
      });

      // Change filter
      const articleTab = screen.getByRole("button", { name: /nieuws/i });
      await user.click(articleTab);

      expect(mockPush).toHaveBeenCalledWith("/zoeken?q=first&type=article");

      // Second search
      const mockResponse2 = createMockSearchResponse("second");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse2,
      });

      await user.clear(input);
      await user.type(input, "second");
      await user.click(submitButton);

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledTimes(2);
      });

      // Article filter should still be active
      expect(mockPush).toHaveBeenLastCalledWith(
        "/zoeken?q=second&type=article",
      );
    });
  });

  describe("Filter/query race regressions (PR #2783 review, finding 1)", () => {
    afterEach(() => {
      window.location.search = "";
    });

    it("does not silently drop a filter click made before the previous push's useSearchParams() catches up (1a)", async () => {
      const user = setupUser();
      setMockSearchParams({ q: "test" });

      render(<SearchInterface />);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByRole("group")).toBeInTheDocument();
      });

      // First click: "all" -> "article". The mock's `push` now reactively
      // updates `useSearchParams()` (#2784), but the dedup guard in
      // `handleFilterChange` compares against the component's own
      // `activeType` state, never a value re-derived from the URL — so this
      // still exercises the thing the test is actually about.
      await user.click(screen.getByRole("button", { name: /nieuws/i }));
      expect(mockPush).toHaveBeenCalledTimes(1);

      // Second click, before the first "commits": "article" -> "all" again.
      // A dedup guard comparing against the hook's still-stale internal
      // value must not mistake this for a no-op.
      await user.click(screen.getByRole("button", { name: /alles/i }));

      expect(mockPush).toHaveBeenCalledTimes(2);
      expect(mockPush).toHaveBeenLastCalledWith(
        expect.not.stringContaining("type="),
      );
    });

    it("does not let a stale address bar clobber the query just submitted, when a filter click follows it (1b)", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("nieuw");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "nieuw");
      await user.click(screen.getByRole("button", { name: /^zoeken$/i }));

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByRole("group")).toBeInTheDocument();
      });

      // Simulate a real router.push whose address-bar update hasn't landed
      // yet: the component has already moved on to "nieuw" (query state),
      // but window.location.search still reports the previous query.
      window.location.search = "q=oud";

      await user.click(screen.getByRole("button", { name: /nieuws/i }));

      const [lastUrl] = mockPush.mock.calls.at(-1)!;
      expect(new URLSearchParams(String(lastUrl).split("?")[1]).get("q")).toBe(
        "nieuw",
      );
    });
  });

  describe("Double-fetch guard on submit and typeahead (#2784)", () => {
    // Bug: `handleSearch`'s direct `performSearch(searchQuery)` call and the
    // `router.push` it also triggers both end up requesting the same query —
    // the push reactively changes what `useSearchParams()` returns, which
    // retriggers the component's own URL-watching effect. Went untested
    // because the old `next/navigation` mock never fed `push` back into
    // `useSearchParams()` (see the mock block at the top of this file).

    it("issues exactly one fetch when a search is submitted", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");
      await user.click(screen.getByRole("button", { name: /^zoeken$/i }));

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/resultaten voor/i)).toBeInTheDocument();
      });

      // Run the clock past the debounce the typing armed, so a duplicate
      // typeahead fetch would have landed.
      await act(() => vi.advanceTimersByTimeAsync(350));
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("issues exactly one fetch for a 350ms typeahead pause", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("typeah");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      // No Enter / submit click — SearchForm's own 350ms debounce fires
      // `onSearch` once typing stops (ZOEK-2).
      await user.type(input, "typeah");

      // The debounce, on the fake clock: nothing at 349ms, the fetch at 350ms.
      await act(() => vi.advanceTimersByTimeAsync(349));
      expect(fetchMock).not.toHaveBeenCalled();
      await act(() => vi.advanceTimersByTimeAsync(1));
      expect(fetchMock).toHaveBeenCalled();

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/resultaten voor/i)).toBeInTheDocument();
      });

      // Run the clock another full debounce, so a redundant, effect-driven
      // second fetch would have landed before the final count.
      await act(() => vi.advanceTimersByTimeAsync(350));
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("retries with a fresh fetch when the identical query is resubmitted after a failed search", async () => {
      const user = setupUser();
      fetchMock.mockRejectedValueOnce(new Error("Network error"));

      render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");
      const submitButton = screen.getByRole("button", { name: /^zoeken$/i });
      await user.click(submitButton);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/er ging iets mis/i)).toBeInTheDocument();
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // The only retry a visitor has: no retry button on the error state, so
      // pressing "Zoeken" again with the identical query is it. This is
      // exactly the regression that ruled out having `handleSearch` stop
      // calling `performSearch` directly — in REAL Next.js, `router.push` to
      // an unchanged URL is a `replaceState` (no history entry, no
      // `useSearchParams()` change), so the URL-watching effect would never
      // re-fire and this retry would silently do nothing. This mock doesn't
      // literally implement that replaceState no-op (`mockPush` always hands
      // the store a fresh `URLSearchParams`) — this test instead passes
      // because `currentUrlQueryValue` is a derived *string*, and React's
      // effect-dependency comparison is by value, so an unchanged "q" never
      // looks like a change to the effect either way.
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      await user.click(submitButton);

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledTimes(2);
      });
      await settleSearch();
      await waitFor(() => {
        expect(screen.queryByText(/er ging iets mis/i)).not.toBeInTheDocument();
      });
    });

    it("searches again for each query across browser back/forward between two different queries", async () => {
      setMockSearchParams({ q: "first" });
      const firstResponse = createMockSearchResponse("first");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => firstResponse,
      });

      render(<SearchInterface />);

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          expect.stringContaining("q=first"),
          expect.any(Object),
        );
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      // Let the fetch's promise chain (and the results-tracking effect it
      // feeds) fully settle before moving on — otherwise a floating
      // microtask from this stage can land its `setResults`/tracking call
      // during a LATER test instead of this one.
      await settleSearch();
      await waitFor(() => {
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
      });

      // Simulate browser "back" to a different query — a URL change that
      // happens WITHOUT the component ever calling `router.push` itself.
      const secondResponse = createMockSearchResponse("second");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => secondResponse,
      });
      act(() => {
        setMockSearchParams({ q: "second" });
      });

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          expect.stringContaining("q=second"),
          expect.any(Object),
        );
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      await settleSearch();
      await waitFor(() => {
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
      });

      // Simulate browser "forward" back to the first query.
      const thirdResponse = createMockSearchResponse("first");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => thirdResponse,
      });
      act(() => {
        setMockSearchParams({ q: "first" });
      });

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledTimes(3);
      });
      expect(fetchMock).toHaveBeenLastCalledWith(
        expect.stringContaining("q=first"),
        expect.any(Object),
      );
      await settleSearch();
      await waitFor(() => {
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
      });
    });

    it("recovers under React StrictMode's dev-only mount→cleanup→remount cycle instead of spinning forever (#2784 review)", async () => {
      // StrictMode preserves refs across its synthetic
      // mount→cleanup→remount: pass 1's mount effect starts a fetch and sets
      // `lastRequestedQueryRef`; the cleanup effect then aborts that
      // in-flight request; pass 2's mount effect re-runs the URL-watching
      // effect. Without resetting the ref on that abort, pass 2 sees the
      // query as already "covered" and skips re-fetching — the aborted
      // request's own `finally` never clears `isLoading` either, so the
      // page is stuck on the spinner forever. Production builds don't
      // double-invoke, so this never reaches a visitor — but it breaks the
      // page in local dev and on every Fast Refresh of this file.
      setMockSearchParams({ q: "test" });
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => mockResponse,
      });

      render(
        <StrictMode>
          <SearchInterface />
        </StrictMode>,
      );

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/resultaten voor/i)).toBeInTheDocument();
      });
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });
  });

  describe("Results-tracking effect on a no-op re-render (#2913)", () => {
    // The URL-preset mount path emits a spurious `search_no_results` before
    // the fetch settles — a separate defect, tracked as #2918. These tests
    // drive the component through type-and-submit so they exercise the
    // render-loop path this ticket fixes.
    it("does not re-fire search_results_shown when nothing about the results, query, filter or load state changed", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      const { rerender } = render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");
      await user.click(screen.getByRole("button", { name: /^zoeken$/i }));

      const resultsShownCalls = () =>
        dataLayerEventsNamed("search_results_shown");

      await settleSearch();
      await waitFor(() => {
        expect(resultsShownCalls()).toHaveLength(1);
      });
      expect(resultsShownCalls()).toEqual([
        {
          event: "search_results_shown",
          results_count: mockResponse.count,
          query_text: "test",
        },
      ]);

      // Force a re-render of the same instance with no change to the query,
      // the result set, the active type filter, or the loading/error state —
      // e.g. a parent re-render, or any unrelated state update elsewhere in
      // the tree. Before the fix, `useSearchAnalytics()`'s freshly-allocated
      // return object was in the effect's dep array, so this alone re-fired
      // the event.
      rerender(<SearchInterface />);

      expect(resultsShownCalls()).toHaveLength(1);
    });

    it("does not re-fire search_no_results when nothing about the results, query, filter or load state changed", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("nothing", []);
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      const { rerender } = render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "nothing");
      await user.click(screen.getByRole("button", { name: /^zoeken$/i }));

      const noResultsCalls = () => dataLayerEventsNamed("search_no_results");

      await settleSearch();
      await waitFor(() => {
        expect(noResultsCalls()).toHaveLength(1);
      });
      expect(noResultsCalls()).toEqual([
        {
          event: "search_no_results",
          query_text: "nothing",
          query_length: "nothing".length,
        },
      ]);

      rerender(<SearchInterface />);

      expect(noResultsCalls()).toHaveLength(1);
    });

    it("still re-reports exactly once when switching to a different type filter", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      const { rerender } = render(<SearchInterface />);

      const input = screen.getByRole("textbox");
      await user.type(input, "test");
      await user.click(screen.getByRole("button", { name: /^zoeken$/i }));

      const resultsShownCalls = () =>
        dataLayerEventsNamed("search_results_shown");

      await settleSearch();
      await waitFor(() => {
        expect(resultsShownCalls()).toHaveLength(1);
      });

      const articleCount = mockResponse.results.filter(
        (result) => result.type === "article",
      ).length;
      const articleTab = screen.getByRole("button", { name: /nieuws/i });
      await user.click(articleTab);

      // Settle on a DOM signal unrelated to the tracked call count (the tab's
      // pressed state, which commits in the same render as the effect) rather
      // than waiting for `resultsShownCalls()` to reach 2 — polling the count
      // itself would resolve the instant it hits 2 and never notice a third,
      // spurious call landing a render later.
      await waitFor(() => {
        expect(articleTab).toHaveAttribute("aria-pressed", "true");
      });

      // Force one more no-op re-render (same pattern as the two tests above)
      // to catch a spurious call landing a render after the filter change
      // settles, not just one racing the `waitFor` above.
      rerender(<SearchInterface />);

      expect(resultsShownCalls()).toHaveLength(2);
      expect(resultsShownCalls().at(-1)).toEqual({
        event: "search_results_shown",
        results_count: articleCount,
        query_text: "test",
      });
    });
  });

  describe("Results-tracking effect on the URL-preset mount path (#2918)", () => {
    // A shared link, a page refresh, or a back/forward into `/zoeken?q=...`
    // mounts (or re-syncs) with `query` already set from the URL, but before
    // the mount-fetch effect has even run. On that first commit `results` is
    // still its initial `[]`, `isLoading` is still `false`, and `error` is
    // still `false` — indistinguishable from a settled empty result set. The
    // #2913 tests above deliberately drive the component through
    // type-and-submit, where `handleSearch` sets `isLoading` synchronously in
    // the same tick as `query`, so they never exercise this window.
    const noResultsCalls = () => dataLayerEventsNamed("search_no_results");
    const resultsShownCalls = () =>
      dataLayerEventsNamed("search_results_shown");

    it("emits no search_no_results at all when the URL-preset query has results", async () => {
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      setMockSearchParams({ q: "test" });
      render(<SearchInterface />);

      await settleSearch();
      await waitFor(() => {
        expect(resultsShownCalls()).toHaveLength(1);
      });
      expect(resultsShownCalls()).toEqual([
        {
          event: "search_results_shown",
          results_count: mockResponse.count,
          query_text: "test",
        },
      ]);
      expect(noResultsCalls()).toHaveLength(0);
    });

    it("emits exactly one search_no_results, after the fetch settles, when the URL-preset query has no results", async () => {
      const mockResponse = createMockSearchResponse("nothing", []);
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      setMockSearchParams({ q: "nothing" });
      render(<SearchInterface />);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/geen treffers/i)).toBeInTheDocument();
      });

      expect(noResultsCalls()).toEqual([
        {
          event: "search_no_results",
          query_text: "nothing",
          query_length: "nothing".length,
        },
      ]);
    });

    it("does not double-fire under React StrictMode's dev-only mount→cleanup→remount cycle", async () => {
      const mockResponse = createMockSearchResponse("nothing", []);
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => mockResponse,
      });

      setMockSearchParams({ q: "nothing" });
      render(
        <StrictMode>
          <SearchInterface />
        </StrictMode>,
      );

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/geen treffers/i)).toBeInTheDocument();
      });

      expect(noResultsCalls()).toHaveLength(1);
    });

    it("does not emit a bogus search_no_results for the stale-results commit when back/forward lands on a different query", async () => {
      const firstResponse = createMockSearchResponse("first");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => firstResponse,
      });

      setMockSearchParams({ q: "first" });
      render(<SearchInterface />);

      await settleSearch();
      await waitFor(() => {
        expect(resultsShownCalls()).toHaveLength(1);
      });

      // Simulate browser back/forward to a query this component never
      // fetched before, without ever going through `handleSearch` (so
      // `isLoading` is not set synchronously in the same tick as `query`).
      const secondResponse = createMockSearchResponse("second", []);
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => secondResponse,
      });
      act(() => {
        setMockSearchParams({ q: "second" });
      });

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/geen treffers/i)).toBeInTheDocument();
      });

      // Exactly one no-results event for "second" — never one for "first"'s
      // stale (non-empty) results mislabelled under the new query text, and
      // never a spurious extra firing from the render where `query` had
      // already moved to "second" but `results` had not yet caught up.
      expect(noResultsCalls()).toEqual([
        {
          event: "search_no_results",
          query_text: "second",
          query_length: "second".length,
        },
      ]);
    });

    it("does not resurrect a stale search_no_results after the query drops below the 2-char threshold and returns to a previously-settled query", async () => {
      const user = setupUser();
      const mockResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      });

      setMockSearchParams({ q: "test" });
      render(<SearchInterface />);

      await settleSearch();
      await waitFor(() => {
        expect(resultsShownCalls()).toHaveLength(1);
      });

      // Drop below the 2-char threshold — the clear button routes through
      // `handleSearch("")`, which hits `performSearch`'s short-query reset
      // branch. That branch resets `results`/`isLoading`/`error` but (before
      // the fix) leaves `lastSettledQuery` at "test".
      const clearButton = screen.getByRole("button", {
        name: /wis zoekopdracht/i,
      });
      await user.click(clearButton);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/niet zeker waar te/i)).toBeInTheDocument();
      });

      // Return to the exact same, previously-settled query — e.g. browser
      // forward — without ever going through `handleSearch` again, so
      // nothing re-primes `lastSettledQuery` before this commit lands.
      const secondResponse = createMockSearchResponse("test");
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => secondResponse,
      });
      act(() => {
        setMockSearchParams({ q: "test" });
      });

      await settleSearch();
      await waitFor(() => {
        expect(resultsShownCalls()).toHaveLength(2);
      });

      // Zero search_no_results anywhere in this sequence — the bug fires it
      // on the commit BEFORE the refetch settles, so asserting only at the
      // end (after the correct event lands) would miss it.
      expect(noResultsCalls()).toHaveLength(0);
    });
  });

  describe("Re-search keeps the old results on screen (#3396)", () => {
    // The dimmed, busy wrapper around the list. Its parent is the undimmed
    // `relative` host the floating scarf also sits in.
    const resultsRegion = () =>
      screen.getByText(/resultaten voor/i).closest("div.space-y-6")!
        .parentElement!;

    /**
     * Settle a first search for "first", then start a second that never
     * resolves. `beforeReSearch` runs once the first list is on screen;
     * `onCommit` sees every commit (a `<Profiler>` around the page).
     */
    const startReSearch = async ({
      beforeReSearch,
      onCommit = () => {},
    }: {
      beforeReSearch?: () => Promise<void>;
      onCommit?: () => void;
    } = {}) => {
      setMockSearchParams({ q: "first" });
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => createMockSearchResponse("first"),
      });
      const view = render(
        <Profiler id="search-interface" onRender={onCommit}>
          <SearchInterface />
        </Profiler>,
      );
      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/resultaten voor/i)).toBeInTheDocument();
      });
      await beforeReSearch?.();

      const second = Promise.withResolvers<unknown>();
      fetchMock.mockReturnValueOnce(second.promise);
      act(() => {
        setMockSearchParams({ q: "second" });
      });
      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledTimes(2);
      });
      return { resolveSecond: second.resolve, ...view };
    };

    it("shows the centred scarf at once on a first search: there is nothing to keep", async () => {
      setMockSearchParams({ q: "first" });
      fetchMock.mockReturnValueOnce(new Promise(() => {}));
      render(<SearchInterface />);

      await waitFor(() => {
        expect(screen.getByRole("status")).toBeInTheDocument();
      });
      expect(screen.queryByText(/resultaten voor/i)).not.toBeInTheDocument();
    });

    it("keeps the old list mounted, busy and dimmed after the delay, rows still usable", async () => {
      await startReSearch();

      const region = resultsRegion();
      expect(region).toHaveAttribute("aria-busy", "true");
      // Dim at the Chrome speed, after the 150ms delay — CSS only, so the
      // transition classes are the contract (jsdom runs no transitions).
      expect(region).toHaveClass(
        "opacity-50",
        "transition-opacity",
        "delay-150",
        "duration-150",
        "ease-out",
      );
      // Nothing blocks the rows: the dim is not an overlay.
      expect(screen.getAllByRole("link").length).toBeGreaterThan(0);
      expect(region).not.toHaveClass("pointer-events-none");
    });

    it("keeps naming the query the old rows answered, not the one typed since", async () => {
      await startReSearch();

      expect(screen.getByText("first")).toBeInTheDocument();
      expect(screen.queryByText("second")).not.toBeInTheDocument();
    });

    it("floats the scarf over the list after the same 150ms delay, adding no height", async () => {
      await startReSearch();

      expect(screen.queryByRole("status")).not.toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(149);
      });
      expect(screen.queryByRole("status")).not.toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(1);
      });
      const scarf = screen.getByRole("status");
      expect(scarf.parentElement).toHaveClass(
        "absolute",
        "pointer-events-none",
      );
      // Floats over the list from an undimmed, non-busy host: a sibling of
      // the dimmed wrapper, so it renders at full strength and its status is
      // not announced from inside a busy region.
      const host = resultsRegion().parentElement!;
      expect(host).toHaveClass("relative");
      expect(host).toContainElement(scarf);
      expect(resultsRegion()).not.toContainElement(scarf);
      expect(scarf.closest("[aria-busy]")).toBeNull();
      expect(scarf.closest(".opacity-50")).toBeNull();
    });

    it("swaps the new list in at full opacity the moment it arrives: no fade-in", async () => {
      const { resolveSecond } = await startReSearch();
      act(() => {
        vi.advanceTimersByTime(150);
      });

      await act(async () => {
        resolveSecond({
          ok: true,
          json: async () => createMockSearchResponse("second"),
        });
      });

      await settleSearch();
      await waitFor(() => {
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
      });
      const region = resultsRegion();
      expect(region).not.toHaveAttribute("aria-busy");
      expect(region?.className).not.toMatch(
        /opacity|transition|delay|duration/,
      );
      expect(screen.getByText("second")).toBeInTheDocument();
    });

    it("drops the old list for the failure notice at once when the re-search fails", async () => {
      await startReSearch();
      // Supersede the pending second request with one that fails.
      fetchMock.mockRejectedValueOnce(new Error("Network error"));
      act(() => {
        setMockSearchParams({ q: "third" });
      });

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/er ging iets mis/i)).toBeInTheDocument();
      });
      expect(screen.queryByText(/resultaten voor/i)).not.toBeInTheDocument();
    });

    it("keeps the centred scarf, not a floating one, while awaiting the semantic lane after a failure", async () => {
      holdSemantic();
      setMockSearchParams({ q: "first" });
      fetchMock.mockRejectedValueOnce(new Error("Network error"));
      render(<SearchInterface />);

      await waitFor(() => {
        expect(screen.getByRole("status")).toBeInTheDocument();
      });
      expect(screen.getByRole("status").parentElement).not.toHaveClass(
        "absolute",
      );
    });

    it("never names the typed-ahead query over the old rows, even on the URL-synced commit before loading starts", async () => {
      // The query the count line named at each commit the rows were on
      // screen, read from the DOM inside the commit (`<Profiler onRender>`
      // runs after React wrote it), so a commit the DOM never settles in is
      // seen too.
      const queriesSeenWithRows: string[] = [];
      await startReSearch({
        onCommit: () => {
          const countLine = screen.queryByText(/resultaten voor/i);
          const named = countLine?.querySelectorAll("span")[1]?.textContent;
          if (named) queriesSeenWithRows.push(named);
        },
      });

      // Before the fix the label went first → second → first → second.
      expect(queriesSeenWithRows).toContain("first");
      // The re-search began after the first list settled; none of its commits
      // may show the new query over the old rows.
      expect(queriesSeenWithRows).not.toContain("second");
    });

    it("keeps the last settled answer card on screen, dimmed, then replaces it in place without growing again", async () => {
      const second = Promise.withResolvers<ReturnType<typeof semanticReply>>();
      semanticFetch.mockImplementation(async (init) =>
        JSON.parse(String(init.body)).query === "first"
          ? semanticReply(answerBody("Eerste antwoord."))
          : second.promise,
      );
      const room = () =>
        screen.getByText("Slim antwoord").closest("[class*='grid-rows-']")!;

      await startReSearch({
        beforeReSearch: async () => {
          // The card lands after the list: it grows.
          await settleSearch();
          await waitFor(() => {
            expect(screen.getByText(/eerste antwoord/i)).toBeInTheDocument();
          });
        },
      });
      const roomBefore = room();

      // The new query's augment is pending: the old card stays, dimmed.
      expect(screen.getByText(/eerste antwoord/i)).toBeInTheDocument();
      expect(
        screen.getByText(/eerste antwoord/i).closest(".opacity-50"),
      ).not.toBeNull();

      // The new answer swaps in, undimmed, in the same mounted room.
      await act(async () =>
        second.resolve(semanticReply(answerBody("Tweede antwoord."))),
      );
      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/tweede antwoord/i)).toBeInTheDocument();
      });
      expect(screen.queryByText(/eerste antwoord/i)).not.toBeInTheDocument();
      expect(
        screen.getByText(/tweede antwoord/i).closest(".opacity-50"),
      ).toBeNull();
      expect(room()).toBe(roomBefore);
    });

    it("shows no stale answer on a first search or after a failure", async () => {
      holdSemantic();
      setMockSearchParams({ q: "first" });
      fetchMock.mockReturnValueOnce(new Promise(() => {}));
      render(<SearchInterface />);

      await waitFor(() => {
        expect(screen.getByRole("status")).toBeInTheDocument();
      });
      expect(screen.queryByText("Slim antwoord")).not.toBeInTheDocument();
    });
  });

  describe("The answer card opens its own room (#3396)", () => {
    // A factory: a `Response` body reads once.
    const answer = () =>
      semanticReply(answerBody("Het eerste elftal speelt zaterdag om 15u."));
    const cardRoom = () =>
      screen.getByText("Slim antwoord").closest("[class*='grid-rows-']")!;

    it("grows from zero height when it lands above a list already on screen", async () => {
      const release = holdSemantic();
      setMockSearchParams({ q: "first" });
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => createMockSearchResponse("first"),
      });
      render(<SearchInterface />);
      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/resultaten voor/i)).toBeInTheDocument();
      });

      await act(async () => release(answer()));
      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText("Slim antwoord")).toBeInTheDocument();
      });

      const room = cardRoom();
      // Only `enter` is SearchInterface's call; the speed, the property and
      // reduced motion are HeightGrow's, asserted by its stories.
      expect(room).toHaveClass("starting:grid-rows-[0fr]");
    });

    it("appears at once when there is no list on screen yet", async () => {
      semanticFetch.mockImplementation(async () => answer());
      setMockSearchParams({ q: "first" });
      const lexical = Promise.withResolvers<unknown>();
      fetchMock.mockReturnValueOnce(lexical.promise);
      render(<SearchInterface />);

      // Card is up while the lexical fetch is still in flight …
      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText("Slim antwoord")).toBeInTheDocument();
      });
      expect(screen.queryByText(/resultaten voor/i)).not.toBeInTheDocument();
      expect(cardRoom().className).not.toContain("starting:");
      // … and stays a no-grow card when the list lands under it.
      await act(async () =>
        lexical.resolve({
          ok: true,
          json: async () => createMockSearchResponse("first"),
        }),
      );
      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/resultaten voor/i)).toBeInTheDocument();
      });
      expect(cardRoom().className).not.toContain("starting:");
    });

    it("does not grow for an answer that arrives with no list on screen, while the first fetch never settles", async () => {
      // No list has ever been on screen: the lexical fetch never answers,
      // so every commit before the answer has no list to make room above.
      semanticFetch.mockImplementation(async () => answer());
      setMockSearchParams({ q: "first" });
      fetchMock.mockReturnValueOnce(new Promise(() => {}));
      render(<SearchInterface />);

      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText("Slim antwoord")).toBeInTheDocument();
      });
      expect(cardRoom().className).not.toContain("starting:");
    });

    it("gives the no-results card and the failure notice no entrance", async () => {
      setMockSearchParams({ q: "first" });
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ results: [], count: 0, query: "first" }),
      });
      const { container } = render(<SearchInterface />);
      await settleSearch();
      await waitFor(() => {
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
      });
      expect(container.innerHTML).not.toContain("starting:");

      fetchMock.mockRejectedValueOnce(new Error("Network error"));
      act(() => {
        setMockSearchParams({ q: "second" });
      });
      await settleSearch();
      await waitFor(() => {
        expect(screen.getByText(/er ging iets mis/i)).toBeInTheDocument();
      });
      expect(container.innerHTML).not.toContain("starting:");
    });
  });
});
