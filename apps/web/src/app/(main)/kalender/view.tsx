/**
 * The `/kalender` page's markup (#3992, ADR 0003): the hero, the agenda band of
 * upcoming matches (#3430), then the calendar widget. Full-season matches
 * across all KCVV teams + events, with month/week views.
 */
import { PageHero } from "@/components/layout";
import { PageContainer } from "@/components/design-system";
import { PageViewTracker } from "@/components/analytics";
import { JsonLd } from "@/components/seo/JsonLd";
import { CalendarWidget } from "@/components/calendar/calendar-widget";
import { UpcomingMatches } from "@/components/home/upcoming-matches";
import { mapMatchesToUpcomingMatches } from "@/lib/mappers";
import { buildItemListJsonLd } from "@/lib/seo/jsonld";
import { SITE_CONFIG } from "@/lib/constants";
import type { CalendarInitialState } from "./initial-state";
import type { CalendarPageData } from "./loader";
import { buildKalenderItemListEntries } from "./utils";

export const CalendarPageView = ({
  feed,
  teams,
  upcoming,
  initialType,
  initialView,
  initialAbonneer,
  initialIsPhone,
}: CalendarPageData & CalendarInitialState) => {
  const itemListEntries = buildKalenderItemListEntries(
    feed,
    SITE_CONFIG.siteUrl,
  );

  return (
    // Phase 6.D: cream paper field hosts the reskinned paper/ink calendar panel.
    <div className="bg-cream min-h-screen">
      <PageViewTracker eventName="kalender_view" />
      {itemListEntries.length > 0 && (
        <JsonLd data={buildItemListJsonLd(itemListEntries)} />
      )}
      {/* Hero, then the agenda band (its own full-bleed section, #3430), then
          the calendar — two containers again, split around the band, each on
          the one section step (#2571). #2479 rule 3 merged them because two
          containers on the same colour read as a seam; the cream-soft band now
          sits between them. With no upcoming matches at all (the summer
          break) the band renders nothing and the two steps stack — accepted
          for that one gap rather than mirror the band's render rule here. */}
      <PageContainer width="index" className="py-12 sm:py-16">
        <PageHero
          kicker="Kalender"
          headline="Wedstrijdkalender"
          lead="Bekijk alle wedstrijden en activiteiten van KCVV Elewijt."
          image="/images/kalender-matchday.jpg"
        />
      </PageContainer>
      <UpcomingMatches
        matches={mapMatchesToUpcomingMatches(upcoming ?? [])}
        unavailable={upcoming === null}
        surface="kalender"
      />
      <PageContainer width="index" className="py-12 sm:py-16">
        <CalendarWidget
          feed={feed}
          teams={teams}
          initialType={initialType}
          initialView={initialView}
          initialAbonneer={initialAbonneer}
          initialIsPhone={initialIsPhone}
        />
      </PageContainer>
    </div>
  );
};
