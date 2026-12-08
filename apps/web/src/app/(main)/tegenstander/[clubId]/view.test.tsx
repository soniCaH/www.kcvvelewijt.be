/**
 * The opponent view with plain data (#3989, ADR 0003): no Sanity, no BFF, no
 * runtime. Pins what only a rendered DOM can prove from #2463: heading levels
 * descend without a same-level collision (`h1` hero, `h2` squad, `h3` match
 * count, never a second `h2`), every landmark has a unique accessible name,
 * and each squad has its own summary card.
 */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { Match, OpponentHistory } from "@kcvv/api-contract";
import { buildOpponentPageData, type OpponentPageData } from "./opponent-data";
import { OpponentPageView } from "./view";

const CLUB_ID = 11001;

const match = (id: number, date: string): Match => ({
  id,
  date: new Date(date),
  home_team: { id: 1235, name: "KCVV Elewijt" },
  away_team: { id: CLUB_ID, name: "Opponent FC" },
  status: "finished",
  competition: "3e Provinciale A",
  competitionType: "league",
  is_home: true,
});

const history = (wins: number, matches: Match[]): OpponentHistory => ({
  opponent: { id: CLUB_ID, name: "Opponent FC" },
  summary: { wins, draws: 0, losses: 0, goalsFor: wins * 2, goalsAgainst: 0 },
  matches,
});

const A = { psdId: "1", squadLabel: "A-ploeg" };
const B = { psdId: "2", squadLabel: "B-ploeg" };

const pageData = (
  results: Parameters<typeof buildOpponentPageData>[1],
): OpponentPageData => {
  const data = buildOpponentPageData(CLUB_ID, results);
  if (!data) throw new Error("the fixture has no history");
  return data;
};

const both = pageData([
  { team: A, history: history(4, [match(1, "2026-02-14")]) },
  { team: B, history: history(3, [match(2, "2026-02-14")]) },
]);

describe("OpponentPageView", () => {
  it("descends h1 hero, h2 squad, h3 match count, never a second h2", () => {
    render(<OpponentPageView clubId={CLUB_ID} {...both} />);

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["A-ploeg.", "B-ploeg."]);
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(2);
  });

  it("gives every landmark a unique accessible name", () => {
    // Both squads met this opponent in the SAME season: the exact collision
    // the old per-season `<section aria-label={seasonLabel}>` produced once a
    // second squad existed.
    render(<OpponentPageView clubId={CLUB_ID} {...both} />);

    const names = screen
      .getAllByRole("region")
      .map((el) => el.getAttribute("aria-label"));
    expect(names).toEqual(["A-ploeg", "B-ploeg"]);
  });

  it("renders exactly one disambiguated summary card per squad", () => {
    render(<OpponentPageView clubId={CLUB_ID} {...both} />);

    expect(screen.getByTestId("opponent-summary-1")).toHaveTextContent("4");
    expect(screen.getByTestId("opponent-summary-2")).toHaveTextContent("3");
    expect(screen.queryByTestId("opponent-summary")).not.toBeInTheDocument();
  });

  it("renders one section when only one squad has history", () => {
    render(
      <OpponentPageView
        clubId={CLUB_ID}
        {...pageData([
          { team: A, history: history(1, [match(1, "2026-02-14")]) },
          { team: B, history: null },
        ])}
      />,
    );

    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(1);
    expect(screen.getByTestId("opponent-summary-1")).toBeInTheDocument();
  });

  it("names a squad whose read failed upstream, in its place", () => {
    render(
      <OpponentPageView
        clubId={CLUB_ID}
        {...pageData([
          { team: A, history: history(4, [match(1, "2026-02-14")]) },
          { team: B, history: null, unavailable: true },
        ])}
      />,
    );

    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["A-ploeg.", "B-ploeg."]);
    expect(screen.getByRole("region", { name: "B-ploeg" })).toHaveTextContent(
      "even niet beschikbaar",
    );
  });

  it("keeps a failed A-ploeg above a loaded B-ploeg", () => {
    render(
      <OpponentPageView
        clubId={CLUB_ID}
        {...pageData([
          { team: A, history: null, unavailable: true },
          { team: B, history: history(3, [match(2, "2026-02-15")]) },
        ])}
      />,
    );

    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["A-ploeg.", "B-ploeg."]);
  });

  it("prints the season band as Seizoen + the bare helper label", () => {
    // #2546 AC 3: `deriveSeason` returns `’25/’26` with no leading word, and
    // this band is the one surface that adds it back. Without this, dropping
    // the `Seizoen ${…}` template here would ship silently: `SeasonBand` has
    // no story and therefore no VR baseline either.
    render(<OpponentPageView clubId={CLUB_ID} {...both} />);

    expect(screen.getAllByText("Seizoen ’25/’26")).toHaveLength(2);
  });
});
