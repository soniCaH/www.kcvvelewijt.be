/**
 * <EditorialHero> — Phase 3 article hero shell + per-articleType
 * variant rendering. R1.5 (#1749) fills in the variant-specific
 * artefacts that the shell staged at Phase 3 (#1637, #1638). Every
 * variant now contributes:
 *
 * - Variant-specific kicker construction (e.g. transfer dirChip,
 *   interview jerseyNumber/position, event ageGroup/competitionTag).
 * - Variant-specific below-H1 element (credit chips for interview,
 *   transfer meta line for transfer).
 * - Variant-specific cover overlay (day-block for event).
 * - Variant-specific below-hero strip (compressed event strip for
 *   event, inside the click target on `placement="homepage"`).
 *
 * The union is extensible: when #1470 ships the `matchPreview` and
 * `matchRecap` article types, two more variant branches drop in
 * here without touching the shell.
 *
 * Spec: docs/design/mockups/phase-4-homepage/hero-flourishes-locked.md
 * (R1.5). Image constraint: landscape only (audit §I1).
 */
import { SanityImage } from "@/lib/image/sanity-image";
import {
  TravelDestination,
  TravelLink,
  TravelScope,
  TravelTarget,
} from "@/components/travel";
import { LinkPendingDots } from "@/components/design-system/LinkPendingDots";
import type { PortableTextBlock } from "@portabletext/react";
import {
  EditorialByline,
  EditorialHeading,
  EditorialHeroShell,
  EditorialKicker,
  EditorialLead,
  PageContainer,
  PRESS_DOWN_CLASSES,
  type MonoLabelRowItem,
} from "@/components/design-system";
import { TapedFigure } from "@/components/design-system/TapedFigure";
import {
  resolveSubject,
  type IndexedSubject,
  type ResolvedSubject,
} from "@/components/article/SubjectAttribution";
import { resolveTransfer } from "@/components/article/blocks/TransferFact/types";
import type { TransferFactValue } from "@/lib/portable-text/transfer-fact.types";
import {
  resolveEventRange,
  type EventFactValue,
} from "@/components/article/blocks/EventFact/types";
import { serializeTitle } from "@/lib/utils/serialize-title";
import { formatArticleDate } from "@/lib/utils/dates";
import { cn } from "@/lib/utils/cn";
import {
  HeroCompressedEventStrip,
  HeroCreditChip,
  HeroDayBlockOverlay,
  HeroMatchScoreBar,
  HeroTransferClubRow,
  HeroTransferMetaLine,
  buildInterviewKickerMeta,
  type HeroMatchData,
} from "./_variant-parts";

export type { HeroMatchData } from "./_variant-parts";

export type EditorialHeroVariant =
  | "announcement"
  | "transfer"
  | "event"
  | "interview"
  | "matchPreview"
  | "matchRecap";

export type EditorialHeroPlacement = "detail" | "homepage";

/**
 * The cover carries a URL and nothing else. It is decorative and takes
 * `alt=""` (#2559 / #2548 rule 1): the cover sits in the same section as the
 * hero's own `<h1>`, so the headline already names it.
 *
 * There was an `alt` here, and both call sites passed the article title — the
 * hero read it and looked like the one component honouring an authored alt
 * while it repeated the headline rendering directly below. Deleting the field
 * is what stops that from being re-introduced.
 */
export interface EditorialHeroCoverImage {
  url: string;
}

// ─── Shared editorial slot props ────────────────────────────────────────────

interface EditorialHeroSharedProps {
  /**
   * Article title rendered as the H1. Plain string (legacy) OR a
   * single-block constrained Portable Text array with the `accent`
   * decorator (post Ask 9). PT spans tagged `accent` render italic +
   * jersey-deep via <EditorialHeading>.
   */
  title: string | PortableTextBlock[];
  /** Editor-supplied lead, or a body-derived fallback truncated via `truncateLead`. */
  lead?: string;
  /** Author display name (e.g. "Tom Janssens"). Empty = no byline (#2531). */
  author?: string;
  /** Cover image artefact rendered in the right column (40fr). */
  coverImage?: EditorialHeroCoverImage;
  /**
   * Mark the cover image as the LCP element (eager-load + high fetch
   * priority, no lazy-loading). Rule: set `priority` when the hero is the
   * page's first paint. Two call sites do: the homepage hero
   * (`to-editorial-hero-props.ts`) and the article detail hero
   * (`renderArticleHero`). Featured rows and every other non-first-paint
   * consumer leave it off so they keep lazy-loading. PERF-1 (#2235), #2524.
   */
  priority?: boolean;
  /**
   * Optional pre-formatted Dutch publish date (e.g. `"15 mei 2026"`).
   * Homepage placement only — it has no metadata bar, so the date goes in the
   * kicker (and is the event strip's fallback). The detail page does not pass
   * it: `<ArticleMetadata>` is the date's one home there (#2531), and the
   * component ignores it on `placement="detail"`. Homepage kicker per variant:
   * - announcement → `Aankondiging · ${category} · ${date}`
   * - interview    → `Interview` (+ optional jersey/position) `· ${date}`
   * - event        → `Event | ${ageGroup||competitionTag} · ${date}`
   * - transfer     → `Transfer · ${date}`
   */
  date?: string;
}

// `placement` discriminated union — homepage requires `slug` for the
// link target, detail (default) does not.
interface DetailPlacementProps {
  placement?: "detail";
  /**
   * The article's slug: names the cover photo so a tapped news card's photo can
   * grow into it (#3405). Absent (stories, previews): the cover takes no part
   * in the travel.
   */
  slug?: string;
}

interface HomepagePlacementProps {
  placement: "homepage";
  /** Required for homepage placement — builds the link target. */
  slug: string;
}

type PlacementProps = DetailPlacementProps | HomepagePlacementProps;

// ─── Per-variant data props ────────────────────────────────────────────────

type AnnouncementProps = EditorialHeroSharedProps &
  PlacementProps & {
    variant: "announcement";
    /** Single category label (e.g. `article.tags[0]`). Falls into the
     *  kicker as `Aankondiging · ${category} · ${date}`. */
    category?: string;
  };

type InterviewProps = EditorialHeroSharedProps &
  PlacementProps & {
    variant: "interview";
    /** Article-level subjects (1..4). The Interview hero renders a
     *  credit-chip row below the H1 (one chip per subject) and pulls
     *  optional `#jersey · POSITION` kicker meta when N=1 and the
     *  sole subject is a player. */
    subjects?: IndexedSubject[] | null;
  };

type EventProps = EditorialHeroSharedProps &
  PlacementProps & {
    variant: "event";
    /** First eventFact in the article body. Drives the kicker
     *  ageGroup/competitionTag, the day-block overlay weekday/date,
     *  and the compressed event strip below the hero. */
    feature?: EventFactValue | null;
  };

type TransferProps = EditorialHeroSharedProps &
  PlacementProps & {
    variant: "transfer";
    /** First transferFact in the article body. Drives the dirChip in
     *  the kicker, the H1 (playerName takes precedence over `title`),
     *  and the meta line below the H1. */
    feature?: TransferFactValue | null;
  };

// matchPreview / matchRecap share one shape — the score-forward H3 hero
// (5.d-mat lock). When `match` data is supplied (detail page, fed by the
// article's `linkedMatch` PSD id), the cover gains a `crest · score · crest`
// score bar straddling its lower edge and the kicker carries the competition
// + match date. When `match` is null/absent (homepage hero, or a 404'd match
// on the detail page) the hero degrades gracefully to the kicker-only shell.
type MatchProps = EditorialHeroSharedProps &
  PlacementProps & {
    variant: "matchPreview" | "matchRecap";
    /** PSD match facts for the score bar + kicker. Null → no bar (graceful). */
    match?: HeroMatchData | null;
  };

export type EditorialHeroProps =
  AnnouncementProps | InterviewProps | EventProps | TransferProps | MatchProps;

// ─── Cover ───────────────────────────────────────────────────────────────────

interface EditorialHeroCoverProps {
  coverImage: EditorialHeroCoverImage;
  aspect: "landscape-16-9" | "landscape-3-2";
  /** Optional overlay node anchored inside the figure (e.g. the Event
   *  day-block stamp, or the match score bar in the cover's lower third).
   *  `position: relative` is already set on the inner figure container;
   *  consumers position themselves. */
  overlay?: React.ReactNode;
  /** When `true`, the framed photo's offset shadow collapses on
   *  `group-hover` / `group-focus-visible` so the canonical press-down
   *  reads on the cover figure as the wrapping `<Link>` translates into
   *  it. Only used by the homepage placement (the link carries `group`). */
  pressOnHover?: boolean;
  /** Forwarded to `next/image` — eager-loads the LCP hero (PERF-1). */
  priority?: boolean;
  /** Stable identity (the article title) the cover's tape angle derives from. */
  seed: string;
  /**
   * The article's slug, which the cover PHOTO travels under (#3405) — not the
   * tape, the day block or the score bar around it. The homepage placement is
   * the source end (a tap on the hero link), the detail placement the
   * destination. Absent: no travel.
   */
  slug?: string;
  placement?: EditorialHeroPlacement;
}

const EditorialHeroCover = ({
  coverImage,
  aspect,
  overlay,
  pressOnHover,
  priority,
  seed,
  slug,
  placement,
}: EditorialHeroCoverProps) => {
  const photo = (
    <SanityImage
      src={coverImage.url}
      alt=""
      fill
      priority={priority}
      sizes="(min-width: 1024px) 440px, 100vw"
      className="object-cover"
    />
  );
  return (
    <TapedFigure
      aspect={aspect}
      rotation="b"
      tape={{ color: "jersey-deep", length: "md", seed }}
      className={cn(
        "relative max-w-[440px]",
        // Canonical press-down (feedback_canonical_press_down_hover): the
        // shadow collapse always fires, the link's translate is motion-safe-
        // gated via PRESS_DOWN_CLASSES — so reduced-motion users still get
        // the shadow cue.
        pressOnHover &&
          "transition-[box-shadow] duration-300 group-hover:shadow-none group-focus-visible:shadow-none",
      )}
    >
      {placement === "homepage" ? (
        <TravelTarget>{photo}</TravelTarget>
      ) : (
        <TravelDestination kind="article" id={slug}>
          {photo}
        </TravelDestination>
      )}
      {overlay}
    </TapedFigure>
  );
};

// ─── Kicker helpers ──────────────────────────────────────────────────────────

/**
 * Build the plain-label items for `<EditorialKicker>`. The transfer
 * variant has a JSX dirChip that the EditorialKicker plain-items API
 * can't carry — that variant renders its kicker manually instead
 * (see `renderTransferKicker`).
 */
const buildPlainKickerItems = (
  type: string,
  meta: string[],
  date: string | undefined,
): MonoLabelRowItem[] => {
  const items: MonoLabelRowItem[] = [{ label: type }];
  for (const segment of meta) items.push({ label: segment });
  if (date) items.push({ label: date });
  return items;
};

// ─── Variant editorial renderers ────────────────────────────────────────────

const renderAnnouncementEditorial = (
  title: EditorialHeroSharedProps["title"],
  lead: string | undefined,
  author: string | undefined,
  category: string | undefined,
  date: string | undefined,
) => {
  const meta = category?.trim() ? [category.trim()] : [];
  const items = buildPlainKickerItems("Aankondiging", meta, date);
  return (
    <>
      <EditorialKicker items={items} />
      <EditorialHeading level={1} size="display-xl">
        {title}
      </EditorialHeading>
      {lead && lead.trim() ? <EditorialLead>{lead}</EditorialLead> : null}
      <EditorialByline author={author} />
    </>
  );
};

const renderInterviewEditorial = (
  title: EditorialHeroSharedProps["title"],
  lead: string | undefined,
  author: string | undefined,
  subjects: IndexedSubject[] | null | undefined,
  date: string | undefined,
) => {
  const resolvedSubjects = (subjects ?? [])
    .map((s) => resolveSubject(s))
    .filter((r): r is ResolvedSubject => r !== null);
  const meta = buildInterviewKickerMeta(
    resolvedSubjects.length,
    resolvedSubjects[0],
  );
  const items = buildPlainKickerItems("Interview", meta, date);
  return (
    <>
      <EditorialKicker items={items} />
      <EditorialHeading level={1} size="display-xl">
        {title}
      </EditorialHeading>
      {resolvedSubjects.length > 0 ? (
        <div
          data-testid="hero-credit-chip-row"
          className="mt-3 flex flex-wrap items-center gap-2"
        >
          {resolvedSubjects.map((subject, idx) => (
            <HeroCreditChip key={`${idx}-${subject.name}`} subject={subject} />
          ))}
        </div>
      ) : null}
      {lead && lead.trim() ? <EditorialLead>{lead}</EditorialLead> : null}
      <EditorialByline author={author} />
    </>
  );
};

const renderEventEditorial = (
  title: EditorialHeroSharedProps["title"],
  lead: string | undefined,
  author: string | undefined,
  feature: EventFactValue | null | undefined,
  date: string | undefined,
) => {
  // ageGroup wins, else competitionTag — the kicker secondary slot.
  const kickerMeta =
    feature?.ageGroup?.trim() || feature?.competitionTag?.trim();
  const meta = kickerMeta ? [kickerMeta] : [];
  const items = buildPlainKickerItems("Event", meta, date);
  return (
    <>
      <EditorialKicker items={items} />
      <EditorialHeading level={1} size="display-xl">
        {title}
      </EditorialHeading>
      {lead && lead.trim() ? <EditorialLead>{lead}</EditorialLead> : null}
      <EditorialByline author={author} />
    </>
  );
};

const renderTransferEditorial = (
  fallbackTitle: EditorialHeroSharedProps["title"],
  lead: string | undefined,
  author: string | undefined,
  feature: TransferFactValue | null | undefined,
  date: string | undefined,
) => {
  const resolved = feature ? resolveTransfer(feature) : null;

  // R1.5 PR-review revision (#1749): the dirChip + meta line were
  // replaced with a richer club row showing the two clubs' logos +
  // names with a direction arrow between them. The visual layout
  // carries the direction signal that the abstract chip used to
  // encode, plus immediately surfaces the destination/origin club.
  // The kicker collapses to `Transfer · ${date}`.
  const kickerItems = buildPlainKickerItems("Transfer", [], date);

  // The transfer H1 prefers the structured `playerName` over the
  // article title (the article title is usually descriptive prose;
  // the player name is the headline).
  const h1: EditorialHeroSharedProps["title"] =
    feature?.playerName?.trim() ?? fallbackTitle;

  return (
    <>
      <EditorialKicker items={kickerItems} />
      <EditorialHeading level={1} size="display-xl">
        {h1}
      </EditorialHeading>
      {resolved ? <HeroTransferClubRow resolved={resolved} /> : null}
      {feature && resolved ? (
        <HeroTransferMetaLine feature={feature} resolved={resolved} />
      ) : null}
      {lead && lead.trim() ? <EditorialLead>{lead}</EditorialLead> : null}
      <EditorialByline author={author} />
    </>
  );
};

const renderMatchEditorial = (
  title: EditorialHeroSharedProps["title"],
  lead: string | undefined,
  author: string | undefined,
  variant: "matchPreview" | "matchRecap",
  date: string | undefined,
) => {
  // Kicker mirrors the match-page status vocabulary (<MatchHero>): preview →
  // VOORBESCHOUWING, recap → MATCHVERSLAG. When the cover score bar is present
  // it carries the competition + match date (so `date` is passed undefined).
  // `date` is only ever set on the homepage placement (#2531): on detail the
  // metadata bar owns the publish date, even when the match 404s.
  const label = variant === "matchPreview" ? "Voorbeschouwing" : "Matchverslag";
  const items = buildPlainKickerItems(label, [], date);
  return (
    <>
      <EditorialKicker items={items} />
      <EditorialHeading level={1} size="display-xl">
        {title}
      </EditorialHeading>
      {lead && lead.trim() ? <EditorialLead>{lead}</EditorialLead> : null}
      <EditorialByline author={author} />
    </>
  );
};

interface VariantSlots {
  editorial: React.ReactNode;
  coverOverlay: React.ReactNode;
  belowHero: React.ReactNode;
  /** Match hero stacks the cover above the editorial on mobile so the score
   *  bar is read first (5.d-mat lock). Other variants keep editorial-first. */
  coverFirstOnMobile: boolean;
}

/** The day an event starts on, or `undefined` when it has no structured date. */
const eventStartIsoOf = (
  range: ReturnType<typeof resolveEventRange>,
): string | undefined => {
  if (range.kind === "none") return undefined;
  return range.kind === "single" ? range.date.dateIso : range.start.dateIso;
};

const resolveVariantSlots = (
  props: EditorialHeroProps,
  kickerDate: string | undefined,
): VariantSlots => {
  const { title, lead, author, placement, date } = props;

  if (props.variant === "announcement") {
    return {
      editorial: renderAnnouncementEditorial(
        title,
        lead,
        author,
        props.category,
        kickerDate,
      ),
      coverOverlay: null,
      belowHero: null,
      coverFirstOnMobile: false,
    };
  }
  if (props.variant === "interview") {
    return {
      editorial: renderInterviewEditorial(
        title,
        lead,
        author,
        props.subjects,
        kickerDate,
      ),
      coverOverlay: null,
      belowHero: null,
      coverFirstOnMobile: false,
    };
  }
  if (props.variant === "event") {
    const editorial = renderEventEditorial(
      title,
      lead,
      author,
      props.feature,
      kickerDate,
    );
    // Day-block overlay — derived from feature.date when present.
    const dayBlock = props.feature?.date
      ? deriveEventDayBlock(props.feature.date)
      : null;
    const coverOverlay = dayBlock ? (
      <HeroDayBlockOverlay weekday={dayBlock.weekday} date={dayBlock.date} />
    ) : null;
    // Compressed strip only on the homepage teaser card. On the detail
    // page the contained <EventDetailBlock> panel (ART-3 Variant B, #2237)
    // renders between the hero and the body instead, so the strip would be
    // redundant there. The strip's date comes from the resolved event range
    // — the same source the detail panel uses — so a sessions-only event
    // shows its first session date, not the article's publishedAt. Fall
    // back to the article-level `date` only when no structured event date
    // exists (rare partial-content case).
    if (placement !== "homepage") {
      return {
        editorial,
        coverOverlay,
        belowHero: null,
        coverFirstOnMobile: false,
      };
    }
    const eventRange = resolveEventRange(
      props.feature?.date,
      props.feature?.endDate,
      props.feature?.sessions,
    );
    const eventStartIso = eventStartIsoOf(eventRange);
    const eventStripDate = eventStartIso
      ? formatArticleDate(eventStartIso)
      : (date ?? null);
    // Session-based events keep their hours per-session (top-level
    // start/end are empty), so the strip time comes from the earliest
    // dated session — same start day as `eventStripDate` — and falls back
    // to the top-level times for plain single/range events.
    const startSession = (props.feature?.sessions ?? [])
      .filter((s) => s.date?.trim())
      .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""))[0];
    const stripStartTime =
      startSession?.startTime?.trim() || props.feature?.startTime || null;
    const stripEndTime =
      startSession?.endTime?.trim() || props.feature?.endTime || null;
    return {
      editorial,
      coverOverlay,
      belowHero: (
        <HeroCompressedEventStrip
          location={props.feature?.location ?? null}
          date={eventStripDate}
          startTime={stripStartTime}
          endTime={stripEndTime}
        />
      ),
      coverFirstOnMobile: false,
    };
  }
  if (props.variant === "transfer") {
    return {
      editorial: renderTransferEditorial(
        title,
        lead,
        author,
        props.feature,
        kickerDate,
      ),
      coverOverlay: null,
      belowHero: null,
      coverFirstOnMobile: false,
    };
  }
  // matchPreview | matchRecap — score-forward hero. The two-tier score bar
  // sits in the cover's lower third (5.d-mat-refine D@P3) and carries the
  // competition + match date, so the kicker stays a clean type label; the
  // article date never reaches it on the detail page, even when the bar is
  // absent (404) — the metadata bar carries it (#2531).
  const match = props.match;
  return {
    editorial: renderMatchEditorial(
      title,
      lead,
      author,
      props.variant,
      match ? undefined : kickerDate,
    ),
    coverOverlay: match ? (
      <div className="absolute inset-x-0 bottom-3 z-10 flex justify-center px-3">
        <HeroMatchScoreBar variant={props.variant} {...match} />
      </div>
    ) : null,
    belowHero: null,
    coverFirstOnMobile: match != null,
  };
};

// ─── Component ───────────────────────────────────────────────────────────────

export const EditorialHero = (props: EditorialHeroProps) => {
  const { title, coverImage, placement, slug, date, priority } = props;
  // The publish date reaches the kicker on the homepage only (#2531): the
  // detail page's metadata bar owns it there, and `date` stays untouched for
  // the homepage event strip below.
  const kickerDate = placement === "homepage" ? date : undefined;

  // Variant-specific editorial slot, cover overlay, and below-hero strip.
  // All branches share the placement + link wrapper logic below.
  // Every variant renders the cover at 16:9 — the aspect the `coverImage`
  // schema mandates editors upload. (Interview/transfer previously forced
  // 3:2, which center-cropped 16:9 sources.)
  const coverAspect = "landscape-16-9";
  const { editorial, coverOverlay, belowHero, coverFirstOnMobile } =
    resolveVariantSlots(props, kickerDate);

  // Homepage hero is one tappable card: the whole link presses into its
  // shadow on hover (canonical press-down), so the cover figure collapses
  // its offset shadow in step.
  const pressOnHover = placement === "homepage";

  const shell = (
    <EditorialHeroShell
      editorial={editorial}
      coverFirstOnMobile={coverFirstOnMobile}
      width={placement === "homepage" ? "index" : "wide"}
      cover={
        coverImage !== undefined ? (
          <EditorialHeroCover
            coverImage={coverImage}
            aspect={coverAspect}
            overlay={coverOverlay}
            pressOnHover={pressOnHover}
            priority={priority}
            seed={serializeTitle(title)}
            slug={slug}
            placement={placement}
          />
        ) : undefined
      }
    />
  );

  const body = (
    <>
      {shell}
      {belowHero}
    </>
  );

  if (placement === "homepage") {
    // `slug` is enforced by the discriminated union — TypeScript
    // guarantees it's a non-empty string here. No runtime guard needed.
    // Below-hero strips (Event) render inside the click target so the
    // whole composition reads as one tappable card. Canonical paper
    // press-down: the whole hero translates +1/+1 on hover while the cover
    // figure collapses its offset shadow (PRESS_DOWN_CLASSES + the
    // `pressOnHover` shadow collapse on <EditorialHeroCover>), matching
    // every other interactive paper surface (e.g. /jeugd's cards).
    return (
      <TravelScope kind="article" href={`/nieuws/${slug}`}>
        <TravelLink
          // Distinguishes this from every `<NewsCard>`/`<FeaturedUitgelichtRow>`
          // link on the same page, which also match `a[href^="/nieuws/"]` —
          // `apps/web/test/e2e/homepage.spec.ts`'s #2912 test anchors on this
          // rather than guessing DOM position or link count.
          data-testid="homepage-hero-link"
          className={cn("group relative block", PRESS_DOWN_CLASSES)}
        >
          {body}
          {/* On the homepage the shell renders at `--container-index`; pin
            "Lees verder" inside the same column so it aligns with the title,
            the event strip's text and the cover, rather than the outer
            link's edge. */}
          <PageContainer width="index" className="mt-2 flex justify-end">
            {/* `reveal-on-hover` (globals.css) hides the cue at rest only where
              hovering exists — on touch it stays on, so the hero's one
              affordance is never invisible (#2393). */}
            <span
              aria-hidden="true"
              className="text-jersey-deep reveal-on-hover pointer-events-none font-mono text-xs leading-none font-bold uppercase group-hover:opacity-100 group-focus-visible:opacity-100"
            >
              ★ Lees verder →
            </span>
          </PageContainer>
          <LinkPendingDots placement="corner" />
        </TravelLink>
      </TravelScope>
    );
  }
  // Detail placement — wrap in a marker span so
  // `apps/web/test/e2e/article-detail.spec.ts` can assert the per-type hero
  // rendered. Inherits the legacy `data-testid="<type>-hero"` contract from
  // the (now-superseded) per-variant Hero components.
  return (
    <div data-testid={`${props.variant}-hero`} className="contents">
      {body}
    </div>
  );
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

const DUTCH_WEEKDAY_SHORT = ["ZO", "MA", "DI", "WO", "DO", "VR", "ZA"] as const;

/**
 * Pull weekday + `D/M` from a Sanity `date` string (`YYYY-MM-DD`).
 * Returns null on unparseable input so the overlay simply doesn't
 * render — better than a placeholder stamp that misleads.
 */
const deriveEventDayBlock = (
  isoDate: string,
): { weekday: string; date: string } | null => {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  const weekday = DUTCH_WEEKDAY_SHORT[parsed.getDay()] ?? "";
  return {
    weekday,
    date: `${parsed.getDate()}/${parsed.getMonth() + 1}`,
  };
};
