/**
 * The team detail page's data (#3990, ADR 0003): the team (read by the page,
 * shared with the layout and `generateMetadata` through `fetchTeamOrNull`), its
 * related articles, and the competitive block's BFF reads. `page.tsx` runs it;
 * a test gives it `SanityService.layerTest` and `BffService.layerTest`.
 */
import { Clock, Effect } from "effect";
import type { RankingTable } from "@kcvv/api-contract";
import { BffService, type BffServiceInterface } from "@/lib/effect/bff-service";
import { degradeSection } from "@/lib/effect/degrade";
import { isPermanentBffFailure } from "@/lib/effect/classify-bff-failure";
import { degradeIfPermanent } from "@/lib/effect/degrade-if-permanent";
import {
  findRelatedArticles,
  type ArticleVM,
} from "@/lib/repositories/article.repository";
import type { TeamDetailVM } from "@/lib/repositories/team.repository";
import { readTeamMatches } from "@/lib/server/match-data";
import type { CompetitiveFetchResult } from "@/lib/utils/competitive-block-state";
import { parsePsdId } from "@/lib/utils/psd-id";
import type { Metadata } from "next";
import { SITE_CONFIG, DEFAULT_OG_IMAGE } from "@/lib/constants";

/**
 * What the two BFF reads resolve to when they resolve — never the rejection.
 * `standings` is nullable (#2795): `null` means the ranking read failed
 * *permanently* while the fixtures read fulfilled. A value
 * `deriveCompetitiveBlockState` reads into `ranking-unavailable`, never
 * `no-table`. A genuine "no table published yet" (including the BFF's own
 * 404 for that case — see `readBffData`'s docblock) is the fulfilled value
 * `[]`, not `null`.
 */
export interface TeamBffData extends CompetitiveFetchResult {
  readonly teamId: number;
}

export interface TeamPageData {
  readonly team: TeamDetailVM;
  /** The team's strict PSD id (`parsePsdId`), or `null` when it has none. */
  readonly psdTeamId: number | null;
  readonly relatedArticles: ArticleVM[];
  /**
   * `null`: the team has no usable PSD id (a deliberate skip, not a failure).
   * `"unavailable"`: a permanent failure on the fixtures read.
   */
  readonly bffData: TeamBffData | "unavailable" | null;
  /** One clock read for the whole render (see the view's `showWedstrijden`). */
  readonly now: Date;
}

/**
 * The two BFF reads of the competitive block, in one wave.
 *
 * Deliberately no plain catch on either read (#2540 state 4 / #2636 AC 4). A
 * caught BFF failure would *succeed* — the empty render it produces gets
 * written into the ISR cache like any other, so an upstream blip on a
 * Sunday afternoon would silently delete the league table at peak traffic and
 * keep saying "the season hasn't started" for the whole window. Left to fail,
 * the same failure makes this loader fail, so ISR serves the last-good page
 * instead. `revalidate = 900` is the revalidation interval, not a maximum age:
 * while regeneration keeps failing the last good page is served past it,
 * recovering silently at the next successful regeneration.
 *
 * That is the right shape for a *transient* failure. It is the wrong shape for
 * a *permanent* one (#2636 finding 3): `generateStaticParams` returns `[]`, so a
 * team whose `psdId` is stale/mistyped in Sanity, or whose feed this deploy can
 * no longer decode, never once succeeds — there is no last-good page for ISR to
 * fall back to, ever, so every request would throw and the route would serve
 * `error.tsx` forever instead of the hero/squad/staff a broken competitive
 * block should still degrade to.
 *
 * The two reads resolve differently (#2795): a permanent failure on the
 * fixtures read still collapses the whole competitive block (`"unavailable"`;
 * there is no fixture data left to prove the team is even in competition), but
 * a permanent failure on the ranking read alone keeps the fixtures that
 * fulfilled: `standings` is `null`.
 *
 * - The **fixtures** read is classified with `isPermanentBffFailure`, the same
 *   call `degradeIfPermanent` makes.
 * - The **ranking** read goes through `degradeIfPermanent`
 *   (`lib/effect/degrade-if-permanent.ts`). **`HttpNotFound` is resolved to
 *   `[]` before it reaches it** (#2795 review round): the BFF maps an *empty*
 *   upstream table list to the same 404 a genuinely-unknown PSD team id gets,
 *   and the fixtures read alongside it already fulfilled for this exact id, so a
 *   same-id 404 here means "not published yet" (`no-table`), never
 *   `ranking-unavailable`. Only a permanent `BffError` — a response this deploy
 *   cannot decode — degrades to `null`.
 *
 * Either way, a transient failure fails the loader unchanged, preserving the
 * throw-for-ISR-fallback behaviour above. The one ordering: a permanent
 * fixtures failure returns "unavailable" first, so a transient ranking failure
 * rejects the loader only when the fixtures read did not fail permanently.
 *
 * `degradeIfPermanent` is deliberately not universal (decided, not outstanding —
 * #2782): `/tegenstander/[clubId]` and `/wedstrijd/[matchId]` stay narrow for
 * the same ISR reason, `share` and `sitemap.ts` for their own. Each site's own
 * comment records why. `/ploegen/[slug]/wedstrijden` is the counter-example
 * (#3041): its catch is gone, so every permanent failure on its matches read
 * shares the error boundary.
 */
const readBffData = Effect.fnUntraced(function* (psdTeamId: number) {
  const bff = yield* BffService;
  const [matches, standingsExit] = yield* Effect.all(
    [
      // Via `readTeamMatches` because this route's layout mounts
      // `<MatchStripSlot />` above the page, and on `/ploegen/eerste-elftallen-a`
      // the strip resolves to this very psdId — the same double-read the
      // homepage had (#2441).
      readTeamMatches(psdTeamId).pipe(
        Effect.catchIf(isPermanentBffFailure, () =>
          Effect.succeed("unavailable" as const),
        ),
      ),
      // Exited, not failed: a permanent fixtures failure wins over whatever
      // the ranking read did, as it always has.
      Effect.exit(readStandings(bff, psdTeamId)),
    ],
    { concurrency: 2 },
  );
  if (matches === "unavailable") return "unavailable" as const;
  // A rejection here is transient by construction: it fails the loader.
  return {
    matches,
    standings: yield* standingsExit,
    teamId: psdTeamId,
  } satisfies TeamBffData;
});

const readStandings = (bff: BffServiceInterface, psdTeamId: number) =>
  degradeIfPermanent(
    bff.getRanking(psdTeamId).pipe(
      // `apps/api/src/handlers/ranking.ts` maps BOTH "no ranking
      // published yet" (an empty upstream table list — the handler's own
      // `tables.length === 0` guard) AND a genuinely unknown/stale PSD
      // team id (`classifyHttpError` in `apps/api/src/psd/service.ts`,
      // any upstream 404) to the exact same `HttpNotFound` — the two
      // are indistinguishable from the HTTP status alone (verified
      // against both source files, #2795 review). This read already
      // knows the team exists in PSD: the fixtures read alongside it
      // fulfilled for this very `psdTeamId`, so a same-id 404 here
      // overwhelmingly means "not published yet," not "no such team."
      // Resolve it to `[]` BEFORE `degradeIfPermanent` classifies it,
      // the same split `/wedstrijd/[matchId]`'s `loadStandings` already
      // makes for the identical BFF ambiguity (#2576/#2778) — so
      // `no-table` stays reachable against real data, instead of every
      // not-yet-published youth ranking reading as `ranking-unavailable`.
      Effect.catchTag("HttpNotFound", () =>
        Effect.succeed([] as readonly RankingTable[]),
      ),
    ),
    null,
  );

export const loadTeamPage = Effect.fn("loadTeamPage")(function* (
  team: TeamDetailVM,
) {
  const psdTeamId = team.psdId ? parsePsdId(team.psdId) : null;

  // Both depend only on `team`, never on each other, so they share one wave
  // rather than serializing Sanity behind the BFF pair (#2441).
  //
  // #2627 guard: no `<Suspense>` boundary between the content-store (Sanity)
  // read and this PSD wave, on this route or on
  // `/ploegen/[slug]/wedstrijden`, without re-reading #2627 first. #2627
  // measured that streaming here pays for itself on ~18 requests per deploy
  // and costs a real 404 status code and the throw `readBffData` now relies
  // on: once a shell flushes, the response is locked at 200 and a PSD
  // rejection can only resolve *inside* the stream as error UI — which is
  // exactly the "cached lie" #2540/#2636 removed the two catches to avoid.
  const [relatedArticles, bffData] = yield* Effect.all(
    [
      // Same section, same verdict as `/spelers/[slug]` and `/staf/[slug]`
      // (#2433 rule 3/4): "Blijf nog even hangen." is polish, and its absence
      // asserts nothing, so it hides rather than taking the team page down.
      degradeSection(
        findRelatedArticles(team.id),
        [],
        "[ploegen/[slug]] related-articles lookup failed; rendering without the RelatedRow.",
      ),
      psdTeamId === null ? Effect.succeed(null) : readBffData(psdTeamId),
    ],
    { concurrency: 2 },
  );

  return {
    team,
    psdTeamId,
    relatedArticles,
    bffData,
    now: new Date(yield* Clock.currentTimeMillis),
  } satisfies TeamPageData;
});

/**
 * Page and Open Graph metadata for the team of `slug`. `null` (genuinely no
 * such team) is the only case that degrades to the "niet gevonden" fallback
 * (#2864).
 */
export const teamMetadata = (
  slug: string,
  team: TeamDetailVM | null,
): Metadata => {
  if (!team)
    return {
      title: "Team niet gevonden",
      // #2963/#2968: belt-and-braces. `../layout.tsx` now gets a real
      // 404 here, but this noindex stays in case a future
      // `loading.tsx`/ancestor boundary ever reintroduces the soft 200.
      robots: { index: false, follow: false },
    };

  // Tab, share card and heading all read the one resolved name, so a visitor is
  // never shown three names for one team (#2630).
  const displayName = team.displayName;
  const typeLabel = team.teamType === "youth" ? "Jeugdploeg" : "Ploeg";
  // The division moved here from the tagline. Deleting `computeTagline`'s
  // fallback was about the *hero*, where the mono pill already showed it — a
  // search result has no pill, so dropping it there too would degrade three
  // senior descriptions to a bare page type for no gain (#2630).
  const subtitle = team.tagline ?? team.divisionFull ?? team.division;
  const description = subtitle
    ? `${displayName} - ${subtitle}`
    : `${displayName} - KCVV Elewijt ${typeLabel}`;

  return {
    title: displayName,
    description,
    alternates: { canonical: `${SITE_CONFIG.siteUrl}/ploegen/${slug}` },
    openGraph: {
      title: displayName,
      description,
      type: "website",
      images: team.teamImageUrl
        ? [{ url: team.teamImageUrl, alt: `${displayName} teamfoto` }]
        : [DEFAULT_OG_IMAGE],
    },
  };
};
