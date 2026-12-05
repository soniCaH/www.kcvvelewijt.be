import Image from "next/image";
import { TravelDestination } from "@/components/travel";
import { toMatchDisplayZone } from "@/lib/utils/dates";
import { deriveSeason } from "@/lib/utils/season";
import { TapedCard } from "@/components/design-system/TapedCard";
import { cn } from "@/lib/utils/cn";
import { KCVV_CLUB_ID } from "@/lib/constants";
import { reservationView } from "@/lib/utils/match-display";
import { assertNever } from "@/lib/utils/assert-never";
import type { MatchStatus } from "@/lib/utils/match-schedule.types";
import { MatchStatusBadge } from "../MatchStatusBadge";

type MatchHeroKicker = "VOORBESCHOUWING" | "MATCHVERSLAG";

const getKicker = (status: MatchStatus): MatchHeroKicker => {
  switch (status) {
    case "scheduled":
      return "VOORBESCHOUWING";
    case "finished":
    case "forfeited":
    case "postponed":
    case "cancelled":
    case "stopped":
      return "MATCHVERSLAG";
    default:
      return assertNever(status);
  }
};

export interface MatchHeroTeam {
  id: number;
  name: string;
  logo?: string;
  score?: number;
}

/** Fields every `MatchHeroRow` member carries regardless of `kind`. */
interface MatchHeroCommon {
  date: Date;
  time?: string;
  venue?: string;
  status: MatchStatus;
  competition?: string;
  kcvvTeamLabel?: string;
}

export interface MatchHeroMatch extends MatchHeroCommon {
  /** Discriminant against `MatchHeroReservation`/`MatchHeroReduced`. */
  kind: "match";
  /**
   * The match id — names the card for the fixture row that grows into it
   * (#3397). Absent (stories, previews): the card takes no part in the travel.
   */
  id?: number;
  homeTeam: MatchHeroTeam;
  awayTeam: MatchHeroTeam;
}

/**
 * A pitch-reservation placeholder (#2606) — both sides upstream are the same
 * club. `homeTeam`/`awayTeam` do not exist here, mirroring
 * `ScheduleReservation`: a renderer reaching for them without narrowing
 * `kind` first fails to compile (AC 1).
 */
export interface MatchHeroReservation extends MatchHeroCommon {
  /** Discriminant against `MatchHeroMatch`/`MatchHeroReduced`. */
  kind: "reservation";
  /** The club's own crest/name — a self-match has no second side. */
  team: MatchHeroTeam;
}

/**
 * A tournament fixture with no result yet (#2696) — see
 * `ScheduleReducedMatch` for the full rationale. `team` is the *other* club,
 * resolved via club-id equality, never home/away.
 */
export interface MatchHeroReduced extends MatchHeroCommon {
  /** Discriminant against `MatchHeroMatch`/`MatchHeroReservation`. */
  kind: "reduced";
  team: MatchHeroTeam;
}

/**
 * A genuine fixture, a pitch-reservation placeholder, or a tournament
 * fixture with a hidden result — the fourth adapter's output (#2699
 * decision 1 named `CalendarMatch`, `MatchHeroProps` and `MatchDetail` as
 * the three types becoming a union; `CalendarMatch` got its adapter in the
 * same pass this one did not, until now). Built by
 * `matchDetailToHeroRow()` (`/wedstrijd/[matchId]/utils.ts`) so `<MatchHero>`
 * itself never re-derives `kind` from raw fields — the one thing every
 * other renderer of this union already stopped doing.
 */
export type MatchHeroRow =
  MatchHeroMatch | MatchHeroReservation | MatchHeroReduced;

export interface MatchHeroProps {
  match: MatchHeroRow;
  className?: string;
}

interface StubDateParts {
  weekday: string;
  day: string;
  month: string;
}

const formatStubDate = (date: Date): StubDateParts => {
  const dt = toMatchDisplayZone(date);
  return {
    weekday: dt.toFormat("ccc").replace(/\.$/, "").toUpperCase(),
    day: dt.toFormat("d"),
    month: dt.toFormat("MMM").replace(/\.$/, "").toUpperCase(),
  };
};

// The KCVV team is a chip in its own slot (#3705), not a meta part.
const buildCompetitionMeta = (
  competition: string | undefined,
  date: Date,
): string[] => {
  const parts: string[] = [];
  if (competition) parts.push(competition);
  parts.push(deriveSeason(date).label);
  return parts;
};

/**
 * The mono meta line under the header — one `·`-interleaved render, shared
 * by the normal hero's `buildCompetitionMeta` output and the reservation
 * hero's `[subject, kcvvTeamLabel, statusWording]`. Two copies of this loop
 * used to exist, one per hero, with the separator on opposite edges of the
 * `.map()` — same rendered output, two spellings.
 */
const MetaLine = ({ parts }: { parts: string[] }) => {
  return (
    <div className="border-ink border-t pt-3">
      <div className="text-ink font-mono text-[10.5px] tracking-[0.14em] uppercase">
        {parts.map((part, index) => (
          <span key={`${part}-${index}`}>
            {part}
            {index < parts.length - 1 && (
              <span aria-hidden="true" className="text-ink-muted mx-2">
                ·
              </span>
            )}
          </span>
        ))}
      </div>
    </div>
  );
};

const VsMark = () => {
  return (
    <span
      data-score-state="vs"
      className="font-display text-ink-muted text-[22px] leading-none lowercase italic"
    >
      vs
    </span>
  );
};

const ScoreRegion = ({
  status,
  homeScore,
  awayScore,
}: {
  status: MatchStatus;
  homeScore?: number;
  awayScore?: number;
}) => {
  switch (status) {
    case "scheduled":
      return <VsMark />;
    case "finished":
    case "forfeited":
    case "postponed":
    case "cancelled":
    case "stopped": {
      // The score form only when both scores are actually numbers, otherwise
      // "A vs B" — the rule the retired `formatMatchTitle` applied. A scoreless
      // match used to paint three 34px em dashes, which ate ~118px and cut the
      // team names to three letters on a phone; the status badge (FF, STOP…)
      // already says why there is no score.
      if (typeof homeScore !== "number" || typeof awayScore !== "number") {
        return <VsMark />;
      }
      return (
        <div
          data-score-state="numeric"
          // The scoreline is the SUBJECT of this page (#2516 rule 1), so it
          // keeps its display face and adds no font-variant-numeric class
          // (#2579 supersedes #2610's lining-nums here — see
          // NumberDisplay.tsx for the full measurement this rests on).
          className="font-display-big text-ink flex items-baseline gap-2 text-[34px] leading-none font-black"
        >
          <span>{homeScore}</span>
          <span aria-hidden="true" className="text-ink-muted">
            {"—"}
          </span>
          <span>{awayScore}</span>
        </div>
      );
    }
    default:
      return assertNever(status);
  }
};

const TeamShieldFallback = ({ name }: { name: string }) => {
  const initial = name.trim().charAt(0).toLocaleUpperCase("nl-BE") || "·";
  return (
    <span
      aria-hidden="true"
      data-team-part="crest"
      className="border-ink bg-cream-soft text-ink font-display-big inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 text-[18px] leading-none font-black"
    >
      {initial}
    </span>
  );
};

/**
 * `stacked` (the full hero only): below `md` the slot is a centred column —
 * crest above name — and the name wraps (3 lines max) instead of truncating.
 * From `md` up nothing changes (every mobile rule is `max-md:`). The
 * reservation hero keeps the single-row layout.
 *
 * `label` (#3705): the KCVV team ("U13", "A-Ploeg") as a chip between crest
 * and name — beside the crest on desktop, its own line on a phone. It follows
 * the name in the DOM so the `<h1>` reads "KCVV Elewijt U13"; `order` moves
 * it visually.
 */
const TeamSlot = ({
  team,
  align,
  stacked = false,
  label,
}: {
  team: MatchHeroTeam;
  align: "start" | "end";
  stacked?: boolean;
  label?: string;
}) => {
  const isEnd = align === "end";
  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-3",
        isEnd && "flex-row-reverse text-right",
        stacked && "max-md:flex-col max-md:gap-2 max-md:text-center",
      )}
    >
      {team.logo ? (
        <Image
          src={team.logo}
          alt=""
          width={40}
          height={40}
          unoptimized
          data-team-part="crest"
          className="h-10 w-10 shrink-0 object-contain"
        />
      ) : (
        <TeamShieldFallback name={team.name} />
      )}
      <span
        data-team-part="name"
        title={team.name.trim() || undefined}
        className={cn(
          "font-display text-ink order-2 min-w-0 flex-1 truncate text-[18px] leading-tight italic md:text-[22px]",
          // `self-stretch` gives the name the slot's width to wrap in. A club
          // name is unbounded free text, so it takes the Hyphenation Rule's
          // `hyphens-auto` + `wrap-break-word` pair (DESIGN.md), capped at
          // three lines.
          stacked &&
            "max-md:line-clamp-3 max-md:self-stretch max-md:wrap-break-word max-md:hyphens-auto max-md:whitespace-normal",
        )}
      >
        {team.name}
      </span>
      {label && (
        <span
          data-team-part="label"
          className="bg-jersey-deep text-cream text-label order-1 shrink-0 px-[7px] py-[3px] font-mono whitespace-nowrap uppercase"
        >
          {/* A space so the heading's accessible name reads "KCVV Elewijt U13". */}{" "}
          {label}
        </span>
      )}
    </div>
  );
};

/**
 * The reduced hero for a pitch-reservation placeholder (#2606, #2688) or a
 * tournament fixture with no result yet (#2696/#2802). Same two-zone
 * `<TapedCard>` shell as the normal hero (stub date/time/venue on the left,
 * headline on the right) so it reads as the same page, but the headline
 * names one club — never "vs" a second one — and the meta line carries the
 * competition (`reservationView()`, the same helper `<TeamAgendaRow>`/
 * `<MatchStripView>` use) instead of a competition + season list. No
 * score region, no result vocabulary: neither state has one yet.
 *
 * `reservationView()` is deliberately called with **no** `otherClub` here,
 * unlike the caption-only reduced renderers (`<TeamAgendaRow>`,
 * `<CalendarAgenda>`) — those never print the club's name as its own text
 * node, so folding it into "competition · club" is the only place it
 * appears. Here the `<h1>` already names `match.team` in full; passing
 * `otherClub` through would print the same club twice.
 *
 * The kicker is the other half: a genuine reservation has no preview/report
 * to speak of, so it keeps `reservationView()`'s fixed "GERESERVEERD". A
 * tournament fixture is a real, dated match that merely hasn't confirmed
 * its opponent — it *is* a preview or report, so it keeps `getKicker(status)`
 * like the full hero, rather than also being announced as "GERESERVEERD".
 */
const ReservationHero = ({
  match,
  className,
}: {
  match: MatchHeroReservation | MatchHeroReduced;
  className?: string;
}) => {
  const { team, date, time, venue, status, competition, kcvvTeamLabel } = match;
  const stubDate = formatStubDate(date);
  const {
    subject,
    statusWording,
    kicker: reservationKicker,
  } = reservationView({ status, competition });
  const kicker =
    match.kind === "reservation" ? reservationKicker : getKicker(status);

  return (
    <TapedCard
      as="section"
      bg="cream"
      shadow="md"
      padding="none"
      rotation="none"
      className={cn("relative overflow-visible", className)}
      dataAttrs={{ "data-row-kind": match.kind }}
    >
      <div className="grid grid-cols-1 md:grid-cols-[110px_1fr]">
        {/* ── Stub (left zone) ─────────────────────────────────────── */}
        <div className="bg-cream-soft text-ink flex flex-col gap-3 border-b-2 border-dashed border-[var(--color-ink)] p-5 md:border-r-2 md:border-b-0">
          <div className="flex flex-row items-baseline gap-x-2 leading-none md:flex-col md:items-start md:gap-x-0">
            <div className="font-display-big text-ink text-[20px] leading-none font-black md:text-[24px]">
              {stubDate.weekday} {stubDate.day}
            </div>
            <div className="font-display-big text-ink text-[20px] leading-none font-black md:mt-1 md:text-[24px]">
              {stubDate.month}
            </div>
          </div>

          {time && <div className="text-ink font-mono text-[14px]">{time}</div>}

          {venue && (
            <div className="text-ink-muted font-mono text-[9.5px] leading-[1.4] tracking-[0.14em] uppercase">
              {venue}
            </div>
          )}
        </div>

        {/* ── Body (right zone) ────────────────────────────────────── */}
        <div className="flex flex-col gap-5 p-5 md:gap-6 md:p-6">
          <div className="text-ink font-mono text-[10px] tracking-[0.18em] uppercase">
            <span aria-hidden="true">{"∗ "}</span>
            {kicker}
          </div>

          {/* One club, never a "vs" second one — a self-match has no
              opponent to name. `font-normal` for the same reason the normal
              hero's <h1> uses it: the slot inside carries its own weight. */}
          <h1 className="flex items-center gap-3 font-normal">
            <TeamSlot team={team} align="start" />
          </h1>

          {/* The one useful fact a deliberately empty page still owes a
              visitor: which squad reserved the slot. Without it the page
              said only "KCVV Elewijt" and "TORNOOI" and never which team. */}
          <MetaLine
            parts={[subject, kcvvTeamLabel, statusWording?.longForm].filter(
              (part): part is string => Boolean(part),
            )}
          />
        </div>
      </div>

      {/* ── Corner stamp ─────────────────────────────────────────── */}
      <div className="pointer-events-none absolute -top-3 right-4 z-10 rotate-[2deg]">
        <MatchStatusBadge status={status} />
      </div>
    </TapedCard>
  );
};

/**
 * The card a tapped fixture row grows into (#3397). Only the full hero joins:
 * the reservation stub hero has no row to meet. The boundary opts in on `share`
 * only, so it takes part when a tapped row of the same match is the other end
 * and never on a plain arrival, a leave or a live score refresh. No `id`
 * (stories, previews): nothing to pair with, the card renders bare.
 */
const FullHero = (props: { match: MatchHeroMatch; className?: string }) => {
  return (
    <TravelDestination kind="match" id={props.match.id}>
      <FullHeroCard {...props} />
    </TravelDestination>
  );
};

const FullHeroCard = ({
  match,
  className,
}: {
  match: MatchHeroMatch;
  className?: string;
}) => {
  const {
    homeTeam,
    awayTeam,
    date,
    time,
    venue,
    status,
    competition,
    kcvvTeamLabel,
  } = match;
  // The label names one KCVV team, so a KCVV-vs-KCVV match gets no chip.
  const kcvvSide = (() => {
    if ((homeTeam.id === KCVV_CLUB_ID) === (awayTeam.id === KCVV_CLUB_ID))
      return undefined;
    return homeTeam.id === KCVV_CLUB_ID ? "home" : "away";
  })();
  const stubDate = formatStubDate(date);
  const kicker = getKicker(status);
  const metaParts = buildCompetitionMeta(competition, date);

  return (
    <TapedCard
      as="section"
      bg="cream"
      shadow="md"
      padding="none"
      rotation="none"
      className={cn("relative overflow-visible", className)}
    >
      <div className="grid grid-cols-1 md:grid-cols-[110px_1fr]">
        {/* ── Stub (left zone) ─────────────────────────────────────── */}
        <div className="bg-cream-soft text-ink flex flex-col gap-3 border-b-2 border-dashed border-[var(--color-ink)] p-5 md:border-r-2 md:border-b-0">
          <div className="flex flex-row items-baseline gap-x-2 leading-none md:flex-col md:items-start md:gap-x-0">
            <div className="font-display-big text-ink text-[20px] leading-none font-black md:text-[24px]">
              {stubDate.weekday} {stubDate.day}
            </div>
            <div className="font-display-big text-ink text-[20px] leading-none font-black md:mt-1 md:text-[24px]">
              {stubDate.month}
            </div>
          </div>

          {time && <div className="text-ink font-mono text-[14px]">{time}</div>}

          {venue && (
            <div className="text-ink-muted font-mono text-[9.5px] leading-[1.4] tracking-[0.14em] uppercase">
              {venue}
            </div>
          )}
        </div>

        {/* ── Body (right zone) ────────────────────────────────────── */}
        <div className="flex flex-col gap-5 p-5 md:gap-6 md:p-6">
          <div className="text-ink font-mono text-[10px] tracking-[0.18em] uppercase">
            <span aria-hidden="true">{"∗ "}</span>
            {kicker}
          </div>

          {/* The scoreline IS the page's headline, so it owns the <h1> —
              following `<PlayerHero>`'s pattern of wrapping an already-visible
              identity rather than shipping an `sr-only` duplicate beside it
              (#2426 rule 3). The accessible name assembles from the three
              slots: "KCVV Elewijt vs KFC Turnhout" before kickoff,
              "KCVV Elewijt 3 — 1 KFC Turnhout" after it. */}
          {/* `font-normal` because the base `h1` rule is bold and the slots
              inside set their own weight — without it the two club names, which
              carry no explicit weight, would thicken on this one route. */}
          {/* Below `md` the slots stack crest over name: `items-start` keeps
              both slots' top edges level (names wrap up to 3 lines), and the
              score cell is as tall as a crest (`h-10`) so it centres on the
              crest row whatever the names do. */}
          <h1 className="grid grid-cols-[1fr_auto_1fr] items-start gap-3 font-normal md:items-center md:gap-6">
            <TeamSlot
              team={homeTeam}
              align="start"
              stacked
              label={kcvvSide === "home" ? kcvvTeamLabel : undefined}
            />
            <div className="flex items-center justify-center max-md:h-10">
              <ScoreRegion
                status={status}
                homeScore={homeTeam.score}
                awayScore={awayTeam.score}
              />
            </div>
            <TeamSlot
              team={awayTeam}
              align="end"
              stacked
              label={kcvvSide === "away" ? kcvvTeamLabel : undefined}
            />
          </h1>

          <MetaLine parts={metaParts} />
        </div>
      </div>

      {/* ── Corner stamp ─────────────────────────────────────────── */}
      <div className="pointer-events-none absolute -top-3 right-4 z-10 rotate-[2deg]">
        <MatchStatusBadge status={status} />
      </div>
    </TapedCard>
  );
};

/**
 * The match-detail page's hero — state-aware, never auto-hides (#2802
 * review). Dispatches on `match.kind`, already resolved by
 * `matchDetailToHeroRow()`; this component narrows and renders, it never
 * asks `matchRowKind` or `otherClubSide` itself.
 */
export const MatchHero = ({ match, className }: MatchHeroProps) => {
  switch (match.kind) {
    case "reservation":
    case "reduced":
      return <ReservationHero match={match} className={className} />;
    case "match":
      return <FullHero match={match} className={className} />;
    default:
      return assertNever(match);
  }
};
