/**
 * The opponent page as a plain view of its data (#3989, ADR 0003): one
 * self-contained section per flagship senior squad (A, then B) against a
 * specific opponent club, its own W/D/L summary and its own season-grouped
 * match list, on the retro-terrace system (#2141). Never one blended record:
 * #2463 removed the page's `reduce` across squads, which had been folding
 * Reserven's matches into the A-team's tally under a wrong "A-Ploeg" caption.
 *
 * Design lock: docs/design/mockups/phase-10-tegenstander/10t4-locked.html
 */

import { SITE_CONFIG } from "@/lib/constants";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import {
  Crest,
  EmptyState,
  PageContainer,
  SectionHeader,
  StripedSeam,
} from "@/components/design-system";
import { PageHero } from "@/components/layout";
import { TeamAgendaRow } from "@/components/team";
import type { Match } from "@kcvv/api-contract";
import { transformMatchToSchedule } from "@/lib/utils/match-schedule";
import { getResultColor } from "@/lib/utils/match-display";
import { groupBySeason } from "@/lib/utils/season";
import { OpponentSummaryCard } from "./OpponentSummaryCard";
import {
  matchCountLabel,
  opponentHistoryDescription,
  type OpponentPageData,
  type SquadOpponentSection,
} from "./opponent-data";

/**
 * KCVV-perspective result of a single match. Finished matches only — the locked
 * status vocabulary from #2117 (scheduled/postponed/… never count toward a
 * tally). Mirrors the BFF summary computation so per-season tallies sum to the
 * hero card totals.
 */
const getMatchOutcome = (match: Match): "win" | "draw" | "loss" | null => {
  if (match.status !== "finished" || match.is_home == null) return null;
  const homeScore = match.home_team.score;
  const awayScore = match.away_team.score;
  if (homeScore == null || awayScore == null) return null;
  return getResultColor(homeScore, awayScore, match.is_home);
};

/** Per-season tally caption, e.g. `"2W · 1G"` or `"1 gepland"`. */
const seasonTally = (matches: readonly Match[]): string => {
  const outcomes = matches.map(getMatchOutcome);
  const wins = outcomes.filter((o) => o === "win").length;
  const draws = outcomes.filter((o) => o === "draw").length;
  const losses = outcomes.filter((o) => o === "loss").length;
  const scheduled = matches.filter(
    (m, i) => outcomes[i] === null && m.status === "scheduled",
  ).length;
  const parts: string[] = [];
  if (wins) parts.push(`${wins}W`);
  if (draws) parts.push(`${draws}G`);
  if (losses) parts.push(`${losses}V`);
  if (scheduled) parts.push(`${scheduled} gepland`);
  return parts.join(" · ");
};

/**
 * Warm mono band that opens each season group. Set in the `label-sm` step
 * (#2418 drain): the chip keeps its 24px height through `py-1.75`, since the
 * step's line-height is 1 where the old literal inherited the body's.
 */
const SeasonBand = ({ label, tally }: { label: string; tally: string }) => {
  return (
    <div className="mb-2.5 flex items-center gap-2.5">
      <span className="border-ink bg-warm text-ink text-label-sm border-2 px-2.5 py-1.75 font-mono font-bold uppercase">
        {label}
      </span>
      {/* Raw dotted rule rather than <DottedDivider>: the divider hardcodes
          role="separator" + full width and takes no flex-grow, which doesn't
          fit this decorative chip · rule · tally row. */}
      <span
        aria-hidden="true"
        className="border-ink h-0 flex-1 border-t-2 border-dotted"
      />
      {tally ? (
        <span className="text-ink-muted text-label-sm font-mono uppercase">
          {tally}
        </span>
      ) : null}
    </div>
  );
};

/**
 * One flagship senior squad's self-contained section — its own `h2` heading
 * (the canonical display name), its own unreduced `<OpponentSummaryCard>`,
 * its own `"N wedstrijden"` count and its own season-grouped match list.
 * Rendered once per entry in `OpponentPageData["sections"]` — A first, then
 * B, the order `selectSeniorTeams` already guarantees (#2463).
 *
 * A squad section is only ever built from a non-empty `matches` array
 * (`buildOpponentPageData` drops any squad with none), so `groupBySeason`
 * below always yields at least one group — there is no "no matches yet"
 * branch to render inside a section, unlike the route-level `notFound()`
 * case above it, which still covers "no squad has any history at all".
 *
 * The wrapping `<section>` is this squad's only landmark — labelled with its
 * own `squadLabel`, so two squads on one page never share an accessible
 * name. Each season group below is a plain `<div>`, not a nested landmark:
 * the previous single-section page gave every season group its own
 * `<section aria-label={seasonLabel}>`, which would collide once the same
 * season appears under both squads.
 */
const SquadHistorySection = ({
  section,
  className,
}: {
  section: SquadOpponentSection;
  className?: string;
}) => {
  const seasons = groupBySeason(section.matches, (m) => m.date);
  const countLabel = matchCountLabel(section.matches.length);

  return (
    <section aria-label={section.squadLabel} className={className}>
      <SectionHeader title={section.squadLabel} size="display-sm" />

      <OpponentSummaryCard
        summary={section.summary}
        testId={`opponent-summary-${section.teamPsdId}`}
      />

      <div className="mt-8 mb-5">
        <StripedSeam height="sm" />
      </div>

      {/* level=3, not 2: the squad heading directly above already opens
          this section (#2463) — a second consecutive h2 would be a
          collision, not a new section (the same #2562 rule the former
          page-wide empty state honoured). */}
      <SectionHeader
        title={countLabel}
        size="display-sm"
        as="h3"
        emphasis={{ text: ".", tone: "warm" }}
      />

      {seasons.map((group) => (
        <div key={group.season.key} className="mt-5 first:mt-0">
          <SeasonBand
            // The helper returns the bare `’25/’26`; this band is the one
            // surface with room for the word, so it supplies it (#2546).
            label={`Seizoen ${group.season.label}`}
            tally={seasonTally(group.items)}
          />
          <div className="flex flex-col gap-2.5">
            {group.items.map((match) => (
              // No captionLabel: every row in this section already belongs
              // to `section.squadLabel` — repeating it per row would print
              // the BFF's "A-Ploeg" beside this squad's own "A-ploeg", two
              // casings of one name on one page (#2463).
              <TeamAgendaRow
                key={match.id}
                match={transformMatchToSchedule(match)}
                upcomingLabel="Gepland"
              />
            ))}
          </div>
        </div>
      ))}
    </section>
  );
};

export const OpponentPageView = ({
  clubId,
  opponentName,
  opponentLogo,
  sections,
  squadOrder,
}: OpponentPageData & { clubId: number }) => {
  const pageUrl = `${SITE_CONFIG.siteUrl}/tegenstander/${clubId}`;

  return (
    <div className="bg-cream-deep flex-1">
      {/* This was the one detail route with no breadcrumb trail at all
          (#2428) — everything else already shipped one as JSON-LD before
          this ticket's up-link could reuse it. */}
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", url: SITE_CONFIG.siteUrl },
          { name: "Kalender", url: `${SITE_CONFIG.siteUrl}/kalender` },
          { name: opponentName, url: pageUrl },
        ])}
      />
      {/* Matches the skeleton's offset exactly (#2877) — the chip does not
          move when the page resolves. */}
      <PageContainer className="pb-8">
        <PageHero
          kicker="Onderlinge geschiedenis"
          headline={opponentName}
          lead={opponentHistoryDescription(opponentName)}
          adornment={
            <Crest
              name={opponentName}
              logo={opponentLogo}
              size={64}
              className="border-ink bg-cream-soft shadow-paper-sm rounded-full border-2"
            />
          }
          upLink={{ href: "/kalender", label: "Kalender" }}
        />

        {squadOrder.map((squadLabel, index) => {
          const className = index === 0 ? "mt-7" : "mt-12";
          const section = sections.find((s) => s.squadLabel === squadLabel);
          return section ? (
            <SquadHistorySection
              key={squadLabel}
              section={section}
              className={className}
            />
          ) : (
            <section
              key={squadLabel}
              aria-label={squadLabel}
              className={className}
            >
              <SectionHeader title={squadLabel} size="display-sm" />
              <EmptyState
                tier="slot"
                reason="unavailable"
                emphasis={{ text: "even niet beschikbaar" }}
              >
                {`De wedstrijden van de ${squadLabel} tegen ${opponentName} zijn even niet beschikbaar. Probeer het later opnieuw.`}
              </EmptyState>
            </section>
          );
        })}
      </PageContainer>
    </div>
  );
};
