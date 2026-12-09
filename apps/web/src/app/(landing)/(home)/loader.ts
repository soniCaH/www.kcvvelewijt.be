/**
 * The homepage's data (#3994, ADR 0003): every read of the spine, each mapped
 * to what its band renders. `page.tsx` runs it; a test gives it
 * `SanityService.layerTest` and `BffService.layerTest`.
 *
 * Every read is a section of the page and degrades on its own (#2433 rule 3),
 * so the loader has no error channel: a band that cannot read its data says so
 * (`unavailable`), drops, or falls back, and never takes the page down.
 *
 * Spine order (#2387): hero → Eerste ploegen → Uitgelicht → …, so a supporter
 * reaches the first-team result inside the second screen on a phone instead
 * of the fourth.
 */
import { Clock, Effect } from "effect";
import type { Match } from "@kcvv/api-contract";
import { BffService } from "@/lib/effect/bff-service";
import {
  degradeSection,
  degradeSectionFlagged,
  READ_FAILED,
} from "@/lib/effect/degrade";
import { degradeIfPermanent } from "@/lib/effect/degrade-if-permanent";
import {
  findArticles,
  pickHomepageArticles,
  toHomepageArticles,
  type ArticleVM,
} from "@/lib/repositories/article.repository";
import { findNextFeaturedEvent } from "@/lib/repositories/event.repository";
import {
  findHomepage,
  type HomepageVM,
} from "@/lib/repositories/homepage.repository";
import { findMatchbals } from "@/lib/repositories/sponsor.repository";
import { findTeams, type TeamNavVM } from "@/lib/repositories/team.repository";
import { mapMatchesToUpcomingMatches } from "@/lib/mappers";
import {
  readTeamMatches,
  readUpcomingMatchesOrNull,
} from "@/lib/server/match-data";
import { formatArticleDate } from "@/lib/utils/dates";
import {
  deriveFirstTeamVM,
  selectSeniorTeams,
  type FirstTeamVM,
} from "@/lib/utils/first-teams";
import {
  toFeaturedEventBandEvent,
  pickMatchbalBand,
  type ArticleType as UitgelichtArticleType,
  type FeaturedEventBandEvent,
  type MatchbalBandData,
  type NewsGridArticle,
  type UitgelichtArticle,
  type UpcomingMatchesProps,
} from "@/components/home";
import {
  toEditorialHeroProps,
  type EditorialHeroProps,
} from "@/components/article/editorial-hero";
import { loadSponsorWall } from "@/components/home/sponsor-wall";
import type { Sponsor } from "@/components/sponsors";

export interface HomePageData {
  /** No article and no match at all: the page says it cannot load. */
  readonly isEmpty: boolean;
  /** The top featured article; `null` when there is none. */
  readonly heroProps: EditorialHeroProps | null;
  readonly uitgelichtArticles: UitgelichtArticle[];
  readonly newsGridArticles: NewsGridArticle[];
  /** Every team's next fixture, A and B included (#3429). */
  readonly upcomingMatches: UpcomingMatchesProps["matches"];
  /** The agenda read failed, as opposed to the feed holding no rows (#2399). */
  readonly upcomingMatchesReadFailed: boolean;
  readonly firstTeams: FirstTeamVM[];
  /** A first-team read failed, as opposed to a genuinely empty feed (#2399). */
  readonly firstTeamsReadFailed: boolean;
  readonly now: Date;
  readonly placeholder: HomepageVM["placeholder"];
  readonly matchbalBand: MatchbalBandData | null;
  readonly featuredEvent: FeaturedEventBandEvent | null;
  /** The event read failed, as opposed to a genuinely event-less calendar (#2944). */
  readonly featuredEventReadFailed: boolean;
  readonly banners: HomepageVM["banners"];
  readonly youthStats: HomepageVM["youthStats"];
  readonly sponsors: Sponsor[];
}

/**
 * Narrow the `ArticleVM.articleType` union (which includes `null` for
 * legacy untyped rows) down to the literal union
 * `<FeaturedUitgelichtRow>` expects. Exhaustive switch — when Sanity
 * widens the `articleType` enum (e.g. `matchPreview` / `matchRecap`
 * from #1470) the `never` assertion surfaces the missing case at
 * compile time. `<FeaturedUitgelichtRow>` already accepts those wider
 * literals, so the new branches just return the same value through.
 */
const toUitgelichtArticleType = (
  type: ArticleVM["articleType"],
): UitgelichtArticleType | null => {
  if (type === null || type === undefined) return null;
  switch (type) {
    case "transfer":
    case "interview":
    case "announcement":
    case "event":
    case "matchPreview":
    case "matchRecap":
      return type;
    default: {
      const _exhaustive: never = type;
      throw new Error(
        `Unhandled articleType in toUitgelichtArticleType: ${String(_exhaustive)}`,
      );
    }
  }
};

const toUitgelichtArticle = (article: ArticleVM): UitgelichtArticle => {
  return {
    href: `/nieuws/${article.slug}`,
    title: article.title,
    imageUrl: article.coverImageUrl ?? undefined,
    imageLqip: article.coverImageLqip ?? undefined,
    date: article.publishedAt ? formatArticleDate(article.publishedAt) : "",
    articleType: toUitgelichtArticleType(article.articleType),
    badge: article.tags[0],
  };
};

const EMPTY_HOMEPAGE: HomepageVM = {
  banners: { bannerSlotA: null, bannerSlotB: null, bannerSlotC: null },
  placeholder: null,
  youthStats: null,
};

/**
 * The Matchbal band (#3918): the next coming match of any team that has a
 * Matchbal. Date, time, team and "has it started" come from the cached
 * coming-matches list only (#3920), never a live match detail call; a moved
 * kick-off may lag by up to a day (Kevin, 2026-11-29). A failed read drops the
 * band, nothing else.
 */
const loadMatchbalBand = (now: Date) =>
  degradeSection(
    Effect.gen(function* () {
      const bff = yield* BffService;
      const [matches, matchbals] = yield* Effect.all(
        [
          // A permanent BFF failure (404, undecodable body) is classified
          // and logged here; a transient one falls through to the section
          // guard below, which drops the band rather than the page, as
          // every other read on this page does.
          degradeIfPermanent(bff.getUpcomingMatches(), null),
          findMatchbals(),
        ],
        { concurrency: "unbounded" },
      );
      return matches ? pickMatchbalBand(matches, matchbals, now) : null;
    }),
    null as MatchbalBandData | null,
    "[HomePage] matchbal band read failed; no band.",
  );

export const loadHomePage = Effect.fn("loadHomePage")(function* () {
  const now = new Date(yield* Clock.currentTimeMillis);

  const [
    articles,
    matchesResult,
    homepage,
    featuredEventResult,
    teams,
    matchbalBand,
    sponsors,
  ] = yield* Effect.all(
    [
      degradeSection(
        findArticles().pipe(Effect.map(pickHomepageArticles)),
        [] as ArticleVM[],
        "[HomePage] articles read failed; falling back to an empty list.",
      ),
      // `null`, not `[]` — see `firstTeamsReadFailed` & `upcomingMatchesReadFailed` below (#2399).
      readUpcomingMatchesOrNull(
        "[HomePage] matches read failed; agenda unavailable.",
      ),
      // Banners + the off-season placeholder share one `homePage` document
      // read (#2858 — folded from two independent round-trips).
      // `degradeSection`, not `Effect.catch` — a Sanity read's
      // `SanityReadError` (#2864) is a typed failure, but `catch` only
      // catches failures in that channel, not a defect elsewhere in the same
      // `Effect.gen`; `degradeSection`'s `catchCause` covers both (review
      // finding 1 on #2505/PR #2852). A failed read degrades both halves
      // together, where before either could survive the other's failure
      // (two separate fetches, two separate Data Cache entries) — a real
      // trade-off: they read the same document, so a failure that loses one
      // would almost always lose the other anyway.
      degradeSection(
        findHomepage(),
        EMPTY_HOMEPAGE,
        "[HomePage] homepage (banners + placeholder + youth stats) read failed; falling back to empty slots, no placeholder, and no youth stats.",
      ),
      // `degradeSectionFlagged` (`lib/effect/degrade.ts`) — `null` is a
      // legitimate `findNextFeaturedEvent()` result (genuinely no upcoming
      // event), so a plain `degradeSection` fallback of `null` would make a
      // failed read indistinguishable from that (#2944).
      degradeSectionFlagged(
        findNextFeaturedEvent(),
        "[HomePage] featured-event read failed; falling back to a sentinel distinct from a genuinely empty calendar.",
      ),
      degradeSection(
        findTeams(),
        [] as TeamNavVM[],
        "[HomePage] teams read failed; falling back to an empty list.",
      ),
      loadMatchbalBand(now),
      loadSponsorWall(),
    ],
    { concurrency: "unbounded" },
  );

  const matches = matchesResult ?? [];
  // #2944: `featuredEventResult` is `READ_FAILED` on a failed read (see
  // `degradeSectionFlagged`, `lib/effect/degrade.ts`), so this is the one
  // place the two "no event" causes get told apart.
  const featuredEventReadFailed = featuredEventResult === READ_FAILED;
  const featuredEvent = toFeaturedEventBandEvent(
    featuredEventResult === READ_FAILED ? null : featuredEventResult,
  );

  // Senior teams (A/B) — drive the "Eerste ploegen" block (#2211). The
  // "Komende wedstrijden" agenda lists them too (#3429). The senior nav set =
  // non-youth teams (age not "U*"); a psdId is required to fetch their matches
  // feed. Sorted by slug so a-ploeg renders before b-ploeg.
  const seniorTeams = selectSeniorTeams(teams);

  // Deduped against this route group's layout `<MatchStripSlot>`, which wants
  // the same A-side psdId — see `readTeamMatches` (#2441). A failed read is
  // `null`, so the band can tell it from a genuinely empty feed (#2399). The
  // page's subject comes from Sanity and a team feed is an extra, so a BFF
  // hiccup may degrade it and never takes the page down.
  const firstTeamsMatches = yield* Effect.all(
    seniorTeams.map((team) =>
      degradeSection(
        readTeamMatches(Number(team.psdId)),
        null as readonly Match[] | null,
        `[HomePage] first-team matches read failed for ${team.slug}; the band says so.`,
      ),
    ),
    { concurrency: "unbounded" },
  );

  const firstTeams = seniorTeams.map((team, i) => {
    const division = team.divisionFull ?? team.division ?? undefined;
    return deriveFirstTeamVM(
      {
        label: team.displayName,
        slug: team.slug,
        ...(division ? { division } : {}),
      },
      firstTeamsMatches[i] ?? [],
      now,
    );
  });

  const heroArticle = articles[0];

  return {
    isEmpty: articles.length === 0 && matches.length === 0,
    heroProps: heroArticle ? toEditorialHeroProps(heroArticle) : null,
    uitgelichtArticles: articles.slice(1, 4).map(toUitgelichtArticle),
    newsGridArticles: toHomepageArticles(articles.slice(4, 10)),
    // The agenda lists every team, A and B included, even though they also
    // have the "Eerste ploegen" block above (#3429 — the club wants it
    // complete).
    upcomingMatches: mapMatchesToUpcomingMatches(matches),
    // #2399: "no matches" has two causes — a failed read and a genuinely empty
    // feed — and the page used to render both by dropping the match sections
    // and looking finished. Two bands, two signals, named for what each one
    // actually reads (review finding 3 on #2505/PR #2852 — a shared
    // `matchReadFailed` let a senior team's own 502 make the agenda falsely
    // claim an outage on a read that had actually succeeded).
    upcomingMatchesReadFailed: matchesResult === null,
    firstTeams,
    firstTeamsReadFailed:
      matchesResult === null || firstTeamsMatches.some((m) => m === null),
    now,
    placeholder: homepage.placeholder,
    matchbalBand,
    featuredEvent,
    featuredEventReadFailed,
    banners: homepage.banners,
    youthStats: homepage.youthStats,
    sponsors,
  } satisfies HomePageData;
});
