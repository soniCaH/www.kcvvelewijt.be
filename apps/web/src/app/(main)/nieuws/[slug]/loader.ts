/**
 * The article page's data (#3991, ADR 0003): the two BFF reads around the
 * article, and everything the view needs, reduced to plain props. `page.tsx`
 * runs it; a test gives it `BffService.layerTest`.
 *
 * The article itself is the subject and is read once per request by
 * `article-data.ts` (shared with the layout and `generateMetadata`), so the
 * loader takes it as its argument. The linked match and the semantic related
 * items are independent of each other, so they run as one wave rather than two
 * serialized round-trips (#2441).
 *
 * Both are enhancements, not the page's subject: any BFF failure (a transport
 * error as much as a 404) degrades to no match chrome / no auto related items
 * and the article still renders (#2433 rule 3/4). Broad on purpose: a degraded
 * render *succeeds*, so it is cached for the route's 15 minutes, which is why
 * `page.tsx` keeps `revalidate` at 900.
 */
import type { ComponentProps } from "react";
import { Effect } from "effect";
import type { MatchDetail } from "@kcvv/api-contract";
import type { PortableTextBlock } from "@portabletext/react";
import { BffService } from "@/lib/effect/bff-service";
import { degradeSection } from "@/lib/effect/degrade";
import type { ArticleDetailVM } from "@/lib/repositories/article.repository";
import { SITE_CONFIG, DEFAULT_OG_IMAGE } from "@/lib/constants";
import { formatArticleDate } from "@/lib/utils/dates";
import { computeReadingTime } from "@/lib/utils/reading-time";
import {
  mapBffRelatedItems,
  mapMentionedPlayers,
  mapMentionedTeams,
  mapMentionedStaff,
  mapCuratedRelatedContent,
  mapRelatedToRelatedRow,
} from "@/lib/utils/article-related-items";
import type {
  RelatedContentItem,
  RelatedRowItem,
} from "@/lib/utils/related-content.types";
import {
  buildAboutFromSubject,
  buildEventJsonLdInput,
} from "@/lib/seo/article-jsonld";
import type { TransferFactValue } from "@/lib/portable-text/transfer-fact.types";
import { mergeRelatedRow } from "@/components/related/mergeRelatedRow";
import {
  hasGoalEvents,
  resolveSubject,
  type EventFactValue,
  type MatchGoalsBlock,
} from "@/components/article/detail";
// Cross-route import: the match fold-in card (#2443/#2581) needs the same
// title formatting `/wedstrijd/[matchId]` uses for its own hero — no reason
// to hand-roll a second copy (review round 1, #2788).
import { formatMatchTitle } from "@/app/(main)/wedstrijd/[matchId]/utils";
import { parsePsdMatchId, splitArticleBody, toHeroMatchData } from "./utils";

/**
 * Find the first transferFact / eventFact block in the article body.
 * `ArticleVM` (homepage projection) carries these as top-level fields,
 * but `ArticleDetailVM` (slug projection) inlines them in `body[]` — we
 * scan once at the page level rather than touching the GROQ projection.
 */
const findFirstBlock = <T>(
  body: PortableTextBlock[] | null,
  type: string,
): T | null => {
  if (!body) return null;
  const match = body.find((b) => (b as { _type?: string })._type === type);
  return (match as T | undefined) ?? null;
};

const shouldRenderArticleCredits = (article: ArticleDetailVM): boolean => {
  if (article.articleType === "interview") return true;
  const hasAuthor = !!article.author?.trim();
  const hasPhotographer = !!article.photographer?.trim();
  return hasAuthor || hasPhotographer;
};

export const loadArticlePage = Effect.fn("loadArticlePage")(function* (
  article: ArticleDetailVM,
) {
  const bff = yield* BffService;

  // matchPreview / matchRecap fetch the linked PSD match (5.d-mat). The match
  // id is a plain string copied from /wedstrijd/[matchId], so `parsePsdMatchId`
  // gates it to a positive safe integer.
  const isMatchArticle =
    article.articleType === "matchPreview" ||
    article.articleType === "matchRecap";
  const matchId = isMatchArticle ? parsePsdMatchId(article.linkedMatch) : null;

  // `degradeSection`, not `degradeIfPermanent`: the documented exception for a
  // BFF extra on a Sanity-subject page (apps/web/CLAUDE.md, BFF reads).
  const [matchDetail, semanticItems] = yield* Effect.all(
    [
      matchId !== null
        ? degradeSection(
            bff
              .getMatchDetail(matchId)
              .pipe(Effect.map((match): MatchDetail | null => match)),
            null,
            "[nieuws/[slug]] linked match read failed; rendering without the match chrome.",
          )
        : Effect.succeed(null),
      // Semantic (AI/vector-scored) tier.
      degradeSection(
        bff.getRelated(article.id).pipe(Effect.map(mapBffRelatedItems)),
        [] as RelatedContentItem[],
        "[nieuws/[slug]] related read failed; rendering without the semantic related items.",
      ),
    ],
    { concurrency: "unbounded" },
  );
  const heroMatch = matchDetail ? toHeroMatchData(matchDetail) : null;

  const body = (article.body as PortableTextBlock[] | null) ?? null;
  const firstTransferFact = findFirstBlock<TransferFactValue>(
    body,
    "transferFact",
  );
  const firstEventFact = findFirstBlock<EventFactValue>(body, "eventFact");

  // Recap-only goalscorer roll-call; the block itself auto-hides without a goal.
  const matchGoals: ComponentProps<typeof MatchGoalsBlock> | null =
    article.articleType === "matchRecap" &&
    matchDetail &&
    hasGoalEvents(matchDetail.events ?? [])
      ? {
          homeTeamName: matchDetail.home_team.name,
          awayTeamName: matchDetail.away_team.name,
          homeTeamLogo: matchDetail.home_team.logo,
          awayTeamLogo: matchDetail.away_team.logo,
          events: matchDetail.events ?? [],
          kcvvSide: heroMatch?.kcvvSide,
        }
      : null;

  // What the body renders, derived once (#2531): the shell, the tail section
  // and the credits' top gap all flow from this one value. The first eventFact
  // of an event article is hoisted into the event panel above the body
  // (ArticleBody's docstring defers this absorption to the page, #2237).
  const bodyLayout = splitArticleBody(
    body,
    article.articleType === "event" ? firstEventFact?._key : undefined,
  );
  // The end of the article has one gap, owned by the element directly above
  // the credits: <EndMark>'s `mb-8`, or the tail Q&A's `pb-8`. Only when
  // neither sits there (no body content), or the goals roll-call (no bottom
  // spacing) sits in between, do the credits carry the gap themselves.
  const creditsCarryTopGap =
    !bodyLayout.endGapOwnedAbove || matchGoals !== null;

  // Domain tier (#2443 rule 4): the match this article previews/recaps is
  // bounded (one destination) and defining (it's THE match the article is
  // about) — but a match is not a Sanity document (see `RelatedContentItem`'s
  // docblock), so the card is built directly rather than through that union.
  // Reuses `matchDetail`, already fetched above for the hero — folding this
  // in costs no extra BFF hop, unlike a gallery linking a match would.
  const domainItems: RelatedRowItem[] = [];
  if (isMatchArticle && matchDetail && article.linkedMatch) {
    // The card's own name, not a call-to-action literal (apps/web/CLAUDE.md's
    // render-time Writer Rule — review round 1, #2788): every other card in
    // the row carries the destination's own name, so this one does too.
    // The artefact follows the KCVV side of the fixture (falling back to the
    // home team when the side can't be resolved) — it previously always
    // showed `home_team`, which is the OPPONENT's crest on an away fixture.
    const kcvvClub =
      heroMatch?.kcvvSide === "away"
        ? matchDetail.away_team
        : matchDetail.home_team;
    domainItems.push({
      title: formatMatchTitle(matchDetail),
      href: `/wedstrijd/${article.linkedMatch}`,
      badge: "WEDSTRIJD",
      artefact: { kind: "club", name: kcvvClub.name, logoUrl: kcvvClub.logo },
      analyticsId: article.linkedMatch,
      analyticsSource: "domain",
      analyticsType: "match",
      analyticsTargetSlug: article.linkedMatch,
    });
  }

  const curatedItems = mapCuratedRelatedContent(article.relatedContent);
  const referenceItems = [
    ...mapMentionedPlayers(article.mentionedPlayers ?? undefined),
    ...mapMentionedStaff(article.mentionedStaffMembers ?? undefined),
    ...mapMentionedTeams(article.mentionedTeams ?? undefined),
  ];

  const relatedRowItems = mergeRelatedRow({
    domain: domainItems,
    curated: mapRelatedToRelatedRow(curatedItems),
    reference: mapRelatedToRelatedRow(referenceItems),
    semantic: mapRelatedToRelatedRow(semanticItems),
    siblings: [],
  });

  const url = `${SITE_CONFIG.siteUrl}/nieuws/${article.slug}`;
  const about = buildAboutFromSubject(article);

  // matchPreview → `mentions` an upcoming SportsEvent; matchRecap → `about`
  // a played one. Nested inline via buildNewsArticleJsonLd's `sportsEvent`
  // param (reuses buildSportsEventJsonLd). The SportsEvent url is the
  // canonical match page, not the article.
  //
  // No SportsEvent for a pitch-reservation placeholder or a tournament
  // fixture with no result yet (#2606/#2696/#2802 review, mirroring
  // `/wedstrijd/[matchId]`'s own gate) — a self-match is a pitch booking,
  // not a sporting event between two competitors, and an unconfirmed
  // tournament opponent is the same unconfirmed claim, so publishing either
  // here asserted a settled head-to-head to search engines that neither the
  // article hero nor the match page itself makes. `toHeroMatchData` is the one
  // place that decides it (`matchRowKind`), so a null `heroMatch` for a match
  // we hold means a reduced one.
  const matchSportsEvent =
    matchDetail && heroMatch && article.linkedMatch
      ? {
          relation:
            article.articleType === "matchRecap"
              ? ("about" as const)
              : ("mentions" as const),
          data: {
            name: `${matchDetail.home_team.name} vs ${matchDetail.away_team.name}`,
            kickoff: matchDetail.date,
            homeTeamName: matchDetail.home_team.name,
            awayTeamName: matchDetail.away_team.name,
            status: matchDetail.status,
            url: `${SITE_CONFIG.siteUrl}/wedstrijd/${article.linkedMatch}`,
            venue: matchDetail.venue,
            homeTeamLogo: matchDetail.home_team.logo,
            awayTeamLogo: matchDetail.away_team.logo,
            competition: matchDetail.competition,
          },
        }
      : undefined;

  // Analytics flags derive from the same resolved-subjects list the hero
  // filters on — so subjectCount/subjectKind reflect what the UI actually
  // renders, not the raw subjects[]. A broken player ref makes both the
  // hero and analytics report one fewer subject. Prevents the paired-
  // source drift called out in apps/web CLAUDE.md §72 / #1333.
  const resolvedSubjects = (article.subjects ?? []).filter(
    (s) => resolveSubject(s) !== null,
  );
  const hasSubject = about !== undefined && resolvedSubjects.length > 0;

  return {
    article,
    // An empty first tag is no category: the hero shows none.
    primaryCategory: article.tags[0] || undefined,
    shareConfig: { url, title: article.title },
    readingTime: computeReadingTime(article.body ?? null),
    publishedDate: article.publishedAt
      ? formatArticleDate(new Date(article.publishedAt))
      : undefined,
    firstTransferFact,
    firstEventFact,
    heroMatch,
    matchGoals,
    bodyLayout,
    showsCredits: shouldRenderArticleCredits(article),
    creditsCarryTopGap,
    relatedRowItems,
    about,
    eventJsonLd: buildEventJsonLdInput(article, url),
    matchSportsEvent,
    hasSubject,
    subjectKind: hasSubject
      ? (resolvedSubjects[0]?.kind ?? undefined)
      : undefined,
    subjectCount: hasSubject ? resolvedSubjects.length : 0,
  };
});

export type ArticlePageData = Effect.Success<
  ReturnType<typeof loadArticlePage>
>;

/**
 * Page and Open Graph metadata for the article of `slug`. `null` (genuinely no
 * such article) is the only case that degrades to the "niet gevonden" fallback
 * (#2864).
 */
export const articleMetadata = (
  slug: string,
  article: ArticleDetailVM | null,
) => {
  if (!article)
    return {
      title: "Artikel niet gevonden",
      // #2963/#2968: belt-and-braces. The same-segment `layout.tsx` now
      // gets a real 404 here, but this noindex stays in case a future
      // `loading.tsx`/ancestor boundary ever reintroduces the soft 200.
      robots: { index: false, follow: false },
    };

  const description =
    article.metaDescription?.trim() ||
    `${article.title} — Nieuws van KCVV Elewijt`;
  const ogImageUrl = article.ogImageUrl || article.coverImageUrl;
  const ogImage = ogImageUrl
    ? { url: ogImageUrl, alt: article.title }
    : DEFAULT_OG_IMAGE;

  return {
    title: article.title,
    description,
    alternates: { canonical: `${SITE_CONFIG.siteUrl}/nieuws/${slug}` },
    openGraph: {
      title: article.title,
      description,
      type: "article" as const,
      publishedTime: article.publishedAt ?? undefined,
      authors: ["KCVV Elewijt"],
      images: [ogImage],
    },
  };
};
