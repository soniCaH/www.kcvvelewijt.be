/**
 * The match view with plain data (#3995, ADR 0003): no Sanity, no BFF, no
 * runtime. Pins the practical link (#3634), the matchday sponsor (#3917) and
 * the standings failure notice (#2576).
 */
import { dataLayerEventsNamed } from "@/lib/analytics/data-layer-events.mocks";
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MatchDetail } from "@kcvv/api-contract";
import type { MatchPageData } from "./loader";
import { createMatchDetail } from "./match-detail.fixtures";
import { matchDetailToHeroRow, formatMatchTitle, planMatchBody } from "./utils";
import { MatchPageView } from "./view";

const pageData = (
  over: Partial<MatchPageData> = {},
  matchOver: Partial<MatchDetail> = {},
): MatchPageData => {
  const match = createMatchDetail({ id: 3602, ...matchOver });
  const heroRow = matchDetailToHeroRow(match);
  return {
    matchId: "3602",
    numericId: 3602,
    match,
    heroRow,
    isReduced: heroRow.kind !== "match",
    matchLabel: formatMatchTitle(match),
    homeLineup: [],
    awayLineup: [],
    events: [],
    standings: [],
    matchbalSponsor: null,
    relatedRowItems: [],
    body: planMatchBody({
      hasLineup: false,
      hasEvents: false,
      hasStandings: false,
      hasRelated: false,
    }),
    ...over,
  };
};

describe("MatchPageView practical link (#3634)", () => {
  const LABEL = "Parking · inkom · kantine";

  it("links a Match with a venue to the club's practical information", () => {
    render(<MatchPageView {...pageData({}, { venue: "Sportpark Elewijt" })} />);

    const link = screen.getByRole("link", { name: LABEL });
    expect(link).toHaveAttribute("href", "/club/contact");
    // The arrow is decoration: the accessible name is the words alone.
    expect(link.querySelector("[aria-hidden='true']")).not.toBeNull();
  });

  it("renders no link on a Match without a venue", () => {
    render(<MatchPageView {...pageData()} />);

    expect(screen.queryByRole("link", { name: LABEL })).toBeNull();
  });

  it("sends exactly match_id, status and destination on a click", async () => {
    render(<MatchPageView {...pageData({}, { venue: "Sportpark Elewijt" })} />);

    await userEvent.click(screen.getByRole("link", { name: LABEL }));

    // `match_detail_view` also fires on mount; only the click is asserted.
    expect(dataLayerEventsNamed("match_practical_click")).toEqual([
      {
        event: "match_practical_click",
        match_id: 3602,
        status: "scheduled",
        destination: "/club/contact",
      },
    ]);
  });
});

describe("MatchPageView matchday sponsor (#3917)", () => {
  it("names the Matchbal Sponsor of this Match", () => {
    render(
      <MatchPageView
        {...pageData({
          matchbalSponsor: {
            id: "sponsor-1",
            name: "Alupoort",
            url: "https://www.alupoort.be",
            logoUrl: null,
          },
        })}
      />,
    );

    expect(screen.getByTestId("matchday-sponsor")).toHaveTextContent(
      "Matchbal aangeboden doorAlupoort",
    );
  });

  it("shows nothing for a Match without a Matchbal, and still renders the hero", () => {
    render(<MatchPageView {...pageData()} />);

    expect(screen.queryByTestId("matchday-sponsor")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });
});

describe("MatchPageView standings (#2576)", () => {
  it("renders a failure notice for a permanently failed ranking read", () => {
    render(
      <MatchPageView
        {...pageData({
          standings: null,
          body: planMatchBody({
            hasLineup: false,
            hasEvents: false,
            hasStandings: true,
            hasRelated: false,
          }),
        })}
      />,
    );

    expect(screen.getByText("KLASSEMENT")).toBeInTheDocument();
    expect(screen.getByText(/even niet beschikbaar/i)).toBeInTheDocument();
  });

  it("renders no standings section for an empty ranking", () => {
    render(<MatchPageView {...pageData()} />);

    expect(screen.queryByText("KLASSEMENT")).toBeNull();
  });
});

describe("MatchPageView body sections", () => {
  const FULL_BODY = planMatchBody({
    hasLineup: true,
    hasEvents: true,
    hasStandings: true,
    hasRelated: true,
  });
  const fullPage = () =>
    pageData(
      {
        homeLineup: [
          {
            name: "Home Keeper",
            number: 1,
            isCaptain: false,
            status: "starter",
          },
        ],
        awayLineup: [
          {
            name: "Away Spits",
            number: 9,
            isCaptain: false,
            status: "starter",
          },
        ],
        events: [
          {
            id: 1,
            type: "goal",
            minute: 12,
            team: "home",
            player: "Home Keeper",
          },
        ],
        standings: [
          {
            position: 1,
            team_id: 10,
            club_id: 1,
            team_name: "KCVV Elewijt",
            played: 1,
            won: 1,
            drawn: 0,
            lost: 0,
            goals_for: 1,
            goals_against: 0,
            goal_difference: 1,
            points: 3,
          },
        ],
        relatedRowItems: [
          { title: "Verslag", href: "/nieuws/verslag", badge: "VERSLAG" },
        ],
        body: FULL_BODY,
      },
      {
        status: "finished",
        home_team: { id: 1, name: "KCVV Elewijt", score: 1 },
        away_team: { id: 2, name: "KFC Turnhout", score: 0 },
      },
    );

  it("renders the lineup, events and standings sections and the related row", () => {
    render(<MatchPageView {...fullPage()} />);

    expect(screen.getByText("Wie er stond.")).toBeInTheDocument();
    expect(screen.getByText("Hoe het ging.")).toBeInTheDocument();
    // The table, not the failure notice: both branches carry the kicker.
    expect(screen.getByText("KLASSEMENT")).toBeInTheDocument();
    expect(
      within(screen.getByRole("table")).getByText("KCVV Elewijt"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/even niet beschikbaar/i)).toBeNull();
    expect(screen.getByRole("link", { name: /Verslag/ })).toHaveAttribute(
      "href",
      "/nieuws/verslag",
    );
  });

  it("puts a seam under the hero, between the sections and before the related row", () => {
    const { container } = render(<MatchPageView {...fullPage()} />);

    // hero | lineup | events | standings | related: four seams.
    expect(container.querySelectorAll("svg[data-color-pair]")).toHaveLength(4);
  });

  it("draws no seam when no body section and no related row follow the hero", () => {
    const { container } = render(<MatchPageView {...pageData()} />);

    expect(container.querySelectorAll("svg[data-color-pair]")).toHaveLength(0);
  });
});
