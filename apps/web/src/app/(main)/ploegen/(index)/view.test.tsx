/**
 * The team listing view over plain data (#3990, ADR 0003).
 *
 * Every `displayName` here is deliberately NOT the label this page used to
 * hardcode ("A-ploeg" / "B-ploeg") nor the slug-derived fallback ("U13"). A
 * fixture that agrees with the old constant cannot tell you which one the page
 * rendered, so these are editorial overrides an editor could plausibly type
 * (#2630).
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { groupTeamsForLanding } from "@/lib/utils/group-teams";
import type { TeamLandingItem } from "@/lib/utils/group-teams";
import { TeamsPageView } from "./view";

const teams: TeamLandingItem[] = [
  {
    _id: "a",
    name: "Eerste Elftallen A",
    displayName: "A-kern",
    slug: "eerste-elftallen-a",
    psdId: null,
    age: "A",
    division: "3NA",
    divisionFull: "Eerste Elftal A – 3e Nat. A",
    tagline: null,
    teamImageUrl: null,
    staff: null,
  },
  {
    _id: "b",
    name: "Eerste Elftallen B",
    displayName: "B-kern",
    slug: "eerste-elftallen-b",
    psdId: null,
    age: "A",
    division: "4P",
    divisionFull: "Eerste Elftal B – 4e Prov.",
    tagline: null,
    teamImageUrl: null,
    staff: null,
  },
  {
    _id: "u13",
    name: "KCVV Elewijt U13",
    displayName: "U13 Groen",
    slug: "kcvv-elewijt-u13",
    psdId: null,
    age: "U13",
    division: null,
    divisionFull: null,
    tagline: null,
    teamImageUrl: null,
    staff: null,
  },
];

const renderView = (items: TeamLandingItem[] = teams) =>
  render(<TeamsPageView {...groupTeamsForLanding(items)} />);

describe("/ploegen listing — Phase 6.C composition", () => {
  it("renders the editorial page header", () => {
    renderView();
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent).toContain("Onze ploegen");
  });

  it("renders A and B flagships", () => {
    renderView();
    const flagships = screen.getAllByTestId("team-flagship");
    expect(flagships).toHaveLength(2);
    expect(flagships[0]?.getAttribute("data-variant")).toBe("a");
    expect(flagships[1]?.getAttribute("data-variant")).toBe("b");
  });

  it("names each flagship from the team's display name, not a constant", () => {
    // The slot used to be labelled `category="A-ploeg"` inline, which meant an
    // editor could rename the team and this page would keep the old word.
    renderView();
    const flagships = screen.getAllByTestId("team-flagship");
    expect(flagships[0]?.textContent).toContain("A-kern");
    expect(flagships[1]?.textContent).toContain("B-kern");
  });

  it("does not head the directory as the youth section", () => {
    // The same component fills `/jeugd`, where `Jeugdwerking` is true. Here it
    // holds every team the two flagships above it leave out — Reserven among
    // them, a senior side with its own roster (#2641).
    renderView();

    const directory = screen.getByTestId("youth-directory");
    expect(directory).toHaveAttribute("aria-label", "Andere");
    expect(directory.textContent).not.toContain("Jeugdwerking");
  });

  it("captions the youth card with the team's display name", () => {
    renderView();
    expect(screen.getByTestId("youth-directory")).toBeInTheDocument();
    const youthCards = screen.getAllByTestId("youth-team-card");
    // "U13 Groen", not the bare age code — the caption used to come off `age`,
    // which two teams can share (#2630).
    expect(youthCards.some((c) => c.textContent?.includes("U13 Groen"))).toBe(
      true,
    );
  });

  it("renders the header and no flagship for an empty listing", () => {
    renderView([]);
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.queryAllByTestId("team-flagship")).toHaveLength(0);
  });

  it("falls back to the short division when a flagship team has no full one", () => {
    renderView(
      teams.map((t) => (t._id === "u13" ? t : { ...t, divisionFull: null })),
    );
    const flagships = screen.getAllByTestId("team-flagship");
    expect(flagships[0]?.textContent).toContain("3NA");
    expect(flagships[1]?.textContent).toContain("4P");
  });
});
