/**
 * Which Match the homepage's Matchbal band names (#3918), and what it says.
 * Kept free of React so it can be tested alone.
 *
 * Everything comes from the cached "coming matches, all teams" list
 * (`BffService.getUpcomingMatches`, #3920) and the `matchbal` documents: no
 * live match detail call. Kevin, 2026-11-29: a moved kick-off may show the old
 * time, or keep the band up past the real kick-off, for up to a day.
 */
import type { Match } from "@/lib/effect/match.schema";
import type {
  MatchbalEntryVM,
  MatchbalSponsorVM,
} from "@/lib/repositories/sponsor.repository";
import {
  formatMatchWidgetDate,
  kickoffMs,
  toMatchDisplayZone,
} from "@/lib/utils/dates";
import { matchRowKind } from "@/lib/utils/match-display";

export interface MatchbalFixture {
  /** Our side, e.g. "A-Ploeg" or "U21": any team can have a Matchbal. */
  team?: string;
  teams: string;
  /** "Zo 6 december · 15:00" */
  when: string;
}

export interface MatchbalBandData {
  sponsor: MatchbalSponsorVM;
  fixture: MatchbalFixture;
}

/**
 * The earliest match, of any team, that has a Matchbal and has not kicked off.
 * A match between two KCVV teams is in both teams' lists, with two team
 * labels: the home side's entry (`is_home`) wins, so the tag never depends on
 * the feed order. A postponed or cancelled match and a pitch reservation name
 * nobody's match, so they are skipped; an upcoming tournament fixture counts.
 */
export const pickMatchbalBand = (
  matches: readonly Match[],
  matchbals: readonly MatchbalEntryVM[],
  now: Date,
): MatchbalBandData | null => {
  const sponsorOf = new Map(matchbals.map((m) => [m.matchId, m.sponsor]));
  const next = matches
    .filter(
      (m) =>
        m.status === "scheduled" &&
        matchRowKind(m) !== "reservation" &&
        kickoffMs(m) > now.getTime() &&
        sponsorOf.has(String(m.id)),
    )
    .sort(
      (a, b) =>
        kickoffMs(a) - kickoffMs(b) ||
        Number(b.is_home === true) - Number(a.is_home === true),
    )[0];
  if (!next) return null;

  const time = next.time || toMatchDisplayZone(next.date).toFormat("HH:mm");
  return {
    sponsor: sponsorOf.get(String(next.id))!,
    fixture: {
      ...(next.kcvv_team_label ? { team: next.kcvv_team_label } : {}),
      teams: `${next.home_team.name} – ${next.away_team.name}`,
      when: `${formatMatchWidgetDate(next.date)} · ${time}`,
    },
  };
};
