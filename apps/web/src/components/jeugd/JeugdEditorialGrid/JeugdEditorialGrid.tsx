import { EditorialHubCard } from "@/components/editorial/EditorialHubCard/EditorialHubCard";
import {
  NavGlyph,
  type NavGlyphName,
} from "@/components/editorial/NavGlyph/NavGlyph";
import { SectionKicker, TapedCardGrid } from "@/components/design-system";
import { hashMemberId } from "@/lib/analytics/hash-member-id";
import type { ArticleVM } from "@/lib/repositories/article.repository";
import type { EditorialCardConfig } from "@/lib/repositories/jeugd-landing-page.repository";

interface NavCardConfig {
  tag: string;
  title: string;
  arrowText: string;
  href: string;
  iconName: NavGlyphName;
  /**
   * Nav-tile photo (#2965). `apps/web/public/images/jeugd/…` — chrome, not
   * Sanity: reusing an article's asset would mean an editor deleting that
   * article breaks a nav tile. Present → photo behind a `jersey-deep-dark`
   * scrim; absent (the default) → today's flat `bg-jersey-deep` + glyph,
   * unchanged. No filler photo for a tile with none — an honest icon beats a
   * generic photo that says nothing (owner decision, #2965).
   */
  image?: string;
}

/**
 * The nine pinned nav cards (7j0b targets; the Lidgeld card added by #3427,
 * Veiligheid and the Afspraken page card by #3911). Each carries its own
 * Phosphor-fill glyph for the nav-variant panel.
 *
 * Targets as of #2960: `word lid` → `/club/word-lid` (membership form is
 * #1473); the Visie slot is the policy documents page, not the `#visie`
 * anchor (#3911: it was the opleidingsvisie PDF, which now lives in Sanity);
 * `prosoccerdata` and `medisch` deep-link into `<HulpFinder>` rather than
 * defaulting to the bare hub. Exactly one card — "Wie contacteer ik?" —
 * still points at `/hulp`, because the search box is its whole job; a second
 * one is the duplicate #2965 was filed for, and a test asserts the count.
 *
 * Three of the nine carry an `image` (#2965): "Word lid van KCVV",
 * "Onze opleidingsvisie" and "Trainingen & ProSoccerData" — club photos from the
 * 2026-09-05 Jeugdwedstrijddag, owner-approved (#3072). The other six
 * ("Organigram", "Wie contacteer ik?", "Blessure of medisch attest?",
 * "Pesten of grensoverschrijdend gedrag?", "Reglementen en beleid",
 * "Mutualiteit: terugbetaling lidgeld") have none: no photo exists that
 * actually depicts those, and a generic stand-in reads worse than the flat
 * green + glyph they keep.
 */
const NAV_CARDS: NavCardConfig[] = [
  {
    tag: "Aansluiten",
    title: "Word lid van KCVV",
    arrowText: "Schrijf je in",
    href: "/club/word-lid",
    iconName: "UsersThree",
    image: "/images/jeugd/word-lid-ploeg-in-kring.jpg",
  },
  {
    tag: "Visie",
    // #2960: was a tile linking `/jeugd#visie` — an anchor on this same page
    // that scrolls to a single sentence. #3911: the opleidingsvisie (versie
    // 10, december 2024) is one of the eight policy documents on
    // `/club/reglementen`, so the tile opens that page and no longer a PDF.
    title: "Onze opleidingsvisie",
    arrowText: "Lees meer",
    href: "/club/reglementen",
    // `DownloadSimple` is the closest document glyph `NavGlyph` has; none is
    // added (#3911). The tile opens a page, not a download.
    iconName: "DownloadSimple",
    image: "/images/jeugd/leerplan-sprint-met-trainer.jpg",
  },
  {
    tag: "Praktisch",
    title: "Trainingen & ProSoccerData",
    arrowText: "Zoek het op",
    // #2963 repointed this off `/nieuws/prosoccerdata`, an article that never
    // existed. #2960 takes it the rest of the way: `<HulpFinder>` makes every
    // card `#<slug>` deep-linkable, and a direct hit scrolls to the card AND
    // expands its answer — verified against production. So this lands on the
    // answer itself, not on the hub's search box.
    href: "/hulp#prosoccerdata-gebruiken",
    iconName: "SoccerBall",
    image: "/images/jeugd/trainingen-opwarming.jpg",
  },
  {
    tag: "Structuur",
    title: "Organigram",
    arrowText: "Zoek het op",
    href: "/hulp#structuur",
    iconName: "TreeStructure",
  },
  {
    tag: "Hulp",
    title: "Wie contacteer ik?",
    arrowText: "Zoek het op",
    href: "/hulp",
    iconName: "MagnifyingGlass",
  },
  {
    tag: "Medisch",
    // #2960: `?categorie=` filters the finder, so this lands on the three
    // medical hulpvragen (AED/EHBO, allergieën/medicatie, medisch attest)
    // instead of the bare hub — which is what made this tile read as a
    // duplicate of "Wie contacteer ik?" below.
    //
    // Title was "Blessure of afmelding?" until #2960. Afmelden happens in
    // ProSoccerData (owner, 2026-09-15), not here — and no hulpvraag covers
    // it either: 37 active responsibilities, none about telling the club you
    // cannot come, and `prosoccerdata-gebruiken` is about logins only. The
    // old title promised an answer no target gave. The medical set it does
    // reach is AED/EHBO, allergieën/medicatie and medisch attest.
    // Authoring an "afmelden via ProSoccerData" vraag is tracked on #2965.
    title: "Blessure of medisch attest?",
    arrowText: "Zoek het op",
    // The `#hulp` hash is load-bearing: `<HulpFinder>` only scrolls on a
    // `#<slug>` reveal or "see all", so `?categorie=` alone lands the visitor
    // on the hero with the search box — the exact bare-hub impression this
    // change removes. Measured on production: y=0 without it, y=493 with.
    href: "/hulp?categorie=medisch#hulp",
    iconName: "FirstAid",
  },
  {
    tag: "Veiligheid",
    // #3911: the twelfth tile, right after Medisch. The `#hulp` hash is
    // load-bearing for the same reason as on the Medisch tile above.
    title: "Pesten of grensoverschrijdend gedrag?",
    arrowText: "Zoek het op",
    href: "/hulp?categorie=gedrag#hulp",
    iconName: "Heart",
  },
  {
    tag: "Afspraken",
    // #3911: all eight policy documents, replacing the #3427 PDF download.
    // Same glyph as the Visie tile: `NavGlyph` has no closer document glyph.
    title: "Reglementen en beleid",
    arrowText: "Bekijk alles",
    href: "/club/reglementen",
    iconName: "DownloadSimple",
  },
  {
    tag: "Lidgeld",
    // #3427: the mutualiteit refund info lives on this Sanity page.
    title: "Mutualiteit: terugbetaling lidgeld",
    arrowText: "Lees meer",
    href: "/club/praktische-informatie",
    iconName: "Info",
  },
];

/**
 * Fallback glyph for Sanity-driven nav cards. `editorialCards` carries no
 * `icon` field (no schema change in 7j3), so an editor-configured nav card
 * cannot pick a per-card glyph — it renders this neutral default. Per-card nav
 * glyphs require the hardcoded set (or a future `icon` schema field).
 */
const DEFAULT_NAV_GLYPH: NavGlyphName = "House";

const assertNever = (value: never): never => {
  throw new Error(`Unhandled editorialCards.cardType: ${String(value)}`);
};

const renderNavCard = (nav: NavCardConfig): React.ReactNode => {
  return (
    <EditorialHubCard
      key={`nav-${nav.tag.toLowerCase()}`}
      variant="nav"
      href={nav.href}
      tag={nav.tag}
      title={nav.title}
      arrowText={nav.arrowText}
      icon={<NavGlyph name={nav.iconName} />}
      imageUrl={nav.image}
    />
  );
};

const renderArticleCard = (article: ArticleVM): React.ReactNode => {
  return (
    <EditorialHubCard
      key={`article-${article.id}`}
      variant="news"
      href={`/nieuws/${article.slug}`}
      // News/article cards carry their own tag (7j3 data audit): the article's
      // first tag, falling back to the constant `Jeugd`. `editorialCards.tag`
      // is NOT read for article slots.
      tag={article.tags[0] ?? "Jeugd"}
      title={article.title}
      arrowText="Lees verder"
      imageUrl={article.coverImageUrl ?? undefined}
      // Hashed id for `jeugd_card_click` analytics (no PII / no raw id in DOM).
      articleIdHashed={hashMemberId(article.id)}
      // Decorative — the title is the link's accessible name, so an alt would
      // duplicate it.
    />
  );
};

const buildItemsFromConfig = (
  config: EditorialCardConfig[],
  articles: ArticleVM[],
): React.ReactNode[] => {
  return config.flatMap((entry, i): React.ReactNode[] => {
    if (entry.cardType === "article") {
      // Article slots bubble: fill with the latest Jeugd articles in order.
      const slot = config
        .slice(0, i)
        .filter((e) => e.cardType === "article").length;
      const article = articles[slot];
      return article ? [renderArticleCard(article)] : [];
    }
    if (entry.cardType === "nav") {
      // Nav card — skip if required fields are missing.
      if (!entry.title || !entry.href) return [];
      return [
        <EditorialHubCard
          key={`nav-sanity-${i}`}
          variant="nav"
          href={entry.href}
          // Sanity nav cards: CMS `tag` when set, else an empty pill (7j3).
          tag={entry.tag ?? ""}
          title={entry.title}
          arrowText={entry.arrowText ?? "Ontdek"}
          icon={<NavGlyph name={DEFAULT_NAV_GLYPH} />}
          // Same `editorialCards.backgroundImage` field the article-slot query already
          // reads (#2965 code review) — absent stays the flat tile, same
          // contract as the hardcoded NAV_CARDS.
          imageUrl={entry.imageUrl ?? undefined}
        />,
      ];
    }
    // Exhaustiveness guard — fails loudly if `cardType` gains a value the
    // render doesn't handle (schema drift).
    return assertNever(entry.cardType);
  });
};

const buildItemsFromHardcoded = (articles: ArticleVM[]): React.ReactNode[] => {
  const [article0, article1, article2] = articles;

  // No articles: the hub collapses to the pinned nav cards only.
  if (!article0) return NAV_CARDS.map(renderNavCard);

  // Fixed template: articles bubble into slots 1 · 3 · 5; nav cards pinned.
  const items: React.ReactNode[] = [
    renderArticleCard(article0),
    renderNavCard(NAV_CARDS[0]),
  ];

  if (article1) items.push(renderArticleCard(article1));
  items.push(renderNavCard(NAV_CARDS[1]));

  if (article2) items.push(renderArticleCard(article2));
  items.push(renderNavCard(NAV_CARDS[2]));

  items.push(...NAV_CARDS.slice(3).map(renderNavCard));

  return items;
};

interface JeugdEditorialGridProps {
  articles: ArticleVM[];
  editorialConfig?: EditorialCardConfig[] | null;
}

/**
 * The `/jeugd` nav hub (Phase 7 / 7j3): a uniform grid of 16:9 image-top
 * `<EditorialHubCard>`s — `news` slots bubble the latest Jeugd articles, nine
 * `nav` cards stay pinned. `editorialCards.position` no longer drives size (all
 * cards are equal 16:9); card order = source order. `cardType` selects
 * variant + bubbling.
 *
 * Content comes from the Sanity `editorialCards` singleton when set; otherwise
 * (null or empty) the hardcoded `NAV_CARDS` fallback ships (repointed targets,
 * design-summary §4). With no articles, the hub collapses to the pinned nav
 * cards.
 */
export const JeugdEditorialGrid = ({
  articles,
  editorialConfig,
}: JeugdEditorialGridProps) => {
  const items =
    editorialConfig != null && editorialConfig.length > 0
      ? buildItemsFromConfig(editorialConfig, articles)
      : buildItemsFromHardcoded(articles);

  return (
    // `#ontdek` is the `/jeugd` section nav's target (#3435).
    <div id="ontdek" tabIndex={-1} className="focus:outline-none">
      <SectionKicker className="mb-8">Ontdek onze jeugd</SectionKicker>
      <TapedCardGrid columns={3} gap="sm">
        {items}
      </TapedCardGrid>
    </div>
  );
};
