/**
 * The scheurkalender's data (#3992, ADR 0003): the full-season A + B league
 * fixtures of the senior teams, in the poster's shape, and the season label.
 * `page.tsx` runs it; a test gives it `SanityService.layerTest` and
 * `BffService.layerTest`.
 */
import { Effect } from "effect";
import { BffService, BFF_FAN_OUT_CONCURRENCY } from "@/lib/effect/bff-service";
import { degradeSection } from "@/lib/effect/degrade";
import { findTeams } from "@/lib/repositories/team.repository";
import { selectSeniorTeams } from "@/lib/utils/first-teams";
import type { Match } from "@/lib/effect/match.schema";
import { KCVV_CLUB_ID } from "@/lib/constants";
import { clubToday, toMatchDisplayZone } from "@/lib/utils/dates";
import { deriveSeason } from "@/lib/utils/season";
import type { ScheurkalenderMatch } from "@/components/scheurkalender/ScheurkalenderPage";

export interface ScheurkalenderPageData {
  matches: ScheurkalenderMatch[];
  season: string;
}

/** "B" for the squad whose name ends in " B", "A" for the first team. */
const squadLabel = (name: string): "A" | "B" => {
  return name.trim().endsWith(" B") ? "B" : "A";
};

const toScheurkalenderMatch = (
  match: Match,
  label: "A" | "B",
): ScheurkalenderMatch => {
  // getMatchesByTeam sets `is_home`; fall back to an exact club-id check on the
  // rare null (home_team.id is the club id; KCVV is 1235).
  const kcvvIsHome = match.is_home ?? match.home_team.id === KCVV_CLUB_ID;
  const opponent = kcvvIsHome ? match.away_team.name : match.home_team.name;
  return {
    id: match.id,
    // `toMatchDisplayZone` reads the calendar day off UTC, which is where the
    // BFF put the local kickoff wall-clock; re-zoning a late kickoff (≥22:00)
    // to Brussels would roll it to the next day (and possibly next weekend).
    date: toMatchDisplayZone(match.date).toISODate() ?? "",
    ...(match.time ? { time: match.time } : {}),
    opponent,
    kcvvLabel: label,
    kcvvIsHome,
  };
};

/**
 * The senior-team list is this sheet's subject — without it there is no way to
 * know which teams to query — so its failure stays in the error channel and the
 * caller takes the render down to the one global boundary. Each team's own
 * match read below is a section and degrades: one team's fixtures failing must
 * not blank the whole sheet.
 */
export const loadScheurkalenderPage = Effect.fn("loadScheurkalenderPage")(
  function* () {
    const bff = yield* BffService;

    // Senior A + B squads; the one whose name ends " B" is the B-team.
    // Uses the shared first-team filter rather than a local `age === "A"`
    // test: Reserven carries the senior age code "A" too, so the local test
    // put its league fixtures on the poster the moment its `showInNavigation`
    // was turned on — labelled "A", since its name ends in neither suffix.
    const seniorTeams = selectSeniorTeams(yield* findTeams());

    // Full-season fixtures per team, in parallel. Each read degrades broadly: this ISR page is
    // prerendered at build, where the BFF can be unreachable — a transport
    // error (not just HttpNotFound) must degrade to an empty sheet rather
    // than fail the build. ISR self-heals once the BFF recovers on the next
    // revalidation. `degradeSection` logs the cause.
    const matchArrays = yield* Effect.all(
      seniorTeams.map((team) =>
        degradeSection(
          bff.getMatches(Number(team.psdId)),
          [] as readonly Match[],
          `[Scheurkalender] Failed to fetch matches for ${team.name} (psdId: ${team.psdId}); rendering the sheet without them.`,
        ),
      ),
      { concurrency: BFF_FAN_OUT_CONCURRENCY },
    );

    // League only, labelled by the queried squad (getMatches doesn't set
    // kcvv_team_label), deduped by match id. Gate on the structured
    // competitionType — `competition` is a division name, not "Competitie".
    const byId = new Map<number, ScheurkalenderMatch>();
    matchArrays.forEach((matches, index) => {
      const label = squadLabel(seniorTeams[index]!.name);
      for (const match of matches) {
        if (match.competitionType !== "league") continue;
        if (byId.has(match.id)) continue;
        byId.set(match.id, toScheurkalenderMatch(match, label));
      }
    });

    // Sort by date, then kickoff time.
    const matches = [...byId.values()].sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.time ?? "").localeCompare(b.time ?? ""),
    );

    // The bare label — this masthead has no room for the word "Seizoen"
    // (#2546). `date` is already `YYYY-MM-DD` normalised through
    // `toMatchDisplayZone` above, which is the zone `deriveSeason` reads.
    // `find`, not `matches[0]`: `toScheurkalenderMatch` writes `date: ""`
    // for a BFF date Luxon cannot parse, and `""` sorts first under
    // `localeCompare` — so the anchor could be the one broken fixture.
    // `??` does not catch it either (`""` is not nullish), and
    // `deriveSeason("")` yields `’NaN/’NaN`, which would print in the
    // masthead and the print footer (#2546 review).
    const season = deriveSeason(
      matches.find((match) => match.date)?.date ?? clubToday(),
    ).label;

    return { matches, season } satisfies ScheurkalenderPageData;
  },
);
