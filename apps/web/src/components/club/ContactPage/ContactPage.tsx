"use client";

// Renders plain Phosphor-Fill icons (`@/lib/icons.redesign`) directly. Phosphor
// pulls `createContext` (IconContext) at module load, which breaks `next build`
// when evaluated in the server graph — so this presentational page component is
// a client boundary. Data fetching stays in the server route (page.tsx), which
// passes the serializable `keyContacts` down as props.

/**
 * ContactPage — `/club/contact` on the retro-terrace-fanzine system
 * (design contract 10k1, owner-approved 2026-06-15).
 *
 *   <PageHero> (up-link "‹ De club" above it, no kicker, warm "." headline; #2570)
 *     → <StripedSeam>
 *     → Clubgegevens (paper card: address · e-mail · cross-links) + <MapEmbed>
 *     → "Contacteer ons." — one merged grid of paper cards: dynamic
 *       `keyContacts` + static `CONTACT_CATEGORIES`, deduped on e-mail
 *       (a key contact covering an address drops the matching category).
 *     → "Kom naar ons." — Parking · Inkom (prices table, quiet skin) ·
 *       Kantine · Toegankelijkheid.
 *
 * Replaces the legacy gradient-hero + Lucide + green-icon-box composition.
 * Icons are plain Phosphor Fill (jersey-deep, no box) via `@/lib/icons.redesign`.
 */

import Link from "next/link";
import { LinkPendingDots } from "@/components/design-system/LinkPendingDots";
import {
  ArrowRight,
  Car,
  Coffee,
  Envelope,
  MapPin,
  Ticket,
  Wheelchair,
} from "@/lib/icons.redesign";
import {
  EditorialHeading,
  ExternalMark,
  PageContainer,
  SectionHeader,
  StripedSeam,
  TapedCard,
} from "@/components/design-system";
import { PageHero } from "@/components/layout";
import { HtmlTableView } from "@/components/article/blocks/HtmlTableBlock/HtmlTableView";
import { MapEmbed } from "./MapEmbed";
import type { KeyContactVM } from "@/lib/repositories/staff.repository";
import { CONTACT_HEADLINE, CONTACT_LEAD } from "./contact-copy";

interface ContactPageProps {
  keyContacts?: KeyContactVM[];
  /**
   * The hero's up-link. The route's view names it, next to the breadcrumb
   * trail it has to match (rule 9 of `cross-page-consistency.test.ts`).
   */
  upLink: { href: string; label: string };
}

interface ContactCategory {
  label: string;
  email: string;
  description: string;
}

const CONTACT_CATEGORIES: ContactCategory[] = [
  {
    label: "Algemene vragen",
    email: "info@kcvvelewijt.be",
    description: "Algemene informatie over de club",
  },
  {
    label: "Jeugdwerking",
    email: "jeugd@kcvvelewijt.be",
    description: "Inschrijvingen, stages en jeugdactiviteiten",
  },
  {
    label: "Sponsoring",
    email: "sponsoring@kcvvelewijt.be",
    description: "Partnerschappen en sponsormogelijkheden",
  },
  {
    label: "Webmaster",
    email: "kevin@kcvvelewijt.be",
    description: "Technische vragen over de website",
  },
];

/** Inkom prices rendered through the `<HtmlTableView>` idiom — the quiet
 *  skin (#2582), same register as `<StandingsTable>`. Never overflows at
 *  this 2×3 size, so it borrows the skin and none of the overflow/anchor
 *  machinery (#2476 rule 1 — correct reuse, not a defect). A static
 *  literal of plain table tags, so it skips `sanitize-html` — which would
 *  otherwise ship to the browser through this client component (#3480). */
const PRICES_TABLE_HTML = `<table>
  <thead><tr><th>Wedstrijd</th><th>Prijs</th></tr></thead>
  <tbody>
    <tr><td>Jeugd</td><td>€3</td></tr>
    <tr><td>B-ploeg</td><td>€5</td></tr>
    <tr><td>A-ploeg</td><td>€10</td></tr>
  </tbody>
</table>`;

/** A unified contact-grid card — a dynamic key contact OR a static category,
 *  normalised so both render with one mono tag, an optional title/body, and a
 *  mailto link. */
interface ContactGridCard {
  key: string;
  tag: string;
  name?: string;
  description?: string;
  email: string;
}

// Shared chrome -------------------------------------------------------------

const MONO_TAG =
  "text-jersey-deep font-mono text-[10px] font-semibold tracking-[0.12em] uppercase";
const ICON_TITLE = "text-ink text-[1.05rem] font-bold";
// Shared by the mailto links AND the "Routebeschrijving" map link. An
// action link (opening a mail client or Google Maps) is not going
// elsewhere on the site, so it takes no arrow-CTA treatment — it is
// lowercase body type, which is what lets the highlighter marker
// (`.prose-link`) bind (#2474 rule 4). The mailto links keep their own
// Envelope icon, kept as-is; the Maps link hands the visitor to a third
// party, so it carries `<ExternalMark>` instead of the bare `ArrowRight`
// it used to (#2547 rule 2 amends #2474 rule 4). Each icon is
// spaced with its own margin, not a flex gap: `.prose-link`'s marker relies
// on `box-decoration-break: clone`
// to repaint per line fragment on a wrapped link (the `break-all` mailtos
// below can wrap), which only works on a normal inline box. `inline-flex`
// makes the anchor atomic — it never fragments, so a wrapped address would
// only ever get a marker under its last line. `font-semibold` is dropped
// too: `.prose-link` is deliberately unlayered (globals.css) so it beats
// the typography plugin, which also means it beats any `@layer utilities`
// class on the same property — a font-weight utility here never applied.
// The top margin lives on a block wrapper at each call site, never here:
// vertical margins do not apply to a non-replaced inline box, so `mt-2` on
// this anchor silently did nothing once it stopped being `inline-flex`.
const INLINE_LINK = "prose-link text-sm";
const CARD_BODY = "text-ink text-[0.95rem] leading-relaxed";
const CROSS_LINK =
  "group border-ink bg-cream-soft hover:bg-cream-deep relative flex items-center justify-between gap-3 border p-3 transition-colors";

/** A boxed cross-link row in the Clubgegevens card (hulpvinder, organigram). */
const CrossLink = ({
  href,
  title,
  sub,
}: {
  href: string;
  title: string;
  sub: string;
}) => {
  return (
    <Link href={href} className={CROSS_LINK}>
      <span>
        <span className="text-ink block text-[0.9rem] font-bold">{title}</span>
        <span className="text-ink mt-0.5 block text-[0.8rem]">{sub}</span>
      </span>
      <ArrowRight
        size={16}
        className="text-jersey-deep shrink-0 transition-transform group-hover:translate-x-0.5"
        aria-hidden
      />
      <LinkPendingDots placement="corner" />
    </Link>
  );
};

// ---------------------------------------------------------------------------

export const ContactPage = ({ keyContacts, upLink }: ContactPageProps) => {
  const keyContactCards: ContactGridCard[] = (keyContacts ?? []).map(
    (contact, index) => ({
      key: `kc-${contact.email}-${index}`,
      tag: contact.role,
      name: contact.name,
      email: contact.email,
    }),
  );

  // A key contact already exposing an address makes the matching static
  // category redundant (e.g. the Jeugdvoorzitter covers jeugd@ → drop the
  // "Jeugdwerking" bucket). Dedupe on a case-insensitive e-mail match.
  const coveredEmails = new Set(
    keyContactCards.map((card) => card.email.toLowerCase()),
  );
  const categoryCards: ContactGridCard[] = CONTACT_CATEGORIES.filter(
    (category) => !coveredEmails.has(category.email.toLowerCase()),
  ).map((category) => ({
    key: `cat-${category.email}`,
    tag: category.label,
    description: category.description,
    email: category.email,
  }));

  const contactCards = [...keyContactCards, ...categoryCards];

  return (
    <div className="bg-cream min-h-screen">
      {/* Hero — no kicker: the up-link above already names the parent
          ("‹ De club"), so a "Club" kicker on the same line would say it
          twice (#2442 rule 6). */}
      <PageContainer className="pb-12">
        <PageHero
          headline={CONTACT_HEADLINE}
          lead={CONTACT_LEAD}
          upLink={upLink}
        />
      </PageContainer>

      <StripedSeam colorPair="ink-cream" height="md" />

      {/* Clubgegevens + map */}
      <PageContainer className="pt-12 pb-10 sm:pt-16 sm:pb-14">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <TapedCard bg="cream" shadow="sm" padding="lg">
            <EditorialHeading
              level={2}
              size="display-md"
              emphasis={{ text: ".", tone: "warm" }}
            >
              Clubgegevens
            </EditorialHeading>

            <div className="mt-6 space-y-6">
              {/* Address */}
              <div>
                <div className="flex items-center gap-2.5">
                  <MapPin
                    size={22}
                    className="text-jersey-deep shrink-0"
                    aria-hidden
                  />
                  <span className={ICON_TITLE}>Adres</span>
                </div>
                <div className="mt-2">
                  <p className={CARD_BODY}>Driesstraat 32</p>
                  <p className={CARD_BODY}>1982 Elewijt (Zemst)</p>
                </div>
                <div className="mt-2">
                  <a
                    href="https://maps.google.com/?q=Driesstraat+32,+1982+Elewijt"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={INLINE_LINK}
                  >
                    Routebeschrijving
                    <ExternalMark />
                  </a>
                </div>
              </div>

              {/* E-mail */}
              <div>
                <div className="flex items-center gap-2.5">
                  <Envelope
                    size={22}
                    className="text-jersey-deep shrink-0"
                    aria-hidden
                  />
                  <span className={ICON_TITLE}>E-mail</span>
                </div>
                <div className="mt-2">
                  <a
                    href="mailto:info@kcvvelewijt.be"
                    className={`${INLINE_LINK} break-all`}
                  >
                    info@kcvvelewijt.be
                  </a>
                </div>
              </div>

              {/* Cross-links */}
              <div className="space-y-2.5">
                <CrossLink
                  href="/hulp"
                  title="Weet je niet wie je moet contacteren?"
                  sub="Gebruik onze hulpvinder"
                />
                <CrossLink
                  href="/hulp#structuur"
                  title="Bekijk het volledige organigram"
                  sub="Alle bestuursleden en contactgegevens"
                />
              </div>
            </div>
          </TapedCard>

          {/* OpenStreetMap, no consent needed — paper-framed */}
          <MapEmbed />
        </div>
      </PageContainer>

      <StripedSeam colorPair="ink-cream" height="md" />

      {/* Contacteer ons — merged + deduped grid */}
      <PageContainer className="py-10 sm:py-14">
        <SectionHeader
          title="Contacteer ons"
          size="display-md"
          emphasis={{ text: ".", tone: "warm" }}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {contactCards.map((card) => (
            <TapedCard key={card.key} bg="cream" shadow="sm" padding="md">
              <p className={MONO_TAG}>{card.tag}</p>
              {card.name ? (
                <p className="text-ink mt-1 font-bold">{card.name}</p>
              ) : null}
              {card.description ? (
                <p className="text-ink mt-1 text-sm leading-relaxed">
                  {card.description}
                </p>
              ) : null}
              <div className="mt-2">
                <a
                  href={`mailto:${card.email}`}
                  className={`${INLINE_LINK} break-all`}
                >
                  <Envelope
                    size={16}
                    className="mr-1.5 align-middle"
                    aria-hidden
                  />
                  {card.email}
                </a>
              </div>
            </TapedCard>
          ))}
        </div>
      </PageContainer>

      <StripedSeam colorPair="ink-cream" height="md" />

      {/* Kom naar ons — venue & matchday info */}
      <PageContainer className="pt-10 pb-12 sm:pt-14 sm:pb-16">
        <SectionHeader
          title="Kom naar ons"
          size="display-md"
          emphasis={{ text: ".", tone: "warm" }}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Parking */}
          <TapedCard bg="cream" shadow="sm" padding="md">
            <div className="flex items-center gap-2.5">
              <Car
                size={22}
                className="text-jersey-deep shrink-0"
                aria-hidden
              />
              <span className={ICON_TITLE}>Parking</span>
            </div>
            <p className={`mt-3 ${CARD_BODY}`}>
              Parkeren kan aan het voetbalveld en rondom het Van Innis
              sportpark. Je parkeert er samen met de hondenschool, het
              jeugdhuis, de curling en de judozaal.
            </p>
            <p className={`mt-2 ${CARD_BODY}`}>
              Parkeer niet op gele lijnen, op private plaatsen of in opritten.
            </p>
          </TapedCard>

          {/* Inkom */}
          <TapedCard bg="cream" shadow="sm" padding="md">
            <div className="flex items-center gap-2.5">
              <Ticket
                size={22}
                className="text-jersey-deep shrink-0"
                aria-hidden
              />
              <span className={ICON_TITLE}>Inkom</span>
            </div>
            {/* `mt-3!`/`mb-0!` override HtmlTableView's default `my-6` so the
                prices table sits tight under the header inside the card. */}
            <HtmlTableView
              trustedHtml={PRICES_TABLE_HTML}
              className="mt-3! mb-0!"
            />
          </TapedCard>

          {/* Kantine */}
          <TapedCard bg="cream" shadow="sm" padding="md">
            <div className="flex items-center gap-2.5">
              <Coffee
                size={22}
                className="text-jersey-deep shrink-0"
                aria-hidden
              />
              <span className={ICON_TITLE}>Kantine</span>
            </div>
            <p className={`mt-3 ${CARD_BODY}`}>
              De kantine is open op trainingsdagen:
            </p>
            <ul className={`mt-1 list-disc space-y-1 pl-5 ${CARD_BODY}`}>
              <li>Woensdag &amp; vrijdag: 17u45 – 21u00</li>
              <li>Donderdag: 20u00 – 22u00</li>
            </ul>
            <p className={`mt-2 ${CARD_BODY}`}>
              Op thuiswedstrijddagen open, zonder vaste uren.
            </p>
            <p className={`mt-2 ${CARD_BODY}`}>
              Betalen kan met kaart (geen Mastercard of kredietkaarten), met de
              KNIP-app of cash.
            </p>
          </TapedCard>

          {/* Toegankelijkheid */}
          <TapedCard bg="cream" shadow="sm" padding="md">
            <div className="flex items-center gap-2.5">
              <Wheelchair
                size={22}
                className="text-jersey-deep shrink-0"
                aria-hidden
              />
              <span className={ICON_TITLE}>Toegankelijkheid</span>
            </div>
            <p className={`mt-3 ${CARD_BODY}`}>
              Het sportpark is toegankelijk voor rolstoelgebruikers. Er zijn 2
              voorbehouden parkeerplaatsen beschikbaar.
            </p>
          </TapedCard>
        </div>
      </PageContainer>
    </div>
  );
};
