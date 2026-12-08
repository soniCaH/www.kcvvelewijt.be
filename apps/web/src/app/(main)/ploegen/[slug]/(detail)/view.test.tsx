/**
 * The team detail view over plain data (#3990, ADR 0003): the competitive
 * block's states, the heading outline, the youth enrolment band and the
 * subscribe panel. The loader's reads are `loader.test.ts`'s job; here the data
 * is handed in as the loader returns it.
 */
import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Match, RankingTable } from "@kcvv/api-contract";
import { teamVM } from "../team.fixtures";
import type { TeamBffData } from "./loader";
import { TeamPageView, type TeamPageViewProps } from "./view";

const NOW = new Date("2026-09-01T12:00:00Z");

/** A single OFFICIAL/league fixture, a week out so `hasVisibleMatches` reads
 *  it as a real "next" fixture — the shape that proves the team is in
 *  competition and that `#wedstrijden` has something to render. */
const leagueFixture = (id: number): Match => ({
  id,
  date: new Date(NOW.getTime() + 7 * 24 * 60 * 60 * 1000),
  time: "15:00",
  home_team: { id: 1235, name: "KCVV Elewijt" },
  away_team: { id: 42, name: "FC Perk" },
  status: "scheduled",
  competition: "3e Provinciale A",
  competitionType: "league",
  is_home: true,
});

const bff = (
  standings: TeamBffData["standings"],
  teamId = 9401,
): TeamBffData => ({ matches: [leagueFixture(teamId)], standings, teamId });

const renderView = (over: Partial<TeamPageViewProps> = {}) =>
  render(
    <TeamPageView
      team={teamVM()}
      psdTeamId={9401}
      relatedArticles={[]}
      bffData={bff([])}
      now={NOW}
      sponsors={null}
      {...over}
    />,
  );

/** A youth team with a squad + staff, and no competitive block: the state all
 *  26 team documents were in on 2026-08-18. */
const squadTeam = teamVM({
  id: "team-u8",
  name: "KCVV Elewijt U8",
  displayName: "U8",
  slug: "kcvv-elewijt-u8",
  age: "U8",
  ageGroup: "U8",
  psdId: "9501",
  players: [
    { id: "p1", firstName: "Jef", lastName: "Peeters", position: "Keeper" },
  ],
  staff: [
    { id: "s1", firstName: "Marc", lastName: "Van Damme", role: "Trainer" },
  ],
});

const renderSquad = (over: Partial<TeamPageViewProps> = {}) =>
  renderView({ team: squadTeam, psdTeamId: 9501, bffData: null, ...over });

describe("/ploegen/[slug] competitive block (#2795)", () => {
  it("an empty table reads as no-table: a real #klassement in its own voice — fixtures still render", () => {
    renderView({ bffData: bff([]) });

    expect(screen.getByTestId("standings-section").textContent).toContain(
      "Voor deze reeks is er geen klassement.",
    );
    expect(document.getElementById("klassement")).not.toBeNull();
    expect(screen.queryByText(/even niet beschikbaar/i)).toBeNull();
    expect(document.getElementById("wedstrijden")).not.toBeNull();
  });

  it("a null table (ranking failed permanently) renders the failure notice, not no-table — fixtures still render", () => {
    renderView({ bffData: bff(null) });

    expect(screen.queryByTestId("standings-section")).toBeNull();
    expect(document.getElementById("klassement")).toBeNull();
    expect(document.body.textContent).toContain("even niet beschikbaar");
    expect(document.body.textContent).toContain("Probeer het later opnieuw");
    expect(document.getElementById("wedstrijden")).not.toBeNull();
  });

  it("highlights KCVV's own ranking row: the view passes the club id, not the team's psdId (#3504)", () => {
    // The real feed's id spaces (measured 2026-10-17 on team 1): KCVV's
    // ranking row carries a per-competition `team_id` (523923) next to
    // `club_id` 1235 — neither is the psdId (9403 here) the page holds.
    const row = (position: number, team_id: number, club_id: number) => ({
      position,
      team_id,
      club_id,
      team_name: club_id === 1235 ? "KCVV Elewijt" : "FC Perk",
      played: 7,
      won: 2,
      drawn: 2,
      lost: 3,
      goals_for: 6,
      goals_against: 9,
      goal_difference: -3,
      points: 8,
    });
    const table: RankingTable = {
      competition_id: 1,
      competition_name: "3de Afdeling Voetb Vl A",
      entries: [row(1, 525208, 70), row(2, 523923, 1235)],
    };
    renderView({ bffData: bff([table], 9403), psdTeamId: 9403 });

    expect(screen.getAllByTestId("standings-kcvv-row")).toHaveLength(1);
  });

  it("hides #wedstrijden (and its seam) when every fixture is stuck at 'scheduled' in the past, keeping the klassement", () => {
    const past: Match = {
      ...leagueFixture(9401),
      date: new Date(NOW.getTime() - 7 * 24 * 60 * 60 * 1000),
    };
    renderView({ bffData: { matches: [past], standings: [], teamId: 9401 } });

    expect(document.getElementById("klassement")).not.toBeNull();
    expect(document.getElementById("wedstrijden")).toBeNull();
    expect(screen.queryByTestId("subscribe-panel")).toBeNull();
  });

  it("a failed fixtures read ('unavailable') closes the block to one status line", () => {
    renderView({ bffData: "unavailable" });

    expect(document.getElementById("klassement")).toBeNull();
    expect(document.getElementById("wedstrijden")).toBeNull();
    expect(screen.queryByTestId("standings-section")).toBeNull();
  });
});

describe("/ploegen/[slug] heading sweep — every gated section gets a real <h2> (#2637)", () => {
  it("youth page with squad + staff, no competitive block, no body/contactInfo: H1 → h2 Spelers → h2 Staf → h2 Trainingen & contact", () => {
    renderSquad();

    const headings = screen
      .getAllByRole("heading")
      .map((h) => ({ level: Number(h.tagName.slice(1)), text: h.textContent }));

    const h1 = headings.find((h) => h.level === 1);
    expect(h1?.text).toContain("U8");

    // Filtered to this page's own h2s, in relative order. The youth-only
    // "Sluit je aan" enrolment CTA (`<TeamEnrolmentCta>`) renders LAST —
    // after `#info`/"Trainingen & contact." — per #2639 (decided by #2543):
    // #2637 made `#info` render on every page, which stranded the CTA mid-page
    // as the page's first (and, on a thin youth page, only) content `<h2>`,
    // ahead of the coach and the training times.
    const ownHeadings = headings
      .filter((h) => h.level === 2)
      .map((h) => h.text)
      .filter((text): text is string =>
        [
          "Spelers.",
          "Staf.",
          "Trainingen & contact.",
          "Sluit je aan bij de jeugd van Elewijt.",
        ].includes(text ?? ""),
      );
    expect(ownHeadings).toEqual([
      "Spelers.",
      "Staf.",
      "Trainingen & contact.",
      "Sluit je aan bij de jeugd van Elewijt.",
    ]);

    // #3334: the staff run has no sibling, so no run-label h3 repeats "Staf."
    // under the display heading, and the run adds no second "Staf" region
    // inside `section#staf` (which already carries the aria-label).
    expect(headings.filter((h) => h.level === 3 && h.text === "Staf")).toEqual(
      [],
    );
    expect(screen.getAllByRole("region", { name: "Staf" })).toHaveLength(1);
    expect(document.getElementById("staf")).toHaveAttribute(
      "aria-label",
      "Staf",
    );

    expect(document.getElementById("klassement")).toBeNull();
    expect(document.getElementById("wedstrijden")).toBeNull();

    // The info section renders even with body/contactInfo both unset — the
    // routing copy alone keeps it on the page, as a section in the flow.
    const info = document.getElementById("info");
    expect(info).not.toBeNull();
    expect(info?.textContent).toContain(
      "De trainingsuren van U8 staan nog niet op de site.",
    );
    expect(info?.tagName).toBe("SECTION");
  });

  it("names the team in the Trainingen sentence by displayName, never ageGroup — pinned against the real production mismatch (kcvve-u16: age U17, displayName U16)", () => {
    // PSD's `age` (a competition band, shared across teams) disagrees with the
    // team's own resolved identity. `ageGroup` is `computeAgeGroup(age)`, so an
    // `ageGroup` fallback here would print "U17" — the same
    // head-a-different-team bug `teamDisplayName()` exists to close
    // (#2630/#2539).
    renderSquad({
      team: { ...squadTeam, age: "U17", ageGroup: "U17", displayName: "U16" },
    });

    const info = document.getElementById("info");
    expect(info?.textContent).toContain(
      "De trainingsuren van U16 staan nog niet op de site.",
    );
    expect(info?.textContent).not.toContain("van U17");
  });
});

describe("/ploegen/[slug] enrolment CTA band — moved position + in-view event (#2639)", () => {
  it('wraps the moved section in <TrackInView eventName="team_enrolment_cta_in_view">, around the unchanged component', () => {
    renderSquad();

    const wrapper = document.querySelector(
      '[data-track-event="team_enrolment_cta_in_view"]',
    );
    expect(wrapper).not.toBeNull();
    expect(wrapper?.textContent).toContain(
      "Sluit je aan bij de jeugd van Elewijt.",
    );
    expect(wrapper?.querySelector('a[href="/club/word-lid"]')).not.toBeNull();
  });

  it("earns no <TeamSectionNav> entry — the CTA is a call to action, not navigable content", () => {
    renderSquad();

    // This fixture's Staf/Spelers/Info trio still renders the sticky nav
    // (>1 item), so its absence here is a real assertion.
    const nav = screen.getByTestId("team-section-nav");
    expect(nav.textContent).not.toContain("Sluit je aan");
    expect(nav.textContent).not.toContain("Word lid");
  });

  it("senior teams still render no enrolment band, seam or wrapper at all", () => {
    renderSquad({ team: { ...squadTeam, teamType: "senior" } });

    expect(
      document.querySelector('[data-track-event="team_enrolment_cta_in_view"]'),
    ).toBeNull();
    // `textContent`, not `queryByText`: `<EditorialHeading emphasis>` splits the
    // heading into text + `<em>` + text, which the default matcher never joins.
    expect(document.body.textContent).not.toContain(
      "Sluit je aan bij de jeugd van Elewijt.",
    );
  });
});

describe("/ploegen/[slug] subscribe panel (#3644)", () => {
  it("shows the panel at the end of #wedstrijden with only this team's id in the href", () => {
    renderView();

    const section = document.getElementById("wedstrijden");
    const panel = screen.getByTestId("subscribe-panel");
    expect(section).toContainElement(panel);
    // The ticket starts closed behind its toggle (#3786).
    fireEvent.click(screen.getByRole("button", { name: "Zet in je agenda" }));
    const href = screen
      .getByRole("link", { name: /Zet in je agenda/ })
      .getAttribute("href");
    expect(href).toMatch(
      /^webcal:\/\/[^/]+\/api\/calendar\.ics\?teamIds=9401&/,
    );
  });

  it("links to /kalender with this team", () => {
    renderView();
    expect(
      screen.getByRole("link", { name: /Meer ploegen/, hidden: true }),
    ).toHaveAttribute("href", "/kalender?abonneer=9401");
  });

  it("drops the Meer ploegen link for a team /kalender does not list (#3788)", () => {
    renderView({ team: teamVM({ onKalender: false }) });
    // The ticket itself stays: only the link to `/kalender` goes.
    expect(screen.getByTestId("subscribe-panel")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Meer ploegen/, hidden: true }),
    ).toBeNull();
  });

  it("shows no subscribe panel for a team with no PSD id (#3642)", () => {
    renderView({ psdTeamId: null, bffData: null });
    expect(screen.queryByTestId("subscribe-panel")).toBeNull();
  });
});

describe("/ploegen/[slug] composition", () => {
  it("renders the sponsors wall it is given between the info section and the related row", () => {
    renderView({
      sponsors: <div data-testid="sponsors-slot" />,
      relatedArticles: [
        {
          id: "a1",
          title: "Zege tegen Perk",
          slug: "zege-tegen-perk",
          publishedAt: "2026-09-01T10:00:00Z",
          featured: false,
          tags: [],
          coverImageUrl: null,
          articleType: null,
          subjects: null,
          firstTransferFact: null,
          firstEventFact: null,
        },
      ],
    });

    const sponsors = screen.getByTestId("sponsors-slot");
    const info = document.getElementById("info")!;
    expect(
      info.compareDocumentPosition(sponsors) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const related = screen.getByRole("region", {
      name: /Blijf nog even hangen/,
    });
    expect(related).toHaveTextContent("Zege tegen Perk");
    expect(
      sponsors.compareDocumentPosition(related) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("makes the team photo a button naming the team when there is a full-size photo", () => {
    renderView({
      team: teamVM({
        teamImageUrl: "/fixtures/ploeg-a-crop.jpg",
        teamImageFullUrl: "/fixtures/ploeg-a-full.jpg",
      }),
    });

    expect(
      screen.getByRole("button", { name: "Teamfoto van U13 vergroten" }),
    ).toBeInTheDocument();
  });

  it("leaves the photo a plain image without a full-size one", () => {
    renderView({
      team: teamVM({
        teamImageUrl: "/fixtures/ploeg-a-crop.jpg",
        teamImageFullUrl: null,
      }),
    });

    expect(screen.queryByRole("button", { name: /vergroten/ })).toBeNull();
  });

  it("shows no subscribe panel when the fixtures render for a team with no PSD id", () => {
    renderView({ psdTeamId: null });

    expect(document.getElementById("wedstrijden")).not.toBeNull();
    expect(screen.queryByTestId("subscribe-panel")).toBeNull();
  });
});
