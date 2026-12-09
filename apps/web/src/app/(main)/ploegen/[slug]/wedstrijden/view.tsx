/**
 * The team's fixture list as a plain view of its data (#3990, ADR 0003): the
 * breadcrumb and SportsTeam JSON-LD, then the matches grouped by month, the next
 * one highlighted.
 */
import { toMatchDisplayZone } from "@/lib/utils/dates";
import { SITE_CONFIG } from "@/lib/constants";
import { EmptyState, PageContainer } from "@/components/design-system";
import { PageHero } from "@/components/layout";
import { TeamAgendaRow, findNextMatch } from "@/components/team";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbJsonLd, buildSportsTeamJsonLd } from "@/lib/seo/jsonld";
import { pendingEmptyBody } from "@/lib/utils/empty-state-copy";
import type { ScheduleRow } from "@/lib/utils/match-schedule.types";
import { AgendaScrollToNext } from "./AgendaScrollToNext";
import type { TeamMatchesPageData } from "./loader";

interface MonthGroup {
  label: string;
  monthName: string;
  yearSuffix: string;
  matches: ScheduleRow[];
}

const groupByMonth = (matches: ScheduleRow[]): MonthGroup[] => {
  const sorted = [...matches].sort(
    (a, b) => a.date.getTime() - b.date.getTime(),
  );
  const grouped = new Map<string, MonthGroup>();

  for (const m of sorted) {
    const dt = toMatchDisplayZone(m.date);
    const key = dt.toFormat("yyyy-MM");
    if (!grouped.has(key)) {
      const monthName =
        dt.toFormat("LLLL").charAt(0).toUpperCase() +
        dt.toFormat("LLLL").slice(1);
      const yearSuffix = `'${dt.toFormat("yy")}`;
      grouped.set(key, {
        label: `${monthName} ${yearSuffix}.`,
        monthName,
        yearSuffix,
        matches: [],
      });
    }
    grouped.get(key)!.matches.push(m);
  }

  return Array.from(grouped.values());
};

export const TeamMatchesPageView = ({
  team,
  psdTeamId,
  matches,
  now,
}: TeamMatchesPageData) => {
  const slug = team.slug;
  const displayName = team.displayName;
  const pageUrl = `${SITE_CONFIG.siteUrl}/ploegen/${slug}/wedstrijden`;
  const monthGroups = groupByMonth(matches);
  const nextMatch = findNextMatch(matches, now);

  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", url: SITE_CONFIG.siteUrl },
          { name: "Ploegen", url: `${SITE_CONFIG.siteUrl}/ploegen` },
          {
            name: displayName,
            url: `${SITE_CONFIG.siteUrl}/ploegen/${slug}`,
          },
          { name: "Wedstrijden", url: pageUrl },
        ])}
      />
      <JsonLd data={buildSportsTeamJsonLd({ name: team.name, url: pageUrl })} />

      <AgendaScrollToNext nextMatchId={nextMatch?.id ?? null} />

      <PageContainer className="pb-12 lg:pb-16">
        {/* No kicker: the up-link `<PageHero>` renders above itself already
            names the parent team, so a second `{displayName}` label would
            say it twice (#2442 rule 6 — this is the route's own
            originally-named instance, the inert `<p>{team.name}</p>` that
            predated the current PageHero composition). */}
        <PageHero
          register="minimal"
          headline="Wedstrijden"
          upLink={{ href: `/ploegen/${slug}`, label: displayName }}
        />

        {matches.length === 0 ? (
          // "Nog geen", not "Geen": fixtures still arrive mid-season once the
          // federation releases the calendar (#2427).
          <EmptyState tier="surface" heading="Nog geen wedstrijden gepland">
            {pendingEmptyBody(
              "de kalender is vrijgegeven",
              "de wedstrijden",
              true,
            )}
          </EmptyState>
        ) : (
          <div className="flex flex-col gap-10">
            {monthGroups.map((group) => (
              <section key={group.label} aria-label={group.label}>
                {/* Newspaper month heading — display-big, no rule beneath.
                    `text-display-xl` now carries its own -0.035em tracking
                    (D14/Y8, #2617); the hand-applied `tracking-tight` this
                    replaced was a duplicate of the ramp's own step. The year
                    is Freight Display italic: Freight Big has no 900 italic
                    (DESIGN.md, The Missing Italic Rule; #4077). */}
                <h2 className="font-display-big text-ink text-display-xl mb-4 font-black">
                  {group.monthName}{" "}
                  <em className="font-display text-jersey-deep italic">
                    {group.yearSuffix}
                  </em>
                  .
                </h2>

                <div className="flex flex-col gap-2">
                  {group.matches.map((m) => (
                    <div
                      key={m.id}
                      data-match-id={m.id}
                      data-testid={
                        nextMatch?.id === m.id
                          ? "wedstrijden-next-match"
                          : undefined
                      }
                    >
                      <TeamAgendaRow
                        match={m}
                        kcvvTeamId={psdTeamId ?? undefined}
                        featured={nextMatch?.id === m.id}
                        // One green row inside a month list headed only by
                        // "September '26" — unlike `<TeamMatchesSection>`, this
                        // page has no "Eerstvolgende" heading to say what the
                        // colour means, so the row says it (#2404).
                        //
                        // Only the featured row needs the *slot* word: the rest
                        // sit in date order with scorelines, so "Uitslag" on
                        // each would be noise. Their outcome is a separate
                        // claim and the row names it on its own — the win/loss
                        // tint is not gated by this prop.
                        kind={nextMatch?.id === m.id ? "fixture" : undefined}
                      />
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </PageContainer>
    </>
  );
};
