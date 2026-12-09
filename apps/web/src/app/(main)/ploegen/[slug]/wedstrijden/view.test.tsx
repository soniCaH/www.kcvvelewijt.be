/**
 * The team fixture list view over plain data (#3990, ADR 0003).
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { createRawMatch } from "@/lib/utils/match.fixtures";
import { transformMatchToSchedule } from "@/lib/utils/match-schedule";
import { teamVM } from "../team.fixtures";
import { TeamMatchesPageView } from "./view";

const NOW = new Date("2026-07-01T12:00:00Z");

const row = (id: number, date: string) =>
  transformMatchToSchedule(
    createRawMatch({ id, date: new Date(date), status: "scheduled" }),
  );

const renderView = (matches = [row(1, "2026-07-12T15:00:00.000Z")]) =>
  render(
    <TeamMatchesPageView
      team={teamVM()}
      psdTeamId={9401}
      matches={matches}
      now={NOW}
    />,
  );

describe("/ploegen/[slug]/wedstrijden", () => {
  // Freight Big has no 900 italic. An `<em>` that inherits the heading's
  // `font-display-big font-black` asks for a face the kit does not have, so
  // the year carries its own family (DESIGN.md, The Missing Italic Rule; #4077).
  it("sets the italic year of a month heading in Freight Display, not the heading's Freight Big", () => {
    renderView();

    const year = screen
      .getByRole("heading", { level: 2, name: /juli/i })
      .querySelector("em");
    expect(year).not.toBeNull();
    expect(year).toHaveClass("font-display");
  });

  it("groups the matches by month, in date order", () => {
    renderView([
      row(3, "2026-09-05T15:00:00.000Z"),
      row(1, "2026-07-12T15:00:00.000Z"),
      row(2, "2026-07-19T15:00:00.000Z"),
    ]);

    const months = screen
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
    expect(months).toEqual(["Juli ’26.", "September ’26."]);
  });

  it("highlights the next scheduled match, and only that one", () => {
    renderView([
      row(1, "2026-07-12T15:00:00.000Z"),
      row(2, "2026-07-19T15:00:00.000Z"),
    ]);

    const next = screen.getAllByTestId("wedstrijden-next-match");
    expect(next).toHaveLength(1);
    expect(next[0]).toHaveAttribute("data-match-id", "1");
  });

  it("links back to the team and says so when there are no matches yet", () => {
    renderView([]);

    expect(screen.getByRole("link", { name: /U13/ })).toHaveAttribute(
      "href",
      "/ploegen/kcvv-elewijt-u13",
    );
    expect(
      screen.getByText("Nog geen wedstrijden gepland"),
    ).toBeInTheDocument();
  });

  it("still lists the matches of a team with no PSD id, marking none as KCVV's own side", () => {
    render(
      <TeamMatchesPageView
        team={teamVM({ psdId: null })}
        psdTeamId={null}
        matches={[row(1, "2026-07-12T15:00:00.000Z")]}
        now={NOW}
      />,
    );

    expect(screen.getAllByTestId("wedstrijden-next-match")).toHaveLength(1);
  });
});
