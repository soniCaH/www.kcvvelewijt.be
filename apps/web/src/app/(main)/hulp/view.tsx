/**
 * `/hulp` as a plain view of its data (#3995, ADR 0003): the unified KCVV help
 * + wie-is-wie hub (Phase 7, design lock 7o7).
 *
 * Fuses the former `/club/organigram` and `/hulp` into one single-scroll,
 * Hulp-first page on the cream / fanzine vocabulary: a sticky two-door section
 * nav (Hulp / Structuur) + the unified `<HubSearch>`, the jersey-deep-dark
 * `<OrganigramHero>` with the structure index, the `#hulp` finder section, a
 * `<StripedSeam>`, the `#structuur` clubboek section, and a closing
 * `<CtaBand>`. #3525 replaced the department directory and its side panel with
 * the `<ClubBook>`: key-figure cards plus a ledger per pillar, a row unfolding
 * in place.
 */
import { SITE_CONFIG } from "@/lib/constants";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  buildBreadcrumbJsonLd,
  buildFAQPageJsonLd,
  buildSportsClubJsonLd,
} from "@/lib/seo/jsonld";
import { PageViewTracker } from "@/components/analytics/PageViewTracker";
import {
  CtaBand,
  PageContainer,
  SectionHeader,
  StripedSeam,
} from "@/components/design-system";
import {
  ClubBook,
  HubSearchQueryProvider,
  OrganigramHero,
  OrganigramOverview,
  OrganigramSectionNav,
} from "@/components/organigram";
import { HulpFinder } from "@/components/hulp";
import type { HulpPageData } from "./loader";

export const HulpPageView = ({
  members,
  responsibilityPaths,
  youthTeamCard,
  structureIndex,
  faqEntries,
}: HulpPageData) => {
  return (
    // The hub mounts `<HubSearch>` twice — in `<OrganigramHero>` and, once
    // the hero scrolls away, in `<OrganigramSectionNav>`. This provider is
    // the one query and popup state they share, so the copy on screen
    // carries what the visitor typed instead of a stale dropdown floating
    // over the pinned chrome (#3043). Scoped to the page because the two
    // instances sit in different subtrees.
    <HubSearchQueryProvider>
      <PageViewTracker eventName="hub_view" />
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", url: SITE_CONFIG.siteUrl },
          { name: "Hulp", url: `${SITE_CONFIG.siteUrl}/hulp` },
        ])}
      />
      {/* Organization (multi-type SportsClub+Organization) + the hub's FAQ rich
          results from the responsibility paths (#2058). The FAQPage is omitted
          when no path yields a non-empty Q&A, so we never ship empty structured
          data. */}
      <JsonLd data={buildSportsClubJsonLd()} />
      {faqEntries.length > 0 && (
        <JsonLd data={buildFAQPageJsonLd(faqEntries)} />
      )}

      <OrganigramSectionNav
        members={members}
        responsibilityPaths={responsibilityPaths}
        youthTeamCard={youthTeamCard}
      />
      {/* Top under the sticky nav + hero keeps the plain step (an opening,
            #3306); the bottom sits above the `<CtaBand>` seam, so it gives one
            step back. The in-column seam below keeps its own `my-*` margin. */}
      <PageContainer width="index" className="pt-12 pb-10 sm:pt-16 sm:pb-14">
        <OrganigramHero
          members={members}
          responsibilityPaths={responsibilityPaths}
          structureIndex={structureIndex}
          youthTeamCard={youthTeamCard}
        />

        {/* ① Hulp-first — the responsibility finder (#2056). */}
        <section
          id="hulp"
          aria-label="Hulp"
          tabIndex={-1}
          className="mt-12 focus:outline-none sm:mt-16"
        >
          <SectionHeader
            title="Veelgestelde vragen"
            size="display-md"
            emphasis={{ text: "vragen" }}
          />
          <p className="text-ink text-body-md max-w-[var(--container-prose)]">
            Kies je rol of een categorie en blader door de antwoorden — elk
            antwoord geeft je de stappen én de juiste contactpersoon. Of zoek
            hierboven op een naam, functie of vraag.
          </p>

          {/* Prerendered with the page: the finder keeps its facets in the
                URL without `useSearchParams()`, so it ships in the HTML instead
                of a placeholder that the hydrated finder would push ~1900px
                down the page. */}
          <div className="mt-8">
            <HulpFinder responsibilityPaths={responsibilityPaths} />
          </div>
        </section>

        <div className="my-10 sm:my-12">
          <StripedSeam colorPair="ink-cream" height="md" />
        </div>

        {/* ② Structuur — the clubboek + verkenner (#2053–#2055, #3525). */}
        <section
          id="structuur"
          aria-label="Structuur"
          tabIndex={-1}
          className="pb-4 focus:outline-none"
        >
          <SectionHeader
            kicker={[{ label: "De structuur" }]}
            title="Het organigram — wie-is-wie"
            size="display-md"
            emphasis={{ text: "wie-is-wie" }}
          />
          <p className="text-ink text-body-md max-w-[var(--container-prose)]">
            Wie doet wat bij de club: de mensen die je het vaakst nodig hebt
            bovenaan, daarna alle functies per pijler.
          </p>

          <div className="mt-8">
            <ClubBook
              nodes={members}
              responsibilityPaths={responsibilityPaths}
            />
          </div>

          {/* Volledig organigram — demoted behind a quiet disclosure (7o9 · 2):
                the clubboek leads; the full chart (+ its spotlight verkenner) is
                one deliberate click away. */}
          <div className="mt-10">
            <OrganigramOverview nodes={members} collapsible />
          </div>
        </section>
      </PageContainer>

      {/* Full-width: a sibling of the max-w content div, not inside it. */}
      <CtaBand
        ariaLabel="Contacteer de club"
        heading="Niemand gevonden?"
        emphasis={{ text: "gevonden", tone: "warm" }}
        lead="Vind je niet meteen de juiste persoon? Stuur ons een bericht — we helpen je verder."
        buttonLabel="Contacteer de club →"
        href="/club/contact"
      />
    </HubSearchQueryProvider>
  );
};
