/**
 * The match page's data (#3995, ADR 0003): one match, the six reads around it
 * and everything the view needs, reduced to plain props. `page.tsx` runs it;
 * a test gives it `SanityService.layerTest` and `BffService.layerTest`.
 *
 * The match itself is read first (`./read.ts`, shared with the layout and
 * `generateMetadata`). The reads here depend only on `match` / `matchId` and
 * never on each other, so they run as one wave: `max()` latency rather than
 * `sum()` (#2441). Each Sanity read is a section and degrades to its own
 * fallback, logged: none is load-bearing enough to take the page down.
 *
 * The BFF ranking read is the one that can fail the page: a transient failure
 * stays in the error channel (`page.tsx` lets it reject, so ISR keeps the last
 * good render) and a permanent one degrades to `null`. See `loadStandings`.
 */
import { Effect } from "effect";
import type {
  MatchDetail,
  MatchEvent,
  RankingEntry,
  RankingTable,
} from "@kcvv/api-contract";
import { KCVV_CLUB_ID } from "@/lib/constants";
import { BffService, type BffError } from "@/lib/effect/bff-service";
import { degradeSection } from "@/lib/effect/degrade";
import { findArticlesByLinkedMatch } from "@/lib/repositories/article.repository";
import { findGalleriesByLinkedMatch } from "@/lib/repositories/photoGallery.repository";
import { findKeeperPsdIds } from "@/lib/repositories/player.repository";
import { findMatchbalSponsor } from "@/lib/repositories/sponsor.repository";
import { findTeams } from "@/lib/repositories/team.repository";
import type { MatchbalSponsorVM } from "@/lib/repositories/sponsor.repository";
import { mergeRelatedRow } from "@/components/related/mergeRelatedRow";
import type { LineupPlayer, MatchHeroRow } from "@/components/match";
import {
  mapGalleriesToRelatedRow,
  matchArticlesToRelatedRow,
} from "@/lib/utils/article-related-items";
import type { RelatedRowItem } from "@/lib/utils/related-content.types";
import { teamHref } from "@/lib/utils/team-href";
import {
  enrichLineupWithKeeperFlag,
  formatMatchTitle,
  hasOpponentPage,
  matchDetailToHeroRow,
  planMatchBody,
  transformLineupPlayer,
  type MatchBodyPlan,
} from "./utils";

export interface MatchPageData {
  /** The route's own `matchId`, as the visitor wrote it. */
  readonly matchId: string;
  readonly numericId: number;
  readonly match: MatchDetail;
  readonly heroRow: MatchHeroRow;
  /** A pitch reservation or a tournament fixture with no result yet. */
  readonly isReduced: boolean;
  readonly matchLabel: string;
  readonly homeLineup: readonly LineupPlayer[];
  readonly awayLineup: readonly LineupPlayer[];
  readonly events: readonly MatchEvent[];
  /** `null`: the ranking read failed for good, so the section says so (#2576). */
  readonly standings: readonly RankingEntry[] | null;
  readonly matchbalSponsor: MatchbalSponsorVM | null;
  readonly relatedRowItems: RelatedRowItem[];
  readonly body: MatchBodyPlan;
}

/** Warn-and-degrade for the ranking read's genuine failure: a permanent
 *  `BffError` means this deploy cannot read what PSD sent, unlike
 *  `HttpNotFound` (handled in `loadStandings`; see its docblock). */
const warnAndDegradeRankingRead = (error: BffError) => {
  console.warn(
    `[fetchStandings] ${error.message} classified as permanent; degrading instead of retrying.`,
    { error },
  );
  return Effect.succeed(null);
};

/**
 * Match-day standings (#2162): league matches only. A cup/friendly/other match
 * has no meaningful league table, so this gates on the BFF's structured
 * `competitionType` (never on string-matching the Dutch label) and a resolved
 * `kcvv_team_id`; anything else triggers no ranking fetch at all. A
 * pitch-reservation placeholder (#2606) carries no result vocabulary, so it
 * never fetches either, even if one is ever miscategorised `league` upstream.
 *
 * Deliberately no bare catch on the ranking read (#2778): a transient failure
 * rejects, and at this route's 15-minute ISR window the last good page keeps
 * serving, instead of a successful-but-wrong render cached for the window.
 * There is no cheaper failure domain to isolate this read into than the whole
 * page: the site has no PPR or streaming, so every read of a render fails the
 * page the same way.
 *
 * A permanent failure (a payload this deploy cannot decode) resolves to `null`
 * instead of `[]`, so `<MatchStandingsSection>` can tell it from a genuinely
 * empty ranking and render a failure notice (#2576).
 *
 * **A 404 is deliberately NOT one of the failures this degrades to `null`.**
 * The BFF maps an *empty* upstream table list to the same `HttpNotFound` an
 * unknown `kcvv_team_id` gets: "no ranking published yet" and "no ranking read
 * at all" are indistinguishable there. Showing the failure notice for it would
 * put *"Het klassement is even niet beschikbaar"* on every youth fixture for
 * weeks before the association publishes a table. `HttpNotFound` therefore
 * resolves to `[]`: not applicable. This is why this read cannot reuse
 * `degradeIfPermanent`, which treats every permanent failure alike.
 *
 * The BFF hands back every official table this team plays in (#2631), so this
 * picks the one holding **both** sides of the match: a fixture belongs to
 * exactly one phase. Flattening instead would double a club that appears in an
 * autumn and a spring poule.
 */
export const loadStandings = Effect.fn("loadStandings")(function* (
  match: MatchDetail,
) {
  if (
    match.is_placeholder ||
    match.competitionType !== "league" ||
    match.kcvv_team_id == null
  ) {
    return [] as readonly RankingEntry[];
  }
  const teamId = match.kcvv_team_id;
  const bff = yield* BffService;
  const tables: readonly RankingTable[] | null = yield* bff
    .getRanking(teamId)
    .pipe(
      Effect.catchTag("HttpNotFound", () =>
        Effect.succeed([] as readonly RankingTable[]),
      ),
      Effect.catchIf(
        (error) => error.reason === "permanent",
        (error) => warnAndDegradeRankingRead(error),
      ),
    );
  if (tables === null) return null;

  const holds = (table: RankingTable, clubId: number) =>
    table.entries.some((e) => e.club_id === clubId);

  // Prefer the table holding both sides; fall back to one holding either, so a
  // phase that has published only one of the two clubs still renders the row
  // it has: what a single-table team got before this change.
  //
  // Ceiling: when two phases share both clubs, feed order decides and the
  // autumn table can front a spring fixture. Resolving that needs the match to
  // carry its own competition id, which the contract does not surface yet: it
  // lands with the December phase work (#2589 decision 5).
  const table =
    tables.find(
      (t) => holds(t, match.home_team.id) && holds(t, match.away_team.id),
    ) ??
    tables.find(
      (t) => holds(t, match.home_team.id) || holds(t, match.away_team.id),
    );
  return table?.entries ?? [];
});

export const loadMatchPage = Effect.fn("loadMatchPage")(function* (
  matchId: string,
  numericId: number,
  match: MatchDetail,
) {
  const {
    matchbalSponsor,
    keeperPsdIds,
    linkedArticles,
    galleries,
    standings,
    allTeams,
  } = yield* Effect.all(
    {
      // The matchday sponsor (Matchbal, #3917). Resilient: a Sanity outage
      // degrades to "no card".
      matchbalSponsor: degradeSection(
        findMatchbalSponsor(matchId),
        null,
        "[wedstrijd/[matchId]] matchbal lookup failed; rendering without the matchday sponsor.",
      ),
      // Keeper PSD ids from Sanity (memoised for 24h, see
      // `findKeeperPsdIds`). Used to flag KCVV-side keepers; the opponent side
      // falls back to the jersey-#1 heuristic. `undefined` (not an empty Set)
      // on a Sanity failure, so `enrichLineupWithKeeperFlag` can tell a failed
      // lookup and degrade BOTH sides to the jersey-#1 heuristic.
      keeperPsdIds: degradeSection(
        findKeeperPsdIds().pipe(
          Effect.map((ids): ReadonlySet<string> | undefined => ids),
        ),
        undefined,
        "[wedstrijd/[matchId]] Sanity keeper lookup failed, falling back to jersey-#1 heuristic on both sides.",
      ),
      // The editorial article(s) linked to this match (#1914): the article's
      // `linkedMatch` string id is the route `matchId` itself. Resilient: a
      // Sanity outage degrades to "no card".
      linkedArticles: degradeSection(
        findArticlesByLinkedMatch(matchId),
        [],
        "[wedstrijd/[matchId]] linked-article lookup failed; rendering without the article link card.",
      ),
      // Photo galleries linked to this match (#1471). A match can have several
      // (warmup / match / viering), chronologically. Resilient: a Sanity
      // outage degrades to "no galleries".
      galleries: degradeSection(
        findGalleriesByLinkedMatch(matchId),
        [],
        "[wedstrijd/[matchId]] gallery lookup failed; rendering without galleries.",
      ),
      standings: loadStandings(match),
      // Every one of KCVV's own teams (#2443 domain tier): the `findTeams`
      // list is searched for the team that played this match via
      // `match.kcvv_team_id`. Resilient: a Sanity outage degrades to "no KCVV
      // team card".
      allTeams: degradeSection(
        findTeams(),
        [],
        "[wedstrijd/[matchId]] team lookup failed; rendering without the RelatedRow team card.",
      ),
    },
    { concurrency: "unbounded" },
  );

  // The fourth adapter's output (#2802 review): `<MatchHero>` renders this
  // directly, and everything gated below it reads `heroRow.kind` rather than
  // re-deriving the reduced question from raw fields. A boolean placeholder
  // flag alone used to let a tournament fixture through every one of these
  // gates, shipping a two-competitor `SportsEvent` and a real lineup/events
  // section under a one-crest hero that names no confirmed opponent.
  const heroRow = matchDetailToHeroRow(match);
  const isReduced = heroRow.kind !== "match";

  // `MatchDetail` carries no `is_home` (the BFF leaves it off on purpose), so
  // the side is never known here: keeper enrichment uses the universal
  // jersey-#1 heuristic for both sides.
  const homeLineup =
    match.lineup?.home
      .map(transformLineupPlayer)
      .map((p) =>
        enrichLineupWithKeeperFlag(p, "home", undefined, keeperPsdIds),
      ) ?? [];
  const awayLineup =
    match.lineup?.away
      .map(transformLineupPlayer)
      .map((p) =>
        enrichLineupWithKeeperFlag(p, "away", undefined, keeperPsdIds),
      ) ?? [];

  const events: readonly MatchEvent[] = match.events ?? [];
  // Neither a pitch-reservation placeholder nor a tournament fixture with no
  // result yet shows a lineup, events, or result vocabulary (#2606/#2802
  // review): a self-match carries none of these upstream, and an unconfirmed
  // tournament opponent has nothing genuinely tied to *this* fixture either.
  // The guard is explicit rather than incidental so a stray BFF anomaly can't
  // leak a lineup onto a reduced page.
  const hasLineup =
    !isReduced && (homeLineup.length > 0 || awayLineup.length > 0);
  const hasEvents = !isReduced && events.length > 0;

  // `null` (a permanently-failed ranking read, #2576) renders a failure
  // notice rather than auto-hiding, so the section mounts for that case too
  // even though there is no table to show either way.
  const hasStandings = standings === null || standings.length > 0;

  // Domain tier (#2443 rule 4): every relation here is bounded (at most a
  // handful of cards) and defining (they say what THIS match is/was, not what
  // it did): the article(s) written about it, the KCVV squad that played it,
  // the opponent, and any linked galleries.
  const kcvvTeam = allTeams.find(
    (t) => t.psdId !== null && Number(t.psdId) === match.kcvv_team_id,
  );
  const kcvvTeamItems: RelatedRowItem[] = kcvvTeam
    ? [
        {
          title: kcvvTeam.displayName,
          href: teamHref(kcvvTeam.slug),
          imageUrl: kcvvTeam.teamImageUrl ?? undefined,
          artefact: kcvvTeam.teamImageUrl
            ? undefined
            : { kind: "team" as const },
          badge: "PLOEG",
          analyticsId: kcvvTeam.id,
          analyticsSource: "domain",
          analyticsType: "team",
          analyticsTargetSlug: kcvvTeam.slug,
        },
      ]
    : [];

  // The opponent card links to `/tegenstander/[clubId]`: an internal page, not
  // a Sanity document (opponent clubs have none). No card on a
  // pitch-reservation placeholder (#2606, both sides share KCVV's own club id):
  // "the opponent" is meaningless there. `/tegenstander/[clubId]` renders one
  // section per flagship squad `selectSeniorTeams` admits (A, then B) and 404s
  // when none of them has ever played the given club, so the card is
  // additionally gated to a league fixture of one of those squads (review
  // round 1, #2788): a youth or cup match would otherwise link straight into a
  // hard 404 on a noindex, off-nav page, and a Reserven one (Sanity `age` "A"
  // too) into a 404 or a page showing only A/B (#3289).
  const hasOpponentLink = hasOpponentPage(match.competitionType, kcvvTeam);
  const kcvvOpponent = (): typeof match.home_team | null => {
    if (match.home_team.id === KCVV_CLUB_ID) return match.away_team;
    if (match.away_team.id === KCVV_CLUB_ID) return match.home_team;
    return null;
  };
  const opponentClub =
    hasOpponentLink &&
    !match.is_placeholder &&
    match.home_team.id !== match.away_team.id
      ? kcvvOpponent()
      : null;
  const opponentItems: RelatedRowItem[] = opponentClub
    ? [
        {
          title: opponentClub.name,
          href: `/tegenstander/${opponentClub.id}`,
          imageUrl: opponentClub.logo,
          // `opponentClub.logo` is truthy on the `imageUrl` branch above, so
          // this artefact fallback only ever runs when it's falsy: no
          // `logoUrl` to forward (review round 1, #2788); `<Crest>` falls
          // back to an initialled disc.
          artefact: opponentClub.logo
            ? undefined
            : { kind: "club" as const, name: opponentClub.name },
          badge: "TEGENSTANDER",
          analyticsId: String(opponentClub.id),
          analyticsSource: "domain",
          analyticsType: "team",
          analyticsTargetSlug: String(opponentClub.id),
        },
      ]
    : [];

  const relatedRowItems = mergeRelatedRow({
    domain: [
      ...matchArticlesToRelatedRow(linkedArticles),
      ...kcvvTeamItems,
      ...opponentItems,
      ...mapGalleriesToRelatedRow(galleries),
    ],
    curated: [],
    reference: [],
    semantic: [],
    siblings: [],
  });

  return {
    matchId,
    numericId,
    match,
    heroRow,
    isReduced,
    matchLabel: formatMatchTitle(match),
    homeLineup,
    awayLineup,
    events,
    standings,
    matchbalSponsor,
    relatedRowItems,
    // Body order, seams and section spacing all come from this one plan
    // (#3306 / #3336): see `planMatchBody`.
    body: planMatchBody({
      hasLineup,
      hasEvents,
      hasStandings,
      hasRelated: relatedRowItems.length > 0,
    }),
  } satisfies MatchPageData;
});
