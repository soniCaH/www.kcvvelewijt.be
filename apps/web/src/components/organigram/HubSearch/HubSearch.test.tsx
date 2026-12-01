import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  onTestFinished,
  beforeAll,
} from "vitest";
import {
  render,
  screen,
  fireEvent,
  act,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { Schema as S } from "effect";
import { FakeIntersectionObserver } from "@/../tests/helpers/fake-observers.helpers";
import { HubSearch } from "./HubSearch";
import { HubSearchQueryProvider } from "./HubSearchQueryProvider";
import { useHubSearchTopInsetPublisher } from "./useHubSearchQuery";
import {
  HUB_SEARCH_MEMBERS,
  HUB_SEARCH_PATHS,
  HUB_SEARCH_PATHS_FORWARD_PHOTO,
} from "./hub-search.fixture";
import type { SemanticSearchResult } from "@/hooks/useSemanticSearch";
import {
  TEAM_CARD_NODES,
  TEAM_CARD_CALENDAR_YEAR,
  TEAM_CARD_SEASON_YEAR,
  TEAM_CARD_TEAMS,
  withoutHolder,
} from "@/components/hulp/TeamCard/team-card.fixture";

vi.mock("@/lib/analytics/track-event", () => ({ trackEvent: vi.fn() }));
import { trackEvent } from "@/lib/analytics/track-event";

// Controllable semantic answer lane.
const mockSemantic: {
  results: SemanticSearchResult[];
  answer: string | undefined;
  loading: boolean;
  error: boolean;
  executedQuery: string;
  search: ReturnType<typeof vi.fn>;
  clear: ReturnType<typeof vi.fn>;
} = {
  results: [],
  answer: undefined,
  loading: false,
  error: false,
  executedQuery: "",
  search: vi.fn(),
  clear: vi.fn(),
};
vi.mock("@/hooks/useSemanticSearch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/useSemanticSearch")>()),
  useSemanticSearch: () => mockSemantic,
}));

const setSemantic = (
  patch: Partial<Pick<typeof mockSemantic, "results" | "loading" | "error">> & {
    executedQuery?: string;
  },
) => {
  Object.assign(mockSemantic, patch);
};

/** Build a semantic hit for one of the fixture paths (slug == path id). */
const hit = (slug: string, score: number): SemanticSearchResult => {
  return {
    id: slug,
    slug,
    type: "responsibility",
    score,
    title: "",
    excerpt: "",
  };
};

const renderSearch = (responsibilityPaths = HUB_SEARCH_PATHS) => {
  return render(
    <HubSearch
      members={HUB_SEARCH_MEMBERS}
      responsibilityPaths={responsibilityPaths}
    />,
  );
};

const typeQuery = (text: string) => {
  const input = screen.getByLabelText("Zoek een persoon of hulpvraag");
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: text } });
  return input;
};

/** Stands in for `<OrganigramSectionNav>`, the real publisher of the
 *  pinned strip's height. */
const InsetPublisher = ({ value }: { value: number }) => {
  const publish = useHubSearchTopInsetPublisher();
  useEffect(() => {
    publish(value);
  }, [publish, value]);
  return null;
};

// The code under test loads its decoder chunk with a dynamic `import()`; the
// first load of `effect` can outlast a `waitFor`, so load it before any test.
beforeAll(() => import("@/lib/search/search-decoders"));

describe("HubSearch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.location.hash = "";
    setSemantic({
      results: [],
      loading: false,
      error: false,
      executedQuery: "",
    });
  });

  it("opens the person's clubboek row when a person is chosen and the row exists (F5)", async () => {
    const scrollIntoView = vi
      .spyOn(Element.prototype, "scrollIntoView")
      .mockImplementation(() => {});
    onTestFinished(() => {
      scrollIntoView.mockRestore();
      document.querySelector("[data-testid=row]")?.remove();
    });
    document.body.insertAdjacentHTML(
      "beforeend",
      '<details data-node-ids="secretaris" data-testid="row"><summary>Secretaris</summary></details>',
    );
    renderSearch();
    typeQuery("in");
    fireEvent.click(await screen.findByText("Inge De Wit"));
    expect(screen.getByTestId("row")).toHaveProperty("open", true);
    expect(window.location.hash).toBe("");
  });

  it("jumps to the structuur section when a person is chosen and no row exists (Storybook)", async () => {
    renderSearch();
    typeQuery("in");
    fireEvent.click(await screen.findByText("Inge De Wit"));
    expect(window.location.hash).toBe("#structuur");
  });

  it("shows the vacancy circle, not a monogram of the title, for a node with no holder", async () => {
    setSemantic({ results: [], executedQuery: "penning" });
    render(
      <HubSearch
        members={[
          { id: "pm", title: "Penningmeester", members: [] },
          ...HUB_SEARCH_MEMBERS,
        ]}
        responsibilityPaths={HUB_SEARCH_PATHS}
      />,
    );
    typeQuery("penning");
    const row = await screen.findByRole("option");
    const avatar = row.querySelector("[data-round-avatar]");
    expect(avatar).toHaveTextContent("+");
    expect(avatar).not.toHaveTextContent("P");
  });

  it("renders the search input", () => {
    renderSearch();
    expect(
      screen.getByLabelText("Zoek een persoon of hulpvraag"),
    ).toBeInTheDocument();
  });

  it("wears the section-nav chip's paper weight in the nav variant — 1px border, 1px shadow (#2478 rule 5 addendum)", () => {
    render(
      <HubSearch
        members={HUB_SEARCH_MEMBERS}
        responsibilityPaths={HUB_SEARCH_PATHS}
        variant="nav"
      />,
    );
    const box = screen.getByLabelText(
      "Zoek een persoon of hulpvraag",
    ).parentElement!;

    expect(box).toHaveClass("border");
    expect(box).not.toHaveClass("border-2");
    expect(box.className).toContain("shadow-[1px_1px_0_0_var(--color-ink)]");
  });

  it("keeps the hero variant's 2px border and 4px shadow (the shared paper-sm token) unchanged", () => {
    renderSearch();
    const box = screen.getByLabelText(
      "Zoek een persoon of hulpvraag",
    ).parentElement!;

    expect(box).toHaveClass("border-2");
    expect(box.className).toContain("shadow-[var(--shadow-paper-sm)]");
  });

  it("interleaves keyword people with semantic answers", async () => {
    setSemantic({ results: [hit("inschrijven", 0.42)], executedQuery: "in" });
    renderSearch();
    typeQuery("in");
    // Person (keyword, after debounce) + answer (semantic, mapped by slug).
    expect(await screen.findByText("Inge De Wit")).toBeInTheDocument();
    expect(
      screen.getByText("Hoe schrijf ik mijn kind in?"),
    ).toBeInTheDocument();
  });

  it("renders answer-forward (summary + lees meer) when the top score ≥ 0.5", async () => {
    setSemantic({ results: [hit("blessure", 0.82)], executedQuery: "bezeerd" });
    renderSearch();
    typeQuery("bezeerd");
    expect(
      await screen.findByText(/Lees volledig antwoord/i),
    ).toBeInTheDocument();
    // The CMS summary is shown inline (not an LLM answer).
    expect(
      screen.getByText(/Verwittig de gerechtigd correspondent/i),
    ).toBeInTheDocument();
  });

  it("shows the forward contact's photo, and a monogram when there is none", async () => {
    setSemantic({ results: [hit("blessure", 0.82)], executedQuery: "bezeerd" });
    const { container, unmount } = renderSearch(HUB_SEARCH_PATHS_FORWARD_PHOTO);
    typeQuery("bezeerd");
    await screen.findByText(/Lees volledig antwoord/i);
    expect(
      container.querySelector('[data-round-avatar="photo"][data-size="24"]'),
    ).not.toBeNull();
    unmount();

    const plain = renderSearch();
    typeQuery("bezeerd");
    await screen.findByText(/Lees volledig antwoord/i);
    expect(
      plain.container.querySelector('[data-round-avatar="photo"]'),
    ).toBeNull();
  });

  it("stays list-only (no answer-forward) when the top score < 0.5", async () => {
    setSemantic({ results: [hit("blessure", 0.41)], executedQuery: "x" });
    renderSearch();
    typeQuery("x");
    expect(
      await screen.findByText("Wat moet ik doen bij een blessure?"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Lees volledig antwoord/i),
    ).not.toBeInTheDocument();
  });

  it("shows a smart-search hint in semantic mode", async () => {
    setSemantic({ results: [hit("inschrijven", 0.42)], executedQuery: "in" });
    renderSearch();
    typeQuery("in");
    expect(await screen.findByText(/Slim gezocht/i)).toBeInTheDocument();
  });

  it("shimmers (no empty-state flash) while the answer lane is still resolving", async () => {
    // executedQuery !== the typed query → not settled yet, nothing stale to
    // show, and "bezeerd" is literally in no path (#3092 renders those at once).
    setSemantic({ results: [], executedQuery: "" });
    renderSearch();
    typeQuery("bezeerd");
    expect(await screen.findByText(/Slim zoeken/i)).toBeInTheDocument();
    expect(screen.queryByText(/Geen resultaten/)).not.toBeInTheDocument();
    // Open but still empty: the listbox says it is loading.
    expect(screen.getByRole("combobox")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByRole("listbox")).toHaveAttribute("aria-busy", "true");
  });

  // #3399 — a search is a request the visitor made: it waits with the scarf
  // (Waiting-Device Rule), not a pulse skeleton.
  describe("waiting device (#3399)", () => {
    const scarf = () =>
      screen
        .getByTestId("hub-search-popup")
        .querySelector(".kcvv-spinner-scarf--primary");

    /** The grow wrapper around the answer-forward card, or null. */
    const forwardGrow = () =>
      screen.getByText(/Lees volledig antwoord/i).closest(".grid");

    it("waits with the scarf, not a skeleton, in the slot the answer will land", async () => {
      setSemantic({ results: [], executedQuery: "" });
      renderSearch();
      typeQuery("in");
      await screen.findByText(/Slim zoeken/i);
      expect(scarf()).toBeInTheDocument();
      expect(
        screen
          .getByTestId("hub-search-popup")
          .querySelector("[class*='animate-pulse']"),
      ).toBeNull();
      // The sr-only status already announces the wait; the scarf's own
      // `role="status"` must not announce it a second time.
      expect(scarf()?.closest("[aria-hidden='true']")).not.toBeNull();
    });

    it("keeps the member rows on screen and usable while the scarf waits", async () => {
      setSemantic({ results: [], executedQuery: "" });
      renderSearch();
      typeQuery("in");
      expect(await screen.findByText("Inge De Wit")).toBeInTheDocument();
      expect(scarf()).toBeInTheDocument();
    });

    it("shows no scarf once the lane settles, and none on the empty state", async () => {
      setSemantic({ results: [], executedQuery: "zzzzz" });
      renderSearch();
      typeQuery("zzzzz");
      await screen.findByText(/Geen resultaten voor/);
      expect(scarf()).toBeNull();
    });

    it("dims only the stale answers, busy, while a re-search is pending — and swaps back at once", async () => {
      setSemantic({ results: [hit("blessure", 0.44)], executedQuery: "in" });
      const view = renderSearch();
      typeQuery("in");
      const listbox = await screen.findByRole("listbox");
      const stale = await screen.findByText(
        "Wat moet ik doen bij een blessure?",
      );
      const answerRow = stale.closest("button")!;
      expect(listbox).not.toHaveAttribute("aria-busy");
      expect(answerRow).not.toHaveClass("opacity-50");

      // The query moves on; the hook still holds the previous result set.
      typeQuery("inge");
      const busy = screen.getByRole("listbox");
      expect(busy).toHaveAttribute("aria-busy", "true");
      // The old answer stays, at the Chrome speed after a 150 ms delay.
      expect(answerRow).toBeVisible();
      expect(answerRow).toHaveClass(
        "opacity-50",
        "delay-150",
        "duration-150",
        "ease-out",
      );
      // A member row follows the typed query: fresh, never dimmed.
      const memberRow = (await screen.findByText("Inge De Wit")).closest(
        "button",
      )!;
      expect(memberRow).not.toHaveClass("opacity-50");
      expect(busy).not.toHaveClass("opacity-50");

      setSemantic({ results: [hit("blessure", 0.44)], executedQuery: "inge" });
      view.rerender(
        <HubSearch
          members={HUB_SEARCH_MEMBERS}
          responsibilityPaths={HUB_SEARCH_PATHS}
        />,
      );
      expect(screen.getByRole("listbox")).not.toHaveAttribute("aria-busy");
      expect(
        screen
          .getByText("Wat moet ik doen bij een blessure?")
          .closest("button"),
      ).not.toHaveClass("opacity-50");
    });

    it("floats the scarf over the dimmed rows after the delay, as /zoeken does, adding no height", async () => {
      setSemantic({ results: [hit("blessure", 0.44)], executedQuery: "in" });
      renderSearch();
      typeQuery("in");
      await screen.findByText("Wat moet ik doen bij een blessure?");
      typeQuery("inge");
      // A fast answer shows no scarf; a slow one shows it after 150 ms.
      expect(scarf()).toBeNull();
      await waitFor(() => expect(scarf()).toBeInTheDocument());
      const float = scarf()!.closest(".absolute")!;
      expect(float).toHaveClass("pointer-events-none");
      expect(float).toHaveAttribute("aria-hidden", "true");
      // A sibling of the busy listbox, not inside it.
      expect(screen.getByRole("listbox")).not.toContainElement(
        float as HTMLElement,
      );
    });

    it("opens the answer-forward card's own room when it lands above rows already on screen", async () => {
      setSemantic({ results: [], executedQuery: "" });
      const view = renderSearch();
      typeQuery("in");
      await screen.findByText("Inge De Wit");

      setSemantic({ results: [hit("inschrijven", 0.82)], executedQuery: "in" });
      view.rerender(
        <HubSearch
          members={HUB_SEARCH_MEMBERS}
          responsibilityPaths={HUB_SEARCH_PATHS}
        />,
      );
      const grow = await waitFor(() => {
        const el = forwardGrow();
        if (!el) throw new Error("no forward card yet");
        return el;
      });
      // Height only, at the Arrival speed — the one HeightGrow, not a second.
      expect(grow).toHaveClass(
        "starting:grid-rows-[0fr]",
        "duration-500",
        "ease-out",
      );
    });

    it("shows the card at once when it arrives with the rows", async () => {
      setSemantic({ results: [hit("blessure", 0.82)], executedQuery: "x" });
      renderSearch();
      typeQuery("x");
      await screen.findByText(/Lees volledig antwoord/i);
      expect(forwardGrow()).not.toHaveClass("starting:grid-rows-[0fr]");
    });

    it("shows the card at once when the popup is closed and reopened", async () => {
      setSemantic({ results: [], executedQuery: "" });
      const view = renderSearch();
      const input = typeQuery("in");
      await screen.findByText("Inge De Wit");
      setSemantic({ results: [hit("inschrijven", 0.82)], executedQuery: "in" });
      view.rerender(
        <HubSearch
          members={HUB_SEARCH_MEMBERS}
          responsibilityPaths={HUB_SEARCH_PATHS}
        />,
      );
      await screen.findByText(/Lees volledig antwoord/i);
      expect(forwardGrow()).toHaveClass("starting:grid-rows-[0fr]");

      fireEvent.keyDown(input, { key: "Escape" });
      expect(screen.queryByTestId("hub-search-popup")).toBeNull();
      fireEvent.focus(input);
      await screen.findByText(/Lees volledig antwoord/i);
      // Remounted with its rows: nothing to make room above, no second grow.
      expect(forwardGrow()).not.toHaveClass("starting:grid-rows-[0fr]");
    });

    it("does not grow the card again when a newer answer replaces it", async () => {
      setSemantic({ results: [], executedQuery: "" });
      const view = renderSearch();
      typeQuery("in");
      await screen.findByText("Inge De Wit");
      setSemantic({ results: [hit("inschrijven", 0.82)], executedQuery: "in" });
      view.rerender(
        <HubSearch
          members={HUB_SEARCH_MEMBERS}
          responsibilityPaths={HUB_SEARCH_PATHS}
        />,
      );
      await screen.findByText(/Lees volledig antwoord/i);
      const before = forwardGrow();

      setSemantic({ results: [hit("blessure", 0.82)], executedQuery: "in" });
      view.rerender(
        <HubSearch
          members={HUB_SEARCH_MEMBERS}
          responsibilityPaths={HUB_SEARCH_PATHS}
        />,
      );
      await screen.findByText("Wat moet ik doen bij een blessure?");
      // Same mounted wrapper: replaced in place, no second entrance.
      expect(forwardGrow()).toBe(before);
    });
  });

  // #3092 — an editor's keyword must find its path whatever semantic ranks.
  it("shows a literal keyword hit the semantic lane left out", async () => {
    setSemantic({
      results: [hit("inschrijven", 0.44)],
      executedQuery: "ongeval",
    });
    renderSearch();
    typeQuery("ongeval");
    expect(
      await screen.findByText("Wat moet ik doen bij een blessure?"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Hoe schrijf ik mijn kind in?"),
    ).toBeInTheDocument();
  });

  it("renders a literal hit at once, and says it is still searching", async () => {
    setSemantic({ results: [], executedQuery: "" });
    renderSearch();
    typeQuery("verzekering");
    expect(
      await screen.findByText("Wat moet ik doen bij een blessure?"),
    ).toBeInTheDocument();
    expect(screen.getByText(/Slim zoeken/i)).toBeInTheDocument();
    expect(screen.queryByText(/Slim gezocht/i)).not.toBeInTheDocument();
  });

  it("keeps a confident semantic answer as the forward card, with the literal hit after it", async () => {
    setSemantic({
      results: [hit("inschrijven", 0.82)],
      executedQuery: "ongeval",
    });
    renderSearch();
    typeQuery("ongeval");
    expect(
      await screen.findByText(/Lees volledig antwoord/i),
    ).toBeInTheDocument();
    // The literal lane waits out the 200ms typing debounce.
    expect(
      await screen.findByText("Wat moet ik doen bij een blessure?"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Hoe schrijf ik mijn kind in?")).toHaveLength(1);
  });

  it("keyboard-selects the answer-forward card (ArrowDown + Enter)", async () => {
    setSemantic({ results: [hit("blessure", 0.82)], executedQuery: "bezeerd" });
    renderSearch();
    const input = typeQuery("bezeerd");
    await screen.findByText(/Lees volledig antwoord/i);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(window.location.hash).toBe("#blessure");
  });

  it("drops a stale keyboard highlight when the result set recomposes (shimmer→answer-forward)", async () => {
    // Shimmer first: a person query is highlighted while the answer lane resolves.
    setSemantic({ results: [], executedQuery: "" });
    const view = renderSearch();
    const input = typeQuery("in");
    await screen.findByText(/Slim zoeken/i);
    fireEvent.keyDown(input, { key: "ArrowDown" }); // highlight the first member

    // The answer lane settles with a strong answer-forward → navItems recompose
    // (member at index 0 is now the answer card). The highlight must be dropped.
    setSemantic({ results: [hit("inschrijven", 0.82)], executedQuery: "in" });
    view.rerender(
      <HubSearch
        members={HUB_SEARCH_MEMBERS}
        responsibilityPaths={HUB_SEARCH_PATHS}
      />,
    );
    await screen.findByText(/Lees volledig antwoord/i);

    // Enter now selects nothing (no stale index → no wrong-item navigation).
    fireEvent.keyDown(input, { key: "Enter" });
    expect(window.location.hash).toBe("");
  });

  it("drops a stale highlight on a settled→settled recompose (answer-forward changes, no shimmer)", async () => {
    // Already settled with one answer-forward (no shimmer at any point).
    setSemantic({ results: [hit("blessure", 0.82)], executedQuery: "x" });
    const view = renderSearch();
    const input = typeQuery("x");
    await screen.findByText(/Lees volledig antwoord/i);
    fireEvent.keyDown(input, { key: "ArrowDown" }); // highlight the answer-forward

    // A fresh settle for the SAME query promotes a DIFFERENT answer-forward —
    // showShimmer stays false throughout, so only a content-keyed reset catches it.
    setSemantic({ results: [hit("inschrijven", 0.82)], executedQuery: "x" });
    view.rerender(
      <HubSearch
        members={HUB_SEARCH_MEMBERS}
        responsibilityPaths={HUB_SEARCH_PATHS}
      />,
    );
    await screen.findByText("Hoe schrijf ik mijn kind in?");

    // The highlight was dropped → Enter does not fire the newly-promoted answer.
    fireEvent.keyDown(input, { key: "Enter" });
    expect(window.location.hash).toBe("");
  });

  it("falls back to keyword (no smart hint) when the endpoint errors", async () => {
    setSemantic({ error: true });
    renderSearch();
    typeQuery("blessure");
    // Keyword fallback still finds the answer by its keyword.
    expect(
      await screen.findByText("Wat moet ik doen bij een blessure?"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Slim gezocht|Beste match/i),
    ).not.toBeInTheDocument();
  });

  it("keeps a literal keyword hit when the endpoint errors (#3092)", async () => {
    // "ongeval" is a keyword of the blessure path; the keyword fallback alone
    // never matches a keyword inside a longer query.
    setSemantic({ error: true });
    renderSearch();
    typeQuery("ongeval gehad");
    expect(
      await screen.findByText("Wat moet ik doen bij een blessure?"),
    ).toBeInTheDocument();
  });

  it("scrolls to #structuur and tracks query_length when a person is chosen", async () => {
    setSemantic({ results: [hit("inschrijven", 0.42)], executedQuery: "in" });
    renderSearch();
    typeQuery("in");
    fireEvent.click(await screen.findByText("Inge De Wit"));
    expect(window.location.hash).toBe("#structuur");
    expect(trackEvent).toHaveBeenCalledWith("organigram_search_used", {
      query_length: 2,
    });
  });

  it("deep-links the finder accordion by slug when an answer is chosen", async () => {
    setSemantic({
      results: [hit("blessure", 0.41)],
      executedQuery: "blessure",
    });
    renderSearch();
    typeQuery("blessure");
    fireEvent.click(
      await screen.findByText("Wat moet ik doen bij een blessure?"),
    );
    expect(window.location.hash).toBe("#blessure");
  });

  it("still fires a hashchange when the SAME answer is chosen twice", async () => {
    // The finder reopens a card on `hashchange`. Writing the same hash value
    // a second time changes nothing, so the browser fires no event and a card
    // the visitor collapsed in between would stay shut.
    setSemantic({
      results: [hit("blessure", 0.41)],
      executedQuery: "blessure",
    });
    const onHashChange = vi.fn();
    window.addEventListener("hashchange", onHashChange);
    renderSearch();
    typeQuery("blessure");
    fireEvent.click(
      await screen.findByText("Wat moet ik doen bij een blessure?"),
    );
    expect(window.location.hash).toBe("#blessure");

    // Search the very same question again — picking it must reach the finder a
    // second time, even though the hash already holds this slug. Re-typing the
    // query matters: selecting closes the dropdown, so the first result row is
    // detached and clicking it again would be a no-op for the wrong reason.
    typeQuery("blessure");
    const sameRow = await screen.findByText(
      "Wat moet ik doen bij een blessure?",
    );
    // Cleared here, with no `await` left before the assertion: happy-dom does
    // not fire `hashchange` synchronously on a hash write, so anything the
    // first pick queued must not be allowed to land in this count.
    onHashChange.mockClear();
    fireEvent.click(sameRow);
    window.removeEventListener("hashchange", onHashChange);
    expect(onHashChange).toHaveBeenCalled();
  });

  it("shows an empty state with a contact escape when nothing matches", async () => {
    setSemantic({ results: [], executedQuery: "zzzzz" });
    renderSearch();
    typeQuery("zzzzz");
    expect(await screen.findByText(/Geen resultaten voor/)).toBeInTheDocument();

    const escape = screen.getByRole("link", { name: /Contacteer de club/ });
    expect(escape).toHaveAttribute("href", "/club/contact");
    expect(escape).toHaveClass("border-2", "text-label");
    fireEvent.click(escape);
    expect(trackEvent).toHaveBeenCalledWith(
      "organigram_search_contact_escape",
      expect.objectContaining({ query_length: 5 }),
    );
  });

  it("clears the query with the clear button", async () => {
    setSemantic({ results: [hit("inschrijven", 0.42)], executedQuery: "in" });
    renderSearch();
    const input = typeQuery("in") as HTMLInputElement;
    await screen.findByText("Inge De Wit");
    fireEvent.click(screen.getByLabelText("Wissen"));
    expect(input.value).toBe("");
  });

  it("Escape closes the listbox but keeps focus in the input, and typing reopens it (S2)", async () => {
    const user = userEvent.setup();
    setSemantic({ results: [hit("inschrijven", 0.42)], executedQuery: "in" });
    renderSearch();
    const input = screen.getByLabelText(
      "Zoek een persoon of hulpvraag",
    ) as HTMLInputElement;
    await user.click(input);
    await user.type(input, "in");
    await screen.findByText("Inge De Wit");
    expect(screen.getByRole("listbox")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    // Popup closed, but focus stays in the input (not blurred to <body>).
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(input).toHaveFocus();

    // Typing reopens the popup (onChange re-sets isFocused).
    await user.type(input, "g");
    expect(await screen.findByRole("listbox")).toBeInTheDocument();
  });

  it("announces the result count to screen readers via a polite live region (S1)", async () => {
    setSemantic({ results: [hit("inschrijven", 0.42)], executedQuery: "in" });
    renderSearch();
    typeQuery("in");
    await screen.findByText("Inge De Wit");
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent(/\d+ resulta(at|ten)/);
  });
});

/**
 * The hub mounts `<HubSearch>` twice — hero + sticky nav — and hands the
 * search over as the hero scrolls behind the pinned chrome (#3043). Before
 * that handoff each instance held its own query and popup state, so the hero's
 * listbox stayed open over the header with no visible input under it.
 */
describe("HubSearch — the hub handoff (#3043)", () => {
  beforeEach(() => {
    // `mockSemantic` is module-level: reset it here too, or a `setSemantic`
    // from one test leaks into the next (and out of this describe).
    vi.clearAllMocks();
    setSemantic({
      results: [],
      loading: false,
      error: false,
      executedQuery: "",
    });
    FakeIntersectionObserver.reset();
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // The real page's hero placeholder (`OrganigramHero.tsx`), not the
  // component default — the test should break if the page stops passing it.
  const HERO_PLACEHOLDER = 'bv. "mijn kind is geblesseerd" of een naam…';
  const NAV_PLACEHOLDER = "Zoek…";

  const renderPair = () => {
    render(
      <HubSearchQueryProvider>
        <HubSearch
          members={HUB_SEARCH_MEMBERS}
          responsibilityPaths={HUB_SEARCH_PATHS}
          variant="hero"
          placeholder={HERO_PLACEHOLDER}
        />
        <HubSearch
          members={HUB_SEARCH_MEMBERS}
          responsibilityPaths={HUB_SEARCH_PATHS}
          variant="nav"
          placeholder={NAV_PLACEHOLDER}
        />
      </HubSearchQueryProvider>,
    );
    const hero = screen.getByPlaceholderText(HERO_PLACEHOLDER);
    const nav = screen.getByPlaceholderText(NAV_PLACEHOLDER);
    return {
      hero,
      nav,
      heroRoot: hero.closest("[data-hub-search]") as HTMLElement,
      navRoot: nav.closest("[data-hub-search]") as HTMLElement,
    };
  };

  /** The LIVE observer watching one instance's own wrapper, if it has one —
   *  the last constructed, since the effect rebuilds when the section nav
   *  publishes its measured inset and the earlier one is disconnected. */
  const observersFor = (root: HTMLElement) => {
    return FakeIntersectionObserver.instances.filter((instance) =>
      instance.observed.includes(root),
    );
  };

  const observerFor = (root: HTMLElement) => {
    return observersFor(root).at(-1);
  };

  const scrollBehindChrome = (root: HTMLElement) => {
    const observer = observerFor(root);
    if (!observer) throw new Error("no IntersectionObserver for that wrapper");
    act(() => {
      observer.trigger([{ isIntersecting: false }]);
    });
  };

  it("shares one query, so what is typed in the hero shows in the nav copy", () => {
    const { hero, nav } = renderPair();
    fireEvent.focus(hero);
    fireEvent.change(hero, { target: { value: "mijn kind is geblesseerd" } });

    expect(nav).toHaveValue("mijn kind is geblesseerd");
  });

  it("never watches the nav copy — it lives inside the strip that would inset it away", () => {
    setSemantic({ results: [hit("inschrijven", 0.42)], executedQuery: "in" });
    const { hero, navRoot } = renderPair();

    // The nav copy sits INSIDE the sticky bar, i.e. above the observer root's
    // own top edge. Observing it would report "not intersecting" on the first
    // delivery and never flip, so the handed-off popup would never render.
    expect(observerFor(navRoot)).toBeUndefined();

    fireEvent.focus(hero);
    fireEvent.change(hero, { target: { value: "in" } });
    expect(navRoot.querySelector('[role="listbox"]')).toBeInTheDocument();
  });

  it("insets its observer by the strip the section nav measured, not by a guess", () => {
    const TOP_INSET = 117;
    render(
      <HubSearchQueryProvider>
        <InsetPublisher value={TOP_INSET} />
        <HubSearch
          members={HUB_SEARCH_MEMBERS}
          responsibilityPaths={HUB_SEARCH_PATHS}
          variant="hero"
          placeholder={HERO_PLACEHOLDER}
        />
      </HubSearchQueryProvider>,
    );
    const heroRoot = screen
      .getByPlaceholderText(HERO_PLACEHOLDER)
      .closest("[data-hub-search]") as HTMLElement;

    // The geometry is the feature: an observer that insets by the header alone
    // leaves the popup painting over the section bar for the bar's own height.
    expect(observerFor(heroRoot)?.options?.rootMargin).toBe(
      `-${TOP_INSET}px 0px 0px 0px`,
    );
    // The bar measures itself after first paint, so the observer built against
    // the `0`-seeded inset must be torn down, not left running alongside.
    expect(
      observersFor(heroRoot)
        .slice(0, -1)
        .every((observer) => observer.disconnected),
    ).toBe(true);
  });

  it("suppresses no popup when there is no sticky chrome to hide behind", () => {
    setSemantic({ results: [hit("inschrijven", 0.42)], executedQuery: "in" });
    render(
      <HubSearch
        members={HUB_SEARCH_MEMBERS}
        responsibilityPaths={HUB_SEARCH_PATHS}
        placeholder={HERO_PLACEHOLDER}
      />,
    );
    const root = screen
      .getByPlaceholderText(HERO_PLACEHOLDER)
      .closest("[data-hub-search]") as HTMLElement;

    // Storybook and any other provider-less host: a box rendered near the top
    // of the viewport must not lose its popup to an inset that assumes a
    // header the page does not have.
    expect(observerFor(root)?.options?.rootMargin).toBe("-0px 0px 0px 0px");
  });

  it("closes the hero popup when the hero box tucks behind the chrome, and keeps the nav copy's", () => {
    setSemantic({ results: [hit("inschrijven", 0.42)], executedQuery: "in" });
    const { hero, heroRoot, navRoot } = renderPair();
    fireEvent.focus(hero);
    fireEvent.change(hero, { target: { value: "in" } });
    expect(heroRoot.querySelector('[role="listbox"]')).toBeInTheDocument();

    scrollBehindChrome(heroRoot);

    expect(heroRoot.querySelector('[role="listbox"]')).not.toBeInTheDocument();
    expect(navRoot.querySelector('[role="listbox"]')).toBeInTheDocument();
  });

  it("keeps a press on a nav result alive — the hero's outside-click must not close the shared popup", () => {
    setSemantic({ results: [hit("inschrijven", 0.42)], executedQuery: "in" });
    const { hero, heroRoot, navRoot } = renderPair();
    fireEvent.focus(hero);
    fireEvent.change(hero, { target: { value: "in" } });
    scrollBehindChrome(heroRoot);

    const option = navRoot.querySelector('[role="option"]') as HTMLElement;
    // Both instances listen on `document` for an outside `mousedown`. Sharing
    // `open` means the hero's listener would close the nav's popup here,
    // unmounting the row before its `click` could ever fire `select()`.
    fireEvent.mouseDown(option);

    expect(navRoot.querySelector('[role="listbox"]')).toBeInTheDocument();
  });

  it("releases the caret instead of handing it over, so no invisible input keeps focus", () => {
    const { hero, nav, heroRoot } = renderPair();
    fireEvent.focus(hero);
    hero.focus();
    fireEvent.change(hero, { target: { value: "in" } });
    expect(hero).toHaveFocus();

    scrollBehindChrome(heroRoot);

    // Owner call (#3043): the caret does not jump to the nav copy — moving it
    // would raise the software keyboard on a phone. It is dropped instead, so
    // the box the visitor can no longer see does not keep keyboard focus.
    expect(nav).not.toHaveFocus();
    expect(hero).not.toHaveFocus();
  });

  it("stops the off-screen instance embedding the shared query, so one search runs per keystroke", () => {
    const { hero, heroRoot } = renderPair();
    fireEvent.focus(hero);
    fireEvent.change(hero, { target: { value: "in" } });
    mockSemantic.search.mockClear();

    scrollBehindChrome(heroRoot);

    expect(mockSemantic.search).toHaveBeenCalledWith("");
  });

  it("renders the popup below the sticky header's own z-index, never level with it", () => {
    setSemantic({ results: [hit("inschrijven", 0.42)], executedQuery: "in" });
    const { hero, heroRoot } = renderPair();
    fireEvent.focus(hero);
    fireEvent.change(hero, { target: { value: "in" } });

    // `<SiteHeader>` is `z-50`; at an equal z-index paint order would hand this
    // popup the header. The z-index lives on the popup's chrome wrapper, not
    // on `[role="listbox"]` itself (#3188 — that role moved to an inner
    // wrapper around just the option rows, so `aria-required-children`
    // doesn't see the smart-hint banner / empty-state copy as stray
    // listbox children).
    const popup = heroRoot.querySelector('[data-testid="hub-search-popup"]');
    expect(popup).toHaveClass("z-40");
    expect(popup).not.toHaveClass("z-50");
  });
});

describe("HubSearch — the youth team card (#3558)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setSemantic({
      results: [],
      loading: false,
      error: false,
      executedQuery: "",
    });
  });

  const renderWithTeams = (nodes = TEAM_CARD_NODES) => {
    return render(
      <HubSearch
        members={[...HUB_SEARCH_MEMBERS, ...nodes]}
        responsibilityPaths={HUB_SEARCH_PATHS}
        youthTeamCard={{
          teams: TEAM_CARD_TEAMS,
          seasonYear: TEAM_CARD_SEASON_YEAR,
          calendarYear: TEAM_CARD_CALENDAR_YEAR,
        }}
      />,
    );
  };

  it('shows the U12 card with the Middenbouw coordinator and the TVJO for "U12"', async () => {
    renderWithTeams();
    typeQuery("U12");

    const card = (
      await screen.findByRole("heading", { name: "U12 · Middenbouw" })
    ).closest("section") as HTMLElement;
    expect(card).toHaveTextContent("Pieter Van den Broeck");
    expect(card).toHaveTextContent("Tom Verhaegen");
    expect(screen.getByRole("link", { name: "Staf van U12" })).toHaveAttribute(
      "href",
      "/ploegen/kcvve-u12#staf",
    );
    // The card is not a listbox option.
    expect(card.closest('[role="listbox"]')).toBeNull();
  });

  it("hides the coordinator row when the coordinator box has no active member", async () => {
    renderWithTeams(withoutHolder("JC-MB"));
    typeQuery("U12");

    const card = (
      await screen.findByRole("heading", { name: "U12 · Middenbouw" })
    ).closest("section") as HTMLElement;
    expect(card).not.toHaveTextContent("Pieter Van den Broeck");
    expect(card).not.toHaveTextContent("Jeugdcoördinator Middenbouw");
    expect(card).toHaveTextContent("Tom Verhaegen");
  });

  it.each(["A-ploeg", "B-ploeg", "eerste ploeg", "reserven"])(
    "shows no card for %j, and never asks the AI",
    async (query) => {
      vi.stubGlobal("fetch", vi.fn());
      onTestFinished(() => {
        vi.unstubAllGlobals();
      });
      renderWithTeams();
      typeQuery(query);

      // Past the 200ms debounce the card and the team guess run on.
      await act(() => new Promise((r) => setTimeout(r, 250)));
      expect(screen.getByTestId("hub-search-popup")).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /^Staf van/ })).toBeNull();
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it('reports no "not found" for "A-ploeg"', async () => {
    renderWithTeams();
    typeQuery("A-ploeg");

    // Past the 200ms debounce the card's matcher runs on.
    await act(() => new Promise((r) => setTimeout(r, 250)));
    expect(screen.getByTestId("hub-search-popup")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Staf van/ })).toBeNull();
    expect(trackEvent).not.toHaveBeenCalledWith(
      "organigram_team_not_found",
      expect.anything(),
    );
  });

  it("fires organigram_team_card_shown once per distinct card, with kind and ages only", async () => {
    renderWithTeams();
    typeQuery("miniemen");
    await screen.findByRole("heading", { name: "U12–U13 · Middenbouw" });
    typeQuery("miniemen ");
    await act(() => new Promise((r) => setTimeout(r, 250)));

    const shown = vi
      .mocked(trackEvent)
      .mock.calls.filter(([name]) => name === "organigram_team_card_shown");
    expect(shown).toEqual([
      [
        "organigram_team_card_shown",
        { match_kind: "old-name", team_ages: "U12,U13" },
      ],
    ]);
  });

  it('shows no "Geen resultaten" under a card when no row matches, and the status names the card', async () => {
    // The semantic lane has settled on this query, with no rows.
    setSemantic({ results: [], executedQuery: "U12" });
    renderWithTeams();
    typeQuery("U12");

    await screen.findByRole("heading", { name: "U12 · Middenbouw" });
    expect(screen.queryByRole("option")).toBeNull();
    expect(screen.queryByText(/Geen resultaten/)).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Ploeg gevonden: U12");
  });

  it("fires organigram_team_card_shown once when the popup closes and reopens on the same card", async () => {
    renderWithTeams();
    const input = typeQuery("U12");
    await screen.findByRole("heading", { name: "U12 · Middenbouw" });

    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByTestId("hub-search-popup")).toBeNull();
    fireEvent.focus(input);
    await screen.findByRole("heading", { name: "U12 · Middenbouw" });

    const shown = vi
      .mocked(trackEvent)
      .mock.calls.filter(([name]) => name === "organigram_team_card_shown");
    expect(shown).toHaveLength(1);
  });

  it("fires organigram_team_not_found when the query held a number but matched nothing", async () => {
    renderWithTeams();
    typeQuery("geboren in 1980");

    await waitFor(() =>
      expect(trackEvent).toHaveBeenCalledWith("organigram_team_not_found", {
        query_kind: "number",
      }),
    );
    expect(trackEvent).not.toHaveBeenCalledWith(
      "organigram_team_card_shown",
      expect.anything(),
    );
  });

  it("fires organigram_team_not_found once per query, across a reopen and a trailing space", async () => {
    renderWithTeams();
    const input = typeQuery("geboren in 1980");
    const notFound = () =>
      vi
        .mocked(trackEvent)
        .mock.calls.filter(([name]) => name === "organigram_team_not_found");
    await waitFor(() => expect(notFound()).toHaveLength(1));

    fireEvent.keyDown(input, { key: "Escape" });
    fireEvent.focus(input);
    typeQuery("geboren in 1980 ");
    await act(() => new Promise((r) => setTimeout(r, 250)));

    expect(notFound()).toHaveLength(1);
  });
});

describe('HubSearch — the AI "Bedoel je …?" fallback (#3559)', () => {
  const guessCalls = () =>
    vi
      .mocked(fetch)
      .mock.calls.filter(([url]) => url === "/api/search/team-guess");

  beforeEach(() => {
    vi.clearAllMocks();
    setSemantic({
      results: [],
      loading: false,
      error: false,
      executedQuery: "",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ age: "U9" })),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const renderWithTeams = () => {
    return render(
      <HubSearch
        members={[...HUB_SEARCH_MEMBERS, ...TEAM_CARD_NODES]}
        responsibilityPaths={HUB_SEARCH_PATHS}
        youthTeamCard={{
          teams: TEAM_CARD_TEAMS,
          seasonYear: TEAM_CARD_SEASON_YEAR,
          calendarYear: TEAM_CARD_CALENDAR_YEAR,
        }}
      />,
    );
  };

  const settle = () => act(() => new Promise((r) => setTimeout(r, 250)));

  it("makes no BFF call when the rules already found the team", async () => {
    renderWithTeams();
    typeQuery("mijn zoon speelt in de U9");
    await screen.findByRole("heading", { name: "U9 · Onderbouw" });
    await settle();
    expect(guessCalls()).toHaveLength(0);
  });

  it("makes no BFF call without a youth hint word", async () => {
    renderWithTeams();
    typeQuery("waar is de kantine");
    await settle();
    expect(guessCalls()).toHaveLength(0);
  });

  it("asks once, on the debounced query, with the club's U-codes", async () => {
    renderWithTeams();
    typeQuery("mijn zoon");
    typeQuery("mijn zoon speelt bij de pupillen");

    await screen.findByText("Bedoel je deze ploeg?");
    expect(guessCalls()).toHaveLength(1);
    const body = S.decodeUnknownSync(
      S.fromJsonString(S.Struct({ query: S.String, ages: S.Array(S.String) })),
    )(String(guessCalls()[0][1]?.body));
    expect(body.query).toBe("mijn zoon speelt bij de pupillen");
    expect(body.ages).toContain("U9");
    expect(body.ages).not.toContain("A");
    // Asking first: no team card, no card event yet.
    expect(screen.queryByRole("link", { name: /^Staf van/ })).toBeNull();
    expect(trackEvent).not.toHaveBeenCalledWith(
      "organigram_team_card_shown",
      expect.anything(),
    );
  });

  it('shows no "Geen resultaten" under the question, and the status asks it', async () => {
    setSemantic({ executedQuery: "mijn zoon speelt bij de pupillen" });
    renderWithTeams();
    typeQuery("mijn zoon speelt bij de pupillen");

    await screen.findByRole("button", { name: "Nee" });
    expect(screen.queryByText(/Geen resultaten/)).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Bedoel je deze ploeg?",
    );
  });

  it("fires organigram_team_guess_answered once on a double tap", async () => {
    renderWithTeams();
    typeQuery("mijn zoon speelt bij de pupillen");

    const yes = await screen.findByRole("button", { name: "Ja, toon contact" });
    act(() => {
      yes.click();
      yes.click();
    });

    const answered = vi
      .mocked(trackEvent)
      .mock.calls.filter(([name]) => name === "organigram_team_guess_answered");
    expect(answered).toHaveLength(1);
  });

  it('"Ja" opens the normal team card, found by "ai"', async () => {
    const user = userEvent.setup();
    renderWithTeams();
    typeQuery("mijn zoon speelt bij de pupillen");

    await user.click(
      await screen.findByRole("button", { name: "Ja, toon contact" }),
    );

    expect(
      await screen.findByRole("link", { name: "Staf van U9" }),
    ).toHaveAttribute("href", "/ploegen/kcvve-u9#staf");
    expect(screen.queryByText("Bedoel je deze ploeg?")).toBeNull();
    expect(trackEvent).toHaveBeenCalledWith("organigram_team_guess_answered", {
      answer: "yes",
      team_age: "U9",
    });
    await waitFor(() =>
      expect(trackEvent).toHaveBeenCalledWith("organigram_team_card_shown", {
        match_kind: "ai",
        team_ages: "U9",
      }),
    );
  });

  it('"Nee" hides the question and fires the event, no card', async () => {
    const user = userEvent.setup();
    renderWithTeams();
    typeQuery("mijn zoon speelt bij de pupillen");

    await user.click(await screen.findByRole("button", { name: "Nee" }));

    expect(screen.queryByText("Bedoel je deze ploeg?")).toBeNull();
    expect(screen.queryByRole("link", { name: /^Staf van/ })).toBeNull();
    expect(trackEvent).toHaveBeenCalledWith("organigram_team_guess_answered", {
      answer: "no",
      team_age: "U9",
    });
    expect(trackEvent).not.toHaveBeenCalledWith(
      "organigram_team_card_shown",
      expect.anything(),
    );
  });

  it("shows nothing when the AI found none", async () => {
    vi.mocked(fetch).mockImplementation(async () =>
      Response.json({ age: null }),
    );
    renderWithTeams();
    typeQuery("mijn zoon speelt bij de pupillen");
    await waitFor(() => expect(guessCalls()).toHaveLength(1));
    await settle();
    expect(screen.queryByText("Bedoel je deze ploeg?")).toBeNull();
  });
});
