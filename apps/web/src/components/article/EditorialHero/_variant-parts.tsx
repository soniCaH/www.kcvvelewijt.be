/**
 * Co-located sub-components for the per-variant hero artefacts shipped
 * in #1749 (R1.5). Each part is tiny + tightly coupled to the
 * `<EditorialHero>` variant rendering, so they live next to the hero
 * rather than ballooning the design-system surface.
 *
 * Pieces:
 * - `<HeroCreditChip>` — 24 px round avatar (`<RoundAvatar>`) + name for the
 *   Interview credit row below the H1.
 * - `<HeroDayBlockOverlay>` — mono day stamp pinned to the lower-left
 *   of the Event cover photo (signature visual hook from R1.5b).
 * - `<HeroCompressedEventStrip>` — ruled strip below the Event hero card:
 *   `▸ ${location} · ${date} · ${start}–${end}` (the location takes its own
 *   line on a phone).
 * - `<HeroMatchScoreBar>` — `crest · score · crest` pill straddling the
 *   match cover's lower edge (5.d-mat H3): recap shows score + FT badge,
 *   preview shows kickoff time. Reuses `<Crest>` + `<MatchStatusBadge>`.
 * - `<HeroTransferClubRow>` — two-club logo row with a direction arrow
 *   below the Transfer H1 (replaced the abstract dirChip in #1749).
 * - `<HeroTransferMetaLine>` — graceful-omit meta line below the
 *   Transfer H1 (`${age} jaar · ${position}`).
 *
 * Source-of-record: docs/design/mockups/phase-4-homepage/hero-flourishes-locked.md (R1.5),
 * docs/design/mockups/phase-5-article-detail/match-locked.md (match, 5.d-mat).
 */
import { Fragment } from "react";
import { SanityImage } from "@/lib/image/sanity-image";
import type { MatchStatus } from "@kcvv/api-contract";
import { cn } from "@/lib/utils/cn";
import { Crest, PageContainer } from "@/components/design-system";
import { RoundAvatar } from "@/components/design-system/RoundAvatar";
import { MatchStatusBadge } from "@/components/match/MatchStatusBadge";
import type { ResolvedSubject } from "@/components/article/SubjectAttribution";
import type { ResolvedTransfer } from "@/components/article/blocks/TransferFact/types";
import type { TransferFactValue } from "@/lib/portable-text/transfer-fact.types";

// ─── Interview ───────────────────────────────────────────────────────────────

export interface HeroCreditChipProps {
  subject: ResolvedSubject;
}

/**
 * One credit chip per interviewee. 24 px round avatar (psdImage /
 * transparentImage when available, monogram otherwise) + the subject's
 * display name. Reads as a byline-ish row
 * rather than a feature list.
 */
export const HeroCreditChip = ({ subject }: HeroCreditChipProps) => {
  // The avatar is the round family's 24px step (`<RoundAvatar>`, #3332): photo
  // when the subject has one, monogram otherwise. The chip drops its own chrome
  // on purpose (#1749): `[avatar] Name` reads as a byline-ish row that doesn't
  // compete with the H1 above.
  return (
    <span
      className="inline-flex items-center gap-2"
      data-testid="hero-credit-chip"
    >
      <RoundAvatar size={24} name={subject.name} photoUrl={subject.photoUrl} />
      <span className="text-ink text-body-md font-display italic">
        {subject.name}
      </span>
    </span>
  );
};

// ─── Event ───────────────────────────────────────────────────────────────────

export interface HeroDayBlockOverlayProps {
  /** Day-of-week abbreviation, e.g. `ZA` (Dutch). */
  weekday: string;
  /** Day + short-month, e.g. `27/4` or `27 apr`. */
  date: string;
}

/**
 * Day-block overlay pinned to the lower-left of the Event cover photo.
 * Cream paper-stamp on cream-soft, ink ring, rotated -2°. Signature
 * visual hook locked at R1.5b — keeps the Event variant identifiable
 * without competing with the H1 typography.
 */
export const HeroDayBlockOverlay = ({
  weekday,
  date,
}: HeroDayBlockOverlayProps) => {
  return (
    <div
      data-testid="hero-day-block"
      aria-hidden="true"
      className={cn(
        "absolute bottom-3 left-3 z-10 inline-flex flex-col items-center justify-center",
        "border-ink shadow-paper-sm bg-cream text-ink min-w-[3.5rem] border-2 px-2 py-1.5",
        "-rotate-2 transform font-mono leading-tight uppercase",
      )}
    >
      <span className="text-[10px] tracking-[0.1em] opacity-70">{weekday}</span>
      <span className="text-base font-semibold">{date}</span>
    </div>
  );
};

export interface HeroCompressedEventStripProps {
  location?: string | null;
  /** Pre-formatted Dutch date, e.g. `Zaterdag 15 juni` or `15 juni`. */
  date?: string | null;
  startTime?: string | null;
  endTime?: string | null;
}

/**
 * Compressed event strip rendered below the hero card (inside the
 * click target, per the lock). Mono-uppercase text between 1 px
 * full-bleed ink rules top + bottom, in the homepage column:
 * `▸ ${location} · ${date} · ${start}–${end}`. Date · time is one block
 * that never breaks. From `sm` up the row never wraps (a long location
 * breaks inside its own box); on a phone the location takes its own line.
 * So no line ever starts with a dot. Each part is graceful-omit so a
 * partial event still reads.
 */
export const HeroCompressedEventStrip = ({
  location,
  date,
  startTime,
  endTime,
}: HeroCompressedEventStripProps) => {
  const nonEmpty = (part: string | null | undefined): part is string =>
    typeof part === "string" && part.trim().length > 0;
  const start = nonEmpty(startTime) ? startTime.trim() : null;
  const end = nonEmpty(endTime) ? endTime.trim() : null;
  const timeRange = start && end ? `${start}–${end}` : (start ?? end);
  const place = nonEmpty(location) ? location.trim() : null;
  const when = [date, timeRange].filter(nonEmpty);

  if (!place && when.length === 0) return null;

  return (
    <div
      data-testid="hero-compressed-event-strip"
      // `border-y` so the strip owns both its top and bottom edges (the
      // shell paints no bottom rule, #1866 fix-1). The rules span the
      // viewport; the text sits in the homepage column, flush with the hero
      // title, like every other ruled band (#3908). `leading-label-wrap`
      // because a long venue wraps by design (#2667).
      className="border-ink text-label leading-label-wrap text-ink border-y py-2 font-mono uppercase"
    >
      <PageContainer width="index" className="flex items-baseline gap-2">
        <span aria-hidden="true" className="text-jersey-deep">
          ▸
        </span>
        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1 sm:flex-nowrap">
          {place && <span className="min-w-0 max-sm:basis-full">{place}</span>}
          {when.length > 0 && (
            <span className="flex shrink-0 items-center gap-2 whitespace-nowrap">
              {when.map((part, idx) => (
                <Fragment key={idx}>
                  {(idx > 0 || place) && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "text-ink-muted",
                        idx === 0 && "max-sm:hidden",
                      )}
                    >
                      ·
                    </span>
                  )}
                  {part}
                </Fragment>
              ))}
            </span>
          )}
        </span>
      </PageContainer>
    </div>
  );
};

// ─── Transfer ────────────────────────────────────────────────────────────────

/**
 * Club row rendered below the Transfer H1: `[Other logo] OtherClub →
 * [KCVV logo] KCVV` for incoming, reversed for outgoing, single
 * `[KCVV] · Verlengd tot ${until}` row for extension. The visual
 * direction (left-to-right arrow) carries the functional intent the
 * earlier dirChip handled, with much higher information density —
 * readers see the clubs immediately, not just an abstract label.
 */
export interface HeroTransferClubRowProps {
  resolved: ResolvedTransfer;
}

const ClubBadge = ({
  logoUrl,
  name,
  isKcvv,
}: {
  logoUrl: string | null;
  name: string;
  isKcvv: boolean;
}) => {
  return (
    <span
      data-testid="hero-transfer-club-badge"
      data-club={isKcvv ? "kcvv" : "other"}
      className="inline-flex items-center gap-2"
    >
      <span
        aria-hidden="true"
        className={cn(
          "border-paper-edge bg-cream relative inline-flex h-7 w-7 flex-shrink-0 items-center justify-center overflow-hidden rounded-full border",
        )}
      >
        {logoUrl ? (
          <SanityImage
            src={logoUrl}
            alt=""
            fill
            sizes="28px"
            className="object-contain p-0.5"
          />
        ) : (
          <span className="text-ink-muted font-mono text-[10px] font-bold uppercase">
            {name.charAt(0) || "?"}
          </span>
        )}
      </span>
      <span className="text-ink font-display text-body-md font-semibold italic">
        {name}
      </span>
    </span>
  );
};

export const HeroTransferClubRow = ({ resolved }: HeroTransferClubRowProps) => {
  if (resolved.kind === "extension") {
    return (
      <div
        data-testid="hero-transfer-club-row"
        data-direction="extension"
        className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1"
      >
        <ClubBadge
          logoUrl={resolved.kcvvOnly.logoUrl}
          name={resolved.kcvvOnly.name}
          isKcvv={resolved.kcvvOnly.isKcvv}
        />
        {resolved.until ? (
          <span className="text-ink-muted text-body-md italic">
            · verlengd tot {resolved.until}
          </span>
        ) : null}
      </div>
    );
  }

  // Pair (incoming / outgoing) — left side is the source, right side
  // is the destination. Arrow glyph between them makes the direction
  // explicit without an abstract chip.
  return (
    <div
      data-testid="hero-transfer-club-row"
      data-direction={resolved.direction}
      className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1"
    >
      <ClubBadge
        logoUrl={resolved.from.logoUrl}
        name={resolved.from.name}
        isKcvv={resolved.from.isKcvv}
      />
      <span aria-hidden="true" className="text-jersey-deep text-lg font-bold">
        →
      </span>
      <ClubBadge
        logoUrl={resolved.to.logoUrl}
        name={resolved.to.name}
        isKcvv={resolved.to.isKcvv}
      />
    </div>
  );
};

export interface HeroTransferMetaLineProps {
  feature: TransferFactValue;
  resolved: ResolvedTransfer;
}

/**
 * Compact meta line below the Transfer H1: `${age} jaar · ${position}`.
 * The club tail (`van …` / `naar …` / `verlengd tot …`) used to live
 * here but was retired at PR review when the `<HeroTransferClubRow>`
 * with logos + direction arrow took over the club-direction signal.
 * Keeping the tail would duplicate the row's content.
 *
 * `resolved` is kept in the signature so future evolution can branch
 * on direction without churning callers; today only `feature` drives
 * the rendered segments.
 */
export const HeroTransferMetaLine = ({
  feature,
}: HeroTransferMetaLineProps) => {
  const segments: string[] = [];

  if (typeof feature.age === "number") segments.push(`${feature.age} jaar`);
  if (feature.position?.trim()) segments.push(feature.position.trim());

  if (segments.length === 0) return null;

  return (
    <p
      data-testid="hero-transfer-meta-line"
      className="text-ink-muted text-body-md mt-3"
    >
      {segments.map((segment, idx) => (
        <span key={`${idx}-${segment}`}>
          {idx > 0 ? (
            <span aria-hidden="true" className="text-ink-muted mx-2">
              ·
            </span>
          ) : null}
          {segment}
        </span>
      ))}
    </p>
  );
};

// ─── Match (5.d-mat H3 score-forward hero) ──────────────────────────────────

/** A team's identity for the hero score bar — name + optional PSD shield. */
export interface HeroMatchTeam {
  name: string;
  logo?: string;
}

export interface HeroMatchData {
  homeTeam: HeroMatchTeam;
  awayTeam: HeroMatchTeam;
  /** Side KCVV plays on — tints that crest jersey-deep. */
  kcvvSide?: "home" | "away";
  /** Final scores (recap). When both are present the bar shows the score. */
  homeScore?: number;
  awayScore?: number;
  /** Kickoff time `"HH:MM"` shown on the preview bar (falls back to `vs`). */
  kickoffTime?: string;
  /** Normalized match status — drives the `FT` badge on the recap bar. */
  status: MatchStatus;
  /** Competition name appended to the hero kicker (e.g. `3e Provinciale`). */
  competition?: string;
  /** Pre-formatted Dutch match date for the kicker (e.g. `Za 13 september`). */
  matchDate?: string;
}

export interface HeroMatchScoreBarProps extends HeroMatchData {
  variant: "matchPreview" | "matchRecap";
}

/**
 * Two-tier `crest · score · crest` bar sitting inside the cover's lower third
 * (5.d-mat-refine round 1+2 — variant D @ P3). Cream paper-stamp, `border-2
 * border-ink`, `shadow-paper-md`:
 *
 *   ┌──────────────────────────────┐
 *   │   (K)   2 – 1   (R)   [FT]    │  ← score row (font-display-big, tabular)
 *   │  ────────────────────────────│
 *   │   3e Provinciale · za 13 sep  │  ← competition · date subline (mono)
 *   └──────────────────────────────┘
 *
 * Recap appends `<MatchStatusBadge>` (`FT`); preview shows the kickoff time
 * (or `vs`) and no badge. The competition + match date moved off the editorial
 * kicker into this subline, so the bar carries the full match facts and the
 * kicker stays a clean type label. Reuses `<Crest>` + `<MatchStatusBadge>`.
 */
export const HeroMatchScoreBar = ({
  variant,
  homeTeam,
  awayTeam,
  kcvvSide,
  homeScore,
  awayScore,
  kickoffTime,
  status,
  competition,
  matchDate,
}: HeroMatchScoreBarProps) => {
  const hasScore =
    typeof homeScore === "number" && typeof awayScore === "number";
  const scoreText = hasScore
    ? `${homeScore} – ${awayScore}`
    : (kickoffTime ?? "vs");

  const subline = [competition?.trim(), matchDate?.trim()]
    .filter((part): part is string => Boolean(part))
    .join(" · ");

  // KCVV's crest is distinguished with a jersey-deep ring. A bare
  // `text-jersey-deep` only tints the initialled fallback disc — KCVV almost
  // always has a raster logo, which a text colour can't recolour — so a ring
  // is the treatment that actually renders for both logo and disc.
  const kcvvRing =
    "rounded-full ring-2 ring-jersey-deep ring-offset-1 ring-offset-cream";

  return (
    <div
      data-testid="hero-match-score-bar"
      data-variant={variant}
      className="border-ink shadow-paper-md bg-cream inline-flex max-w-full min-w-0 flex-col items-center border-2 px-[18px] pt-2 pb-[7px]"
    >
      <div className="flex items-center gap-3.5">
        <Crest
          name={homeTeam.name}
          logo={homeTeam.logo}
          size={26}
          className={kcvvSide === "home" ? kcvvRing : undefined}
        />
        <span
          className={cn(
            // A score inside an article's hero score bar is a TAG on the
            // article, not the page's subject (#2516 rule 1) — mono (#2579
            // supersedes #2610's lining-nums).
            // font-bold, not font-black (#2579 review): IBM Plex Mono self-
            // hosts only 400/500/600/700 (app/layout.tsx), so a requested
            // 900 was already clamping to 700 — font-bold names what
            // actually renders instead of a dead heavier-weight class.
            "text-ink min-w-[60px] text-center font-mono leading-none font-bold",
            hasScore ? "text-[24px]" : "text-[16px]",
          )}
        >
          {scoreText}
        </span>
        <Crest
          name={awayTeam.name}
          logo={awayTeam.logo}
          size={26}
          className={kcvvSide === "away" ? kcvvRing : undefined}
        />
        {variant === "matchRecap" ? (
          <MatchStatusBadge status={status} className="ml-0.5" />
        ) : null}
      </div>
      {subline ? (
        <div className="border-cream-deep text-ink-muted mt-[5px] w-full border-t pt-1 text-center font-mono text-[9px] tracking-[0.12em] uppercase">
          {subline}
        </div>
      ) : null}
    </div>
  );
};

// ─── Interview kicker meta (ported from InterviewHero) ──────────────────────

/**
 * Post-#1358 InterviewHero kicker rule, ported for `<EditorialHero
 * variant="interview">`. Meta slot is populated only when N=1 and the
 * sole subject is a player; all other cases render bare kicker. Returns
 * the meta segments as an array so the caller can splice them into the
 * EditorialKicker `items` prop.
 */
export const buildInterviewKickerMeta = (
  count: number,
  soleSubject: ResolvedSubject | undefined,
): string[] => {
  if (count !== 1 || !soleSubject) return [];
  const meta: string[] = [];
  if (soleSubject.jerseyNumber != null) {
    meta.push(`#${soleSubject.jerseyNumber}`);
  }
  if (soleSubject.position) meta.push(soleSubject.position.toUpperCase());
  return meta;
};
