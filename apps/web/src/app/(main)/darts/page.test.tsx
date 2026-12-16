import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DARTS_VIDEO_ANCHOR, dartsFacts as darts } from "@kcvv/api-contract";
import DartsPage from "./page";

describe("/darts", () => {
  // The signup block reads the spots left on mount; keep it off the network.
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ spotsLeft: 24 }))),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  // The block closes itself after the event day, so the clock is pinned to a
  // day before it for every test that expects the form.
  const beforeEventDay = () =>
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2026-12-01T10:00:00Z"),
    });

  it("does not print the print-only legal line", () => {
    beforeEventDay();
    const { container } = render(<DartsPage />);

    expect(darts.wettelijk.regel).toBe("Verboden op de openbare weg te gooien");
    expect(container.textContent).not.toContain(darts.wettelijk.regel);
  });

  it("replaces the undecided signup placeholder with the form", () => {
    beforeEventDay();
    const { container } = render(<DartsPage />);

    expect(container.textContent).not.toContain("Binnenkort via deze pagina");
    expect(
      screen.getByRole("button", { name: /Schrijf onze ploeg in/ }),
    ).toBeInTheDocument();
  });

  it("shows the hours from the facts file", () => {
    render(<DartsPage />);

    expect(screen.getByText(darts.uren.deuren)).toBeInTheDocument();
    expect(screen.getByText(darts.uren.eersteWorp)).toBeInTheDocument();
    expect(screen.getByText("Eerste wedstrijden")).toBeInTheDocument();
    expect(screen.queryByText("Eerste worp")).toBeNull();
  });

  it("says in rule 1 that teams throw in from check-in until the first matches", () => {
    const { container } = render(<DartsPage />);

    const rule1 = container.querySelectorAll("ol > li")[0]?.textContent;
    expect(rule1).toContain("ingooien mogelijk vanaf aanmelding tot 10u40");
    expect(rule1).toContain("start eerste wedstrijden om 11u00");
  });

  it("asks no one to show their darts at the desk", () => {
    render(<DartsPage />);

    expect(screen.queryByText(/Toon ze bij het onthaal/)).toBeNull();
  });

  it("lists every rule, numbered, with its marked words bold", () => {
    const { container } = render(<DartsPage />);

    const rules = container.querySelectorAll("ol > li");
    expect(rules).toHaveLength(darts.reglement.regels.length);
    expect(rules[0]?.querySelector("strong")?.textContent).toBe(
      "Ploegen van vier, minimum 16 jaar.",
    );
    expect(container.textContent).not.toContain("**");
    expect(screen.getByText(darts.reglement.slot)).toBeInTheDocument();
  });

  it("marks neither the rules nor the food as undecided", () => {
    const { container } = render(<DartsPage />);

    expect(screen.getByText(darts.eten.tekst)).toBeInTheDocument();
    expect(container.textContent).not.toContain("nog te beslissen");
  });

  it("links the hero button to the signup block while it is open", () => {
    beforeEventDay();
    render(<DartsPage />);

    expect(screen.getByRole("link", { name: /Inschrijven/ })).toHaveAttribute(
      "href",
      "#inschrijven",
    );
  });

  it("drops the hero button together with the signup block after the event day", () => {
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2026-12-20T09:00:00Z"),
    });
    render(<DartsPage />);

    expect(screen.queryByRole("link", { name: /Inschrijven/ })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Schrijf onze ploeg in/ }),
    ).toBeNull();
  });

  it("shows the format video in the section mail 2 links to", () => {
    const { container } = render(<DartsPage />);

    const section = container.querySelector(`#${DARTS_VIDEO_ANCHOR}`);
    expect(
      section?.querySelector('[data-testid="video-block-poster"]'),
    ).toHaveProperty(
      "src",
      expect.stringContaining("/darts/formatvideo-poster.jpg"),
    );

    fireEvent.click(screen.getByTestId("video-block-play-pill"));
    expect(section?.querySelector("video source")?.getAttribute("src")).toBe(
      "/darts/formatvideo.mp4",
    );
  });
});
