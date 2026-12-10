/**
 * The player page's data (#3993, ADR 0003): the player (read by the page,
 * shared with the layout and `generateMetadata` through `fetchPlayerOrNull`),
 * the articles that mention them, and what the view needs to decide its
 * sections. `page.tsx` runs it; a test gives it `SanityService.layerTest`.
 */
import { Clock, Effect } from "effect";
import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import type { PortableTextBlock } from "@portabletext/react";
import { SITE_CONFIG, DEFAULT_OG_IMAGE } from "@/lib/constants";
import { degradeSection } from "@/lib/effect/degrade";
import { findRelatedArticlesByPerson } from "@/lib/repositories/article.repository";
import type { PlayerVM } from "@/lib/repositories/player.repository";
import { mergeRelatedRow } from "@/components/related/mergeRelatedRow";
import { findNthPullquoteText } from "@/lib/portable-text/findPullquoteText";
import { articleVMsToRelatedRowItems } from "@/lib/utils/article-related-items";
import type { RelatedRowItem } from "@/lib/utils/related-content.types";
import { teamHref } from "@/lib/utils/team-href";

const ADULT_AGE_THRESHOLD = 18;

/**
 * Conservative adult check — used to gate the Schema.org `<Person>` JSON-LD
 * emission per PRD §7 Q3. Missing or unparseable birthDate defaults to
 * `false` ("treat as minor") so privacy never relaxes on bad data; the
 * trade-off is one fewer JSON-LD record for the rare adult-with-no-DOB
 * Sanity doc.
 */
const isAdult = (birthDate: string | undefined, now: Date): boolean => {
  if (birthDate === undefined || birthDate === "") return false;
  const parsed = new Date(birthDate);
  if (Number.isNaN(parsed.getTime())) return false;
  const monthDelta = now.getUTCMonth() - parsed.getUTCMonth();
  const birthdayPending =
    monthDelta < 0 ||
    (monthDelta === 0 && now.getUTCDate() < parsed.getUTCDate());
  const ageYears =
    now.getUTCFullYear() - parsed.getUTCFullYear() - (birthdayPending ? 1 : 0);
  return ageYears >= ADULT_AGE_THRESHOLD;
};

export interface PlayerPageData {
  readonly slug: string;
  readonly player: PlayerVM;
  readonly fullName: string;
  /** Whether the `<Person>` JSON-LD record is emitted: adults only. */
  readonly personJsonLdEnabled: boolean;
  readonly bio: PortableTextBlock[] | undefined;
  /** The bio holds a first marked pull-quote: the right-column card. */
  readonly hasBioPullquote: boolean;
  /** The bio holds a second marked pull-quote: the full-width ink card. */
  readonly hasQuotesBlock: boolean;
  readonly relatedRowItems: RelatedRowItem[];
}

export const loadPlayerPage = Effect.fn("loadPlayerPage")(function* (
  slug: string,
  player: PlayerVM,
) {
  // "Blijf nog even hangen." is a section, not the subject (#2433 rule 3),
  // and its absence asserts nothing — the visitor was never promised a
  // read-next row — so it auto-hides rather than announcing the failure
  // (rule 4). Only one read left here: `PLAYER_BY_PSD_ID_QUERY` already
  // resolves the player's own team (`player.teamId`/`teamSlug`/
  // `teamImageUrl`) in the subject read via the byte-identical
  // `references()` subquery `findTeamsByMemberId` runs — a
  // second serial round-trip just to pick up `teamImageUrl` was redundant
  // (review round 1, #2788). `/staf/[slug]` still needs its own call: staff
  // has no equivalent projection.
  const relatedArticles = yield* degradeSection(
    findRelatedArticlesByPerson(player.id, player),
    [],
    "[spelers/[slug]] related-articles lookup failed; rendering without the RelatedRow.",
  );

  // `teamLabel` can legitimately resolve to "" — `teamDisplayName` falls
  // through to the team's raw `name` when the slug carries no age/letter
  // token, and that `name` can itself be null/empty in Sanity (CodeRabbit
  // finding on PR #2788, round 2) — so the guard checks the label too,
  // not just the id/slug pair, or an empty-titled card would still link.
  const domainItems: RelatedRowItem[] =
    player.teamId && player.teamSlug && player.teamLabel
      ? [
          {
            title: player.teamLabel,
            href: teamHref(player.teamSlug),
            imageUrl: player.teamImageUrl,
            artefact: player.teamImageUrl
              ? undefined
              : { kind: "team" as const },
            badge: "PLOEG",
            analyticsId: player.teamId,
            analyticsSource: "domain",
            analyticsType: "team",
            analyticsTargetSlug: player.teamSlug,
          },
        ]
      : [];

  const relatedRowItems = mergeRelatedRow({
    domain: domainItems,
    curated: [],
    reference: articleVMsToRelatedRowItems(relatedArticles),
    semantic: [],
    siblings: [],
  });

  // `player.bio` is typed by Sanity codegen with a more specific span shape
  // than `@portabletext/react`'s `PortableTextBlock`. The runtime payload is
  // identical — the renderer accepts it — so a one-shot widen at this
  // boundary keeps BioBlock/QuotesBlock free of Sanity-typegen knowledge.
  const bio = player.bio as PortableTextBlock[] | undefined;

  return {
    slug,
    player,
    fullName: `${player.firstName} ${player.lastName}`.trim() || "Speler",
    personJsonLdEnabled: isAdult(
      player.birthDate,
      new Date(yield* Clock.currentTimeMillis),
    ),
    bio,
    // Which analytics wrappers the view mounts. BioBlock's `bio_pullquote`
    // event represents the right-column quote card entering view (span #0
    // lift); QuotesBlock's `quotes_block` event represents the full-width ink
    // card (span #1 lift). When the corresponding span is absent, the
    // component returns null and the view skips the wrapper so the event
    // doesn't fire on an empty section.
    hasBioPullquote:
      bio !== undefined ? findNthPullquoteText(bio, 0) !== null : false,
    hasQuotesBlock:
      bio !== undefined ? findNthPullquoteText(bio, 1) !== null : false,
    relatedRowItems,
  } satisfies PlayerPageData;
});

/**
 * The tab, the share and the canonical URL of `/spelers/<slug>`. `player` is
 * `null` for a slug nobody has: that title carries `noindex`.
 */
export const playerMetadata = (
  slug: string,
  player: PlayerVM | null,
): Metadata => {
  if (!player)
    return {
      title: "Speler niet gevonden",
      // #2963/#2968: belt-and-braces. The same-segment `layout.tsx` now
      // gets a real 404 here, but this noindex stays in case a future
      // `loading.tsx`/ancestor boundary ever reintroduces the soft 200.
      robots: { index: false, follow: false },
    };

  const fullName = `${player.firstName} ${player.lastName}`.trim() || "Speler";
  // `metaLabel` (position, else team — #2567) is the same subject the OG
  // share card's `meta` line uses, so the two surfaces in one share
  // preview never disagree. The bare-name rung only fires when neither is
  // known; "bij KCVV Elewijt" still adds the club affiliation beyond the
  // title, so it's kept rather than an empty description.
  const subject = player.metaLabel || fullName;
  const description = `${subject} bij KCVV Elewijt`;

  return {
    title: fullName,
    description,
    alternates: { canonical: `${SITE_CONFIG.siteUrl}/spelers/${slug}` },
    openGraph: {
      title: fullName,
      description,
      type: "profile",
      firstName: player.firstName,
      lastName: player.lastName,
      images: player.imageUrl
        ? [{ url: player.imageUrl, alt: fullName }]
        : [DEFAULT_OG_IMAGE],
    },
  };
};

/**
 * `playerMetadata` for the read `read` makes, or the metadata of a failed read
 * (Sanity/BFF outage, timeout, parse error). A failed read is deliberately NOT
 * `noindex`: that would ask Google to drop a live, indexed page during an
 * outage. Only the genuine not-found metadata carries it. Next's own control-flow
 * signals leave untouched.
 */
export const playerMetadataFromRead = async (
  slug: string,
  read: () => Promise<PlayerVM | null>,
): Promise<Metadata> => {
  try {
    return playerMetadata(slug, await read());
  } catch (error) {
    unstable_rethrow(error);
    return { title: "Speler niet gevonden" };
  }
};
