/**
 * Pure view-model derivation for `/tegenstander/[clubId]` (#2463).
 *
 * Reduces each flagship senior squad's own, unreduced `OpponentHistory` read
 * into the page's per-squad section shape. Kept free of Effect/React so it
 * can be unit-tested in isolation — same rationale as `first-teams.ts`
 * (`src/lib/utils/first-teams.ts`), which this module
 * mirrors: the page's `fetchOpponentData` stays thin Effect plumbing (fan
 * out to the BFF, one read per squad from `selectSeniorTeams`) and hands the
 * raw per-squad reads here to turn into sections.
 *
 * The five `reduce` calls this ticket removes (wins/draws/losses/goalsFor/
 * goalsAgainst summed across squads) have no replacement here — each
 * section renders its own squad's BFF-computed `summary` straight through,
 * per the Effect & Server Component rule in `apps/web/CLAUDE.md`: "The BFF
 * owns all aggregated and derived values ... never re-derive them in a
 * Server Component."
 */
import type { Match, OpponentHistory } from "@kcvv/api-contract";
import { parsePsdId } from "@/lib/utils/psd-id";

/**
 * The team fields needed to identify a squad and label its section.
 * `psdId` is required (a `string`, never `null`) because every caller has
 * already passed the team through `selectSeniorTeams`, which only admits
 * teams carrying one. `squadLabel` is the canonical display name
 * (`teamDisplayName`, e.g. "A-ploeg" / "B-ploeg") — already resolved by
 * `TeamRepository.findAll()`'s `toTeamNavVM` at the repository boundary, so
 * it is taken as-is here rather than re-derived a second time.
 */
export interface OpponentSquadTeam {
  psdId: string;
  squadLabel: string;
}

/** One squad's raw BFF read. `history` is `null` on a 404 — this squad has
 *  never met the opponent, which is not the same as an empty section — and
 *  on a transient upstream failure, which sets `unavailable`. */
export interface SquadHistoryResult {
  team: OpponentSquadTeam;
  history: OpponentHistory | null;
  unavailable?: boolean;
}

/**
 * One flagship senior squad's own, unreduced head-to-head record — one
 * section, one heading, one summary card, one season-grouped list. No field
 * here is ever computed across more than one squad.
 */
export interface SquadOpponentSection {
  /** PSD team id — a stable per-squad React key, never rendered. */
  teamPsdId: number;
  /** Canonical display name (`teamDisplayName`), e.g. "A-ploeg" / "B-ploeg". */
  squadLabel: string;
  /** This squad's own BFF-computed summary — never summed with another's. */
  summary: OpponentHistory["summary"];
  /** This squad's own matches against the opponent, sorted newest-first. */
  matches: Match[];
}

export interface OpponentPageData {
  opponentName: string;
  opponentLogo?: string;
  /** A-ploeg first, then B-ploeg — the order `selectSeniorTeams` already
   *  guarantees by sorting its input on slug before this module ever sees it. */
  sections: SquadOpponentSection[];
  /** Squads whose read failed upstream (PSD budget, 5xx): named on the page
   *  as "even niet beschikbaar", never dropped as if they never played. */
  unavailableSquads: string[];
  /** Every squad the page shows, loaded or unavailable, in `results` order —
   *  so a failed A-ploeg still renders above a loaded B-ploeg. */
  squadOrder: string[];
}

const sortMatchesDescending = (matches: readonly Match[]): Match[] => {
  return [...matches].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  );
};

/**
 * Reduce every senior squad's raw BFF read into the page's per-squad section
 * shape, or `null` when no squad has any history against this opponent —
 * the route's `notFound()` case, unchanged from before this ticket. A squad
 * whose read 404'd (`history: null`) or came back with zero matches
 * contributes no section at all, never an empty one (#2463 rule).
 */
export const buildOpponentPageData = (
  clubId: number,
  results: readonly SquadHistoryResult[],
): OpponentPageData | null => {
  const sections: SquadOpponentSection[] = results
    .filter(
      (r): r is SquadHistoryResult & { history: OpponentHistory } =>
        r.history != null && r.history.matches.length > 0,
    )
    .flatMap((r) => {
      // A psdId `parsePsdId` rejects (blank, leading zero, junk) is no squad to show.
      const teamPsdId = parsePsdId(r.team.psdId);
      return teamPsdId === null
        ? []
        : [
            {
              teamPsdId,
              squadLabel: r.team.squadLabel,
              summary: r.history.summary,
              matches: sortMatchesDescending(r.history.matches),
            },
          ];
    });

  if (sections.length === 0) return null;

  // Opponent identity (name/logo) is shared by the hero across every squad
  // section — derived from the single most recent match of ANY squad, same
  // "newest logo/name wins" rule the single-card version used. Every section
  // is guaranteed at least one match (the filter above drops any squad with
  // zero), so `matches[0]` — already sorted descending — is each squad's own
  // newest match; comparing just those "heads" finds the page's newest
  // without re-sorting every match on the page a second time.
  const newestMatch = sections
    .map((s) => s.matches[0]!)
    .reduce((newest, m) =>
      m.date.getTime() > newest.date.getTime() ? m : newest,
    );
  const opponentTeam =
    newestMatch.home_team.id === clubId
      ? newestMatch.home_team
      : newestMatch.away_team;

  return {
    opponentName: opponentTeam.name,
    opponentLogo: opponentTeam.logo,
    sections,
    unavailableSquads: results
      .filter((r) => r.unavailable)
      .map((r) => r.team.squadLabel),
    squadOrder: results
      .filter(
        (r) =>
          r.unavailable ||
          sections.some((s) => s.squadLabel === r.team.squadLabel),
      )
      .map((r) => r.team.squadLabel),
  };
};

/** `"N wedstrijden"`, singular at one — per squad, never a page-wide total. */
export const matchCountLabel = (matchCount: number): string => {
  return `${matchCount} ${matchCount === 1 ? "wedstrijd" : "wedstrijden"}`;
};

/**
 * Head-to-head description shared by the page's own lead paragraph and its
 * metadata `description`/`og:description` — one phrasing, two surfaces, so
 * they never drift apart. Not a Writer Rule fallback-chain case (that
 * carve-out, in `apps/web/CLAUDE.md` under "The Writer Rule — rendering
 * absence", licenses metadata *composing a fallback chain* a rendered slot
 * never would, e.g. `tagline ?? divisionFull ?? division`); this is simpler
 * — #2464 asks for the page's existing lead verbatim, not a second phrasing
 * invented beside it, so both surfaces call this one function.
 */
export const opponentHistoryDescription = (opponentName: string): string => {
  return `Alle onderlinge duels tussen KCVV Elewijt en ${opponentName}, per seizoen.`;
};
