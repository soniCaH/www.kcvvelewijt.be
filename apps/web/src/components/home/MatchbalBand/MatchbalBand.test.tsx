import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/analytics/track-event", () => ({ trackEvent: vi.fn() }));
vi.mock("@/lib/analytics/hash-member-id", () => ({
  hashMemberId: (id: string) => `hash:${id}`,
}));

import { trackEvent } from "@/lib/analytics/track-event";
import { MatchbalBand } from "./MatchbalBand";

const sponsor = {
  id: "sponsor-1",
  name: "Alupoort",
  url: "https://www.alupoort.be",
  logoUrl: "https://cdn.sanity.io/images/p/d/logo.png",
};
const fixture = {
  team: "U21",
  teams: "KCVV Elewijt – Racing Mechelen",
  when: "Zo 6 december · 15:00",
};

describe("MatchbalBand", () => {
  beforeEach(() => vi.clearAllMocks());

  it("names the team, the day and time, both teams and the Sponsor", () => {
    render(<MatchbalBand sponsor={sponsor} fixture={fixture} />);
    expect(screen.getByText("U21")).toBeInTheDocument();
    expect(
      screen.getByText("Matchbal · Zo 6 december · 15:00"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("KCVV Elewijt – Racing Mechelen"),
    ).toBeInTheDocument();
    expect(screen.getByText(/aangeboden door/)).toHaveTextContent(
      "aangeboden door Alupoort",
    );
  });

  it("links the framed logo to the Sponsor", () => {
    render(<MatchbalBand sponsor={sponsor} fixture={fixture} />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "https://www.alupoort.be");
    expect(link).toHaveAttribute("data-sponsor-id", "sponsor-1");
    expect(screen.getByRole("img")).toHaveAttribute(
      "alt",
      "Alupoort — sponsor KCVV Elewijt",
    );
  });

  it("sends sponsor_click with source matchbal", async () => {
    render(<MatchbalBand sponsor={sponsor} fixture={fixture} />);
    await userEvent.click(screen.getByRole("link"));
    expect(trackEvent).toHaveBeenCalledWith("sponsor_click", {
      sponsor_id: "hash:sponsor-1",
      source: "matchbal",
    });
  });

  it("leaves out the tag without a team", () => {
    render(
      <MatchbalBand
        sponsor={sponsor}
        fixture={{ teams: fixture.teams, when: fixture.when }}
      />,
    );
    expect(screen.queryByText("U21")).toBeNull();
  });

  it("names the Sponsor inside the link when there is a url but no logo", () => {
    render(
      <MatchbalBand
        sponsor={{ ...sponsor, logoUrl: null }}
        fixture={fixture}
      />,
    );
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByRole("link", { name: "Alupoort" })).toHaveAttribute(
      "href",
      "https://www.alupoort.be",
    );
  });

  it("still carries the sponsor marker, as no link, without a url or logo", () => {
    const { container } = render(
      <MatchbalBand
        sponsor={{ ...sponsor, url: null, logoUrl: null }}
        fixture={fixture}
      />,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(
      container.querySelector('[data-sponsor-id="sponsor-1"]'),
    ).toHaveTextContent("Alupoort");
  });

  it("drops the 'aangeboden door' line when the Sponsor has no name", () => {
    render(
      <MatchbalBand sponsor={{ ...sponsor, name: "" }} fixture={fixture} />,
    );
    expect(screen.queryByText(/aangeboden door/)).toBeNull();
  });
});
