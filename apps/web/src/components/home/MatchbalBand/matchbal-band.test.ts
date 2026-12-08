import { describe, it, expect } from "vitest";
import type { Match } from "@/lib/effect/match.schema";
import type { MatchbalEntryVM } from "@/lib/repositories/sponsor.repository";
import { pickMatchbalBand } from "./matchbal-band";

// The BFF date "…T15:00:00Z" is 15:00 Brussels: 14:00Z in winter.
const NOW = new Date("2026-12-04T09:00:00Z");

const match = (p: {
  id: number;
  date: string;
  status?: Match["status"];
  label?: string;
  time?: string;
  placeholder?: boolean;
  tournament?: boolean;
  isHome?: boolean;
}): Match =>
  ({
    id: p.id,
    date: new Date(p.date),
    time: p.time,
    home_team: { id: 1, name: "KCVV Elewijt" },
    away_team: { id: 2, name: "Racing Mechelen" },
    status: p.status ?? "scheduled",
    kcvv_team_label: p.label,
    is_placeholder: p.placeholder,
    competitionType: p.tournament ? "tournament" : undefined,
    is_home: p.isHome,
  }) as unknown as Match;

const sponsor = {
  id: "sponsor-1",
  name: "Alupoort",
  url: "https://www.alupoort.be",
  logoUrl: "https://cdn.sanity.io/images/p/d/logo.png",
};
const entry = (matchId: number, overrides = {}): MatchbalEntryVM => ({
  matchId: String(matchId),
  sponsor: { ...sponsor, ...overrides },
});

describe("pickMatchbalBand", () => {
  it("names the team, day, time, both teams and the Sponsor of a Matchbal match", () => {
    const band = pickMatchbalBand(
      [match({ id: 7, date: "2026-12-06T15:00:00Z", label: "U21" })],
      [entry(7)],
      NOW,
    );
    expect(band).toEqual({
      sponsor,
      fixture: {
        team: "U21",
        teams: "KCVV Elewijt – Racing Mechelen",
        when: "Zo 6 december · 15:00",
      },
    });
  });

  it("takes the earliest upcoming match of any team that has a Matchbal", () => {
    const band = pickMatchbalBand(
      [
        match({ id: 3, date: "2026-12-20T15:00:00Z", label: "A-Ploeg" }),
        match({ id: 2, date: "2026-12-07T19:00:00Z", label: "U21" }),
        match({ id: 1, date: "2026-12-05T15:00:00Z", label: "U15" }),
      ],
      [entry(3, { name: "Garage" }), entry(2, { name: "Bakkerij" })],
      NOW,
    );
    expect(band?.fixture.team).toBe("U21");
    expect(band?.sponsor.name).toBe("Bakkerij");
  });

  it("drops a match that has kicked off, by the real Brussels kickoff", () => {
    // 10:00 Brussels is 09:00Z; "now" is 10:30 Brussels.
    const started = match({
      id: 1,
      date: "2026-12-04T10:00:00Z",
      label: "U21",
    });
    const later = match({ id: 2, date: "2026-12-04T15:00:00Z", label: "U15" });
    const now = new Date("2026-12-04T09:30:00Z");
    expect(pickMatchbalBand([started], [entry(1)], now)).toBeNull();
    expect(
      pickMatchbalBand([started, later], [entry(1), entry(2)], now)?.fixture
        .team,
    ).toBe("U15");
  });

  it("keeps the newest Matchbal when two name one match (the list is oldest first)", () => {
    const band = pickMatchbalBand(
      [match({ id: 7, date: "2026-12-06T15:00:00Z" })],
      [entry(7, { name: "Oud" }), entry(7, { name: "Nieuw" })],
      NOW,
    );
    expect(band?.sponsor.name).toBe("Nieuw");
  });

  it("names an upcoming tournament fixture too", () => {
    const band = pickMatchbalBand(
      [
        match({
          id: 7,
          date: "2026-12-06T15:00:00Z",
          label: "U13",
          tournament: true,
        }),
      ],
      [entry(7)],
      NOW,
    );
    expect(band?.fixture.team).toBe("U13");
  });

  it("tags a KCVV-vs-KCVV match with the home side's label, whatever the feed order", () => {
    const home = match({
      id: 7,
      date: "2026-12-06T15:00:00Z",
      label: "U21",
      isHome: true,
    });
    const away = match({
      id: 7,
      date: "2026-12-06T15:00:00Z",
      label: "U17",
      isHome: false,
    });
    expect(pickMatchbalBand([away, home], [entry(7)], NOW)?.fixture.team).toBe(
      "U21",
    );
    expect(pickMatchbalBand([home, away], [entry(7)], NOW)?.fixture.team).toBe(
      "U21",
    );
  });

  it("is null without a Matchbal on any upcoming match", () => {
    expect(
      pickMatchbalBand(
        [match({ id: 1, date: "2026-12-06T15:00:00Z" })],
        [entry(99)],
        NOW,
      ),
    ).toBeNull();
    expect(pickMatchbalBand([], [entry(1)], NOW)).toBeNull();
  });

  it("skips a match that will not be played or is only a pitch reservation", () => {
    const matches = [
      match({ id: 1, date: "2026-12-05T15:00:00Z", status: "postponed" }),
      match({ id: 2, date: "2026-12-05T16:00:00Z", placeholder: true }),
    ];
    expect(pickMatchbalBand(matches, [entry(1), entry(2)], NOW)).toBeNull();
  });

  it("leaves the tag out when the match has no team label, and uses the feed's time", () => {
    const band = pickMatchbalBand(
      [match({ id: 7, date: "2026-12-06T15:00:00Z", time: "14:30" })],
      [entry(7)],
      NOW,
    );
    expect(band?.fixture.team).toBeUndefined();
    expect(band?.fixture.when).toBe("Zo 6 december · 14:30");
  });
});
