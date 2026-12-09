/**
 * The `/jeugd` view over plain data (#3994, ADR 0003): the real children
 * render, nothing is mocked.
 */
import { dataLayerEvents } from "@/lib/analytics/data-layer-events.mocks";
import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import {
  groupTeamsForLanding,
  type TeamLandingItem,
} from "@/lib/utils/group-teams";
import { JeugdPageView } from "./view";

const youthTeam = (age: string): TeamLandingItem => ({
  _id: `t-${age}`,
  name: `KCVV Elewijt ${age}`,
  displayName: `${age} Groen`,
  slug: `kcvv-elewijt-${age.toLowerCase()}`,
  age,
  psdId: null,
  division: null,
  divisionFull: null,
  tagline: null,
  teamImageUrl: null,
  staff: null,
});

const renderView = (teams: TeamLandingItem[] = []) =>
  render(
    <JeugdPageView
      youthByDivision={groupTeamsForLanding(teams).youthByDivision}
      articles={[]}
      editorialConfig={null}
    />,
  );

describe("/jeugd view — cream tracer composition", () => {
  it("renders the JeugdHero heading on cream (no SectionStack transitions)", () => {
    const { container } = renderView();

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /beter worden begint met plezier/i,
      }),
    ).toBeInTheDocument();
    // The legacy dark SectionStack + diagonal transitions are gone.
    expect(
      container.querySelectorAll('[data-testid="section-transition"]'),
    ).toHaveLength(0);
  });

  it("renders the filosofie/visie block with the #visie anchor", () => {
    const { container } = renderView();

    const visie = container.querySelector("section#visie");
    expect(visie).toBeInTheDocument();
    // Scope to the section — "Onze jeugdvisie" is also a nav-hub card title.
    expect(
      within(visie as HTMLElement).getByText("Onze jeugdvisie"),
    ).toBeInTheDocument();
  });

  it("no longer renders the legacy 'Word ook lid' CTA", () => {
    renderView();

    expect(
      screen.queryByRole("link", { name: /word ook lid/i }),
    ).not.toBeInTheDocument();
  });

  it("renders the closing JeugdCtaBand linking to /club/word-lid", () => {
    renderView();

    const cta = screen.getByRole("region", { name: "Schrijf je in" });
    expect(
      within(cta).getByRole("heading", {
        level: 2,
        name: /interesse in onze jeugd/i,
      }),
    ).toBeInTheDocument();
    expect(
      within(cta).getByRole("link", { name: /schrijf je in/i }),
    ).toHaveAttribute("href", "/club/word-lid");
  });

  it("fires jeugd_view on page view", () => {
    renderView();

    expect(dataLayerEvents()).toContainEqual({ event: "jeugd_view" });
  });

  it("fires jeugd_card_click when a nav-hub card is clicked", () => {
    renderView();

    screen.getByText("Word lid van KCVV").click();

    expect(dataLayerEvents()).toContainEqual(
      expect.objectContaining({ event: "jeugd_card_click", card_type: "nav" }),
    );
  });

  it("keeps the youth heading on the directory it shares with /ploegen", () => {
    renderView([youthTeam("U13")]);

    // `/ploegen` renders this same component over a wider set of teams and
    // passes a different heading (#2641); this route stays the youth section.
    expect(screen.getByTestId("youth-directory")).toHaveAttribute(
      "aria-label",
      "Jeugdwerking",
    );
    expect(
      screen.getByRole("heading", { level: 2, name: /jeugdwerking/i }),
    ).toBeInTheDocument();
  });

  describe("section nav (#3435)", () => {
    const chipHrefs = () =>
      within(screen.getByTestId("team-section-nav"))
        .getAllByRole("link")
        .map((link) => link.getAttribute("href") ?? "");

    it("jumps to the visie block, the hub and the team directory", () => {
      const { container } = renderView([youthTeam("U13")]);

      expect(chipHrefs()).toEqual(["#visie", "#ontdek", "#ploegen"]);
      // No dead anchors: every chip lands on a rendered section, and the
      // section takes focus on chip click like the team pages (#2478 rule 8).
      for (const href of chipHrefs()) {
        expect(container.querySelector(href)).toHaveAttribute("tabindex", "-1");
      }
    });

    it("drops the Ploegen chip when the directory does not render", () => {
      renderView();

      expect(chipHrefs()).toEqual(["#visie", "#ontdek"]);
    });
  });

  it("empty data: drops the divisions section, keeps a nav-only hub + the CTA", () => {
    const { container } = renderView();

    // 0 youth teams → <YouthDirectory> returns null (section dropped).
    expect(
      container.querySelector('[data-testid="youth-directory"]'),
    ).not.toBeInTheDocument();
    // 0 Jeugd articles → nav-only hub (the pinned nav cards remain).
    expect(screen.getByText("Word lid van KCVV")).toBeInTheDocument();
    // The CTA band still renders.
    expect(
      screen.getByRole("region", { name: "Schrijf je in" }),
    ).toBeInTheDocument();
  });
});
