/**
 * A club board's view over plain data (#4116, ADR 0003): the real board page
 * renders, nothing is mocked.
 */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { dataLayerEventsNamed } from "@/lib/analytics/data-layer-events.mocks";
import { BoardPageView } from "./view";
import type { BoardPageData } from "./loader";

const data = (over: Partial<BoardPageData> = {}): BoardPageData => ({
  slug: "bestuur",
  header: {
    name: "Bestuur",
    tagline: "Het kloppend hart van de club.",
    teamType: "club",
  },
  body: null,
  staff: [
    { id: "m-1", firstName: "Rudy", lastName: "Bautmans", role: "Voorzitter" },
  ],
  ...over,
});

describe("BoardPageView", () => {
  it("renders the team's name and tagline as the hero", () => {
    render(<BoardPageView {...data()} />);

    expect(
      screen.getByRole("heading", { level: 1, name: /bestuur/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Het kloppend hart van de club."),
    ).toBeInTheDocument();
  });

  it("renders the up-link to /club", () => {
    render(<BoardPageView {...data()} />);

    const upLink = screen.getByTestId("up-link");
    expect(upLink).toHaveAttribute("href", "/club");
    expect(upLink).toHaveTextContent("De club");
  });

  it("renders the board members", () => {
    render(<BoardPageView {...data()} />);

    const card = screen.getByTestId("player-card");
    expect(card).toHaveTextContent("Rudy");
    expect(card).toHaveTextContent("Bautmans");
    expect(card).toHaveTextContent("Voorzitter");
  });

  it("points the breadcrumb at the route's own slug", () => {
    const { container } = render(
      <BoardPageView {...data({ slug: "jeugdbestuur" })} />,
    );

    const trail = container.querySelector(
      'script[type="application/ld+json"]',
    )?.innerHTML;
    expect(trail).toContain("/club/jeugdbestuur");
    expect(trail).toContain("De club");
  });

  it("fires board_view with the board slug", () => {
    render(<BoardPageView {...data({ slug: "angels" })} />);

    expect(dataLayerEventsNamed("board_view")).toEqual([
      { event: "board_view", board: "angels" },
    ]);
  });
});
