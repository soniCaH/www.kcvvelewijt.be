/**
 * Privacy Policy Page
 *
 * GDPR-compliant privacy policy for KCVV Elewijt. A legal / text page, so it
 * opens on the shared opening's quiet register (`<PageHero register="minimal">`,
 * #2426) — the treatment this page hand-rolled and documented as "cream-minimal
 * — no hero band" before the register existed. It introduces a single cream/ink
 * prose column with a `<DottedDivider>` between H2 sections.
 */

import Link from "next/link";
import { LinkPendingDots } from "@/components/design-system/LinkPendingDots";
import { buildPageMetadata } from "@/lib/seo/page-metadata";
import {
  DottedDivider,
  ExternalMark,
  PageContainer,
} from "@/components/design-system";
import { PageHero } from "@/components/layout/PageHero";

/**
 * Last updated date for the privacy policy.
 * NOTE: Maintainers must update this constant whenever the privacy policy content changes.
 */
const LAST_UPDATED = "december 2026";

export const metadata = buildPageMetadata({
  title: "Privacyverklaring",
  description:
    "Privacyverklaring en cookiebeleid van KCVV Elewijt. Lees hoe we omgaan met jouw persoonsgegevens conform de GDPR wetgeving.",
  path: "/privacy",
  ogTitle: "Privacyverklaring - KCVV Elewijt",
  ogDescription:
    "Privacyverklaring en cookiebeleid van KCVV Elewijt conform GDPR",
  keywords: [
    "privacy",
    "privacyverklaring",
    "AVG",
    "GDPR",
    "persoonsgegevens",
    "cookies",
    "KCVV Elewijt",
  ],
});

/**
 * Cream/ink prose styling for the legal copy. Replaces the legacy
 * typography-plugin prose treatment with design-system tokens only: H2s in
 * Freight Display 700, body in Archivo (ink), links jersey-deep, dotted
 * section rules spaced via the `[role=separator]` child selector.
 */
const proseClasses = [
  "text-ink",
  "[&_[role=separator]]:my-7",
  "[&_h2]:mt-0 [&_h2]:mb-2.5 [&_h2]:font-display [&_h2]:font-bold [&_h2]:text-ink",
  "[&_h2]:text-display-sm",
  "[&_p]:mt-3 [&_p]:text-body-md",
  "[&_ul]:mt-3 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5",
  "[&_li]:text-body-md",
  "[&_strong]:font-semibold",
].join(" ");

const PrivacyPage = () => {
  return (
    <div className="bg-cream py-12 sm:py-16">
      <PageContainer width="prose">
        <PageHero
          register="minimal"
          kicker="Juridisch"
          headline="Privacyverklaring"
          accent="verklaring"
          lead="KCVV Elewijt, gevestigd aan Driesstraat 32, 1982 Elewijt, respecteert je privacy en behandelt je persoonsgegevens vertrouwelijk. Deze privacyverklaring legt uit welke gegevens we verzamelen, waarom we dat doen en welke rechten je hebt."
        >
          <p className="text-ink-muted text-mono-sm mt-4 font-mono">
            Laatst bijgewerkt · {LAST_UPDATED}
          </p>
        </PageHero>

        <div className={proseClasses}>
          <DottedDivider color="paper-edge" />
          <h2>Contactgegevens</h2>
          <p>
            <strong>Verantwoordelijke:</strong> KCVV Elewijt vzw
            <br />
            <strong>Adres:</strong> Driesstraat 32, 1982 Elewijt
            <br />
            <strong>E-mail:</strong>{" "}
            <a href="mailto:info@kcvvelewijt.be" className="prose-link">
              info@kcvvelewijt.be
            </a>
            <br />
            <strong>E-mail (webmaster):</strong>{" "}
            <a href="mailto:kevin@kcvvelewijt.be" className="prose-link">
              kevin@kcvvelewijt.be
            </a>
          </p>

          <DottedDivider color="paper-edge" />
          <h2>Welke gegevens verzamelen we?</h2>
          <p>
            We verzamelen alleen gegevens die noodzakelijk zijn voor het
            functioneren van onze club en onze website:
          </p>
          <ul>
            <li>
              <strong>Leden en spelers:</strong> Naam, adres, geboortedatum,
              contactgegevens. Het medisch attest van geschiktheid bekijken we
              bij de eerste training, maar we houden er geen kopie van. Een
              medische aandoening waar de trainer rekening mee moet houden,
              zoals astma of een allergie, kennen we alleen als je ze zelf per
              e-mail aan ons meldt. Voor een kind jonger dan 13 jaar doet een
              ouder of voogd dat
            </li>
            <li>
              <strong>Website bezoekers:</strong> Technische gegevens zoals
              IP-adres, browsertype, bezochte pagina&apos;s (via cookies)
            </li>
            <li>
              <strong>Contactformulieren:</strong> Naam, e-mailadres en bericht
              wanneer je contact opneemt
            </li>
            <li>
              <strong>Foto&apos;s en video&apos;s:</strong> Beeldmateriaal
              gemaakt tijdens wedstrijden en evenementen (alleen met
              toestemming)
            </li>
            <li>
              <strong>Sportongevallen:</strong> Het aangifteformulier met het
              medisch getuigschrift, brieven en kwijtingen van de KBVB, medische
              voorschriften en facturen (ook voor kinesitherapie), het overzicht
              van je ziekenfonds en je rekeningnummer (IBAN) om de terugbetaling
              door te storten
            </li>
          </ul>

          <DottedDivider color="paper-edge" />
          <h2>Interesseformulier (Word lid)</h2>
          <p>
            Wanneer je je interesse doorgeeft via{" "}
            <Link href="/club/word-lid" className="prose-link">
              /club/word-lid
              <LinkPendingDots />
            </Link>
            , verwerken we enkel de gegevens die nodig zijn om je aanvraag op te
            volgen:
          </p>
          <ul>
            <li>Voornaam en achternaam</li>
            <li>Geboortedatum (om te bepalen of je minderjarig bent)</li>
            <li>Geslacht (optioneel)</li>
            <li>Gemeente (optioneel)</li>
            <li>E-mailadres</li>
            <li>Vorige club (optioneel)</li>
            <li>Opmerking (optioneel)</li>
            <li>
              E-mailadres van een ouder/voogd (enkel bij minderjarigen, samen
              met hun toestemming)
            </li>
          </ul>
          <p>
            We vragen géén telefoonnummer, volledig adres, rijksregisternummer,
            nationaliteit of school via dit formulier. De ingediende aanvragen
            worden bewaard tot maximaal 1 jaar na de laatste opvolging, tenzij
            ze leiden tot een effectief lidmaatschap — dan geldt de
            bewaartermijn voor leden hieronder.
          </p>

          <DottedDivider color="paper-edge" />
          <h2>Waarvoor gebruiken we je gegevens?</h2>
          <ul>
            <li>
              Administratie van lidmaatschappen en vergunningen bij Voetbal
              Vlaanderen
            </li>
            <li>
              Communicatie over trainingen, wedstrijden en clubactiviteiten
            </li>
            <li>Publicatie van wedstrijdverslagen en nieuwsberichten</li>
            <li>Verbetering van onze website en dienstverlening</li>
            <li>Voldoen aan wettelijke verplichtingen</li>
            <li>
              Sportongevallen afhandelen bij de verzekering van de KBVB (Voetbal
              Vlaanderen), van de aangifte tot het doorstorten van de
              terugbetaling
            </li>
            <li>
              Rekening houden met een medische aandoening die je zelf aan ons
              meldt, tijdens trainingen en wedstrijden
            </li>
          </ul>

          <DottedDivider color="paper-edge" />
          <h2>Rechtsgrond</h2>
          <p>We verwerken je gegevens op basis van:</p>
          <ul>
            <li>
              <strong>Contractuele noodzaak:</strong> Voor de uitvoering van je
              lidmaatschap
            </li>
            <li>
              <strong>Toestemming:</strong> Voor foto&apos;s en video&apos;s
            </li>
            <li>
              <strong>Gerechtvaardigd belang:</strong> Voor het beheer en de
              promotie van de club
            </li>
            <li>
              <strong>Wettelijke verplichting:</strong> Voor onze boekhouding,
              onder meer de betaalgegevens van een sportongeval
            </li>
            <li>
              <strong>Uitdrukkelijke toestemming (sportongeval):</strong> Voor
              de gegevens over je gezondheid bij een sportongeval. Je geeft die
              toestemming wanneer je het aangifteformulier van de KBVB
              ondertekent. Voor een kind jonger dan 13 jaar tekent een ouder of
              voogd. Je kan je toestemming altijd intrekken via{" "}
              <a href="mailto:info@kcvvelewijt.be" className="prose-link">
                info@kcvvelewijt.be
              </a>
              , maar dan kunnen we je dossier niet verder opvolgen.
            </li>
            <li>
              <strong>Uitdrukkelijke toestemming (gemelde aandoening):</strong>{" "}
              Voor een medische aandoening die je zelf aan ons meldt. Je geeft
              die toestemming door de aandoening per e-mail te melden aan de
              trainer, aan de TVJO of aan{" "}
              <a href="mailto:info@kcvvelewijt.be" className="prose-link">
                info@kcvvelewijt.be
              </a>
              . Die e-mail bewaren we als bewijs van je toestemming. Voor een
              kind jonger dan 13 jaar doet een ouder of voogd dat. Je kan je
              toestemming altijd intrekken via hetzelfde adres, dan wissen we je
              melding.
            </li>
          </ul>

          <DottedDivider color="paper-edge" />
          <h2>Delen we je gegevens?</h2>
          <p>We verkopen je gegevens nooit. We delen alleen gegevens met:</p>
          <ul>
            <li>
              <strong>Voetbal Vlaanderen:</strong> Voor vergunningen en
              wedstrijdadministratie
            </li>
            <li>
              <strong>Verzekeringsdienst van de KBVB:</strong> Bij een
              sportongeval. De gerechtigd correspondent zet je aangifte in
              e-Kickoff, het platform van de KBVB. Arena NV beheert de
              schadedossiers voor die verzekering. Gegevens over je gezondheid
              uit je ongevalsdossier delen we enkel met die verzekeringsdienst.
              Lees de{" "}
              <a
                href="https://www.voetbalvlaanderen.be/privacyverklaring"
                target="_blank"
                rel="noopener noreferrer"
                className="prose-link"
              >
                privacyverklaring van Voetbal Vlaanderen
                <ExternalMark />
              </a>{" "}
              en de{" "}
              <a
                href="https://arena-nv.be/privacy/"
                target="_blank"
                rel="noopener noreferrer"
                className="prose-link"
              >
                privacyverklaring van Arena NV
                <ExternalMark />
              </a>
              .
            </li>
            <li>
              <strong>Dienstverleners:</strong> Zoals onze website hosting
              provider (onder strikte afspraken)
            </li>
            <li>
              <strong>Wettelijke verplichtingen:</strong> Wanneer de wet dit
              vereist
            </li>
          </ul>

          <DottedDivider color="paper-edge" />
          <h2>Hoe lang bewaren we je gegevens?</h2>
          <ul>
            <li>
              <strong>Leden:</strong> Tot 7 jaar na beëindiging lidmaatschap
              (wettelijke verplichting)
            </li>
            <li>
              <strong>Gemelde medische aandoening:</strong> Tot het einde van je
              lidmaatschap, of korter als je je toestemming intrekt
            </li>
            <li>
              <strong>Websitebezoekers:</strong> Maximum 2 jaar (cookies)
            </li>
            <li>
              <strong>Foto&apos;s en video&apos;s:</strong> Zolang toestemming
              geldig is
            </li>
            <li>
              <strong>Sportongevallen, medische stukken:</strong> Tot 3 jaar na
              het afsluiten van je dossier (de verjaringstermijn voor
              verzekeringsclaims is 3 jaar). Daarna wissen we ze.
            </li>
            <li>
              <strong>Sportongevallen, betaalgegevens</strong> (naam,
              rekeningnummer, bedrag): 7 jaar (wettelijke boekhoudplicht)
            </li>
          </ul>

          <DottedDivider color="paper-edge" />
          <h2>Jouw rechten</h2>
          <p>Volgens de GDPR/AVG heb je volgende rechten:</p>
          <ul>
            <li>
              <strong>Recht op inzage:</strong> Je kan opvragen welke gegevens
              we van jou hebben
            </li>
            <li>
              <strong>Recht op correctie:</strong> Je kan onjuiste gegevens
              laten corrigeren
            </li>
            <li>
              <strong>Recht op verwijdering:</strong> Je kan verwijdering van je
              gegevens vragen
            </li>
            <li>
              <strong>Recht op bezwaar:</strong> Je kan bezwaar maken tegen
              bepaalde verwerkingen
            </li>
            <li>
              <strong>Recht om toestemming in te trekken:</strong> Je kan een
              toestemming op elk moment intrekken
            </li>
            <li>
              <strong>Recht op klacht:</strong> Je kan een klacht indienen bij
              de{" "}
              <a
                href="https://www.gegevensbeschermingsautoriteit.be"
                target="_blank"
                rel="noopener noreferrer"
                className="prose-link"
              >
                Gegevensbeschermingsautoriteit
                <ExternalMark />
              </a>
            </li>
          </ul>
          <p>
            Om deze rechten uit te oefenen, contacteer ons via{" "}
            <a href="mailto:info@kcvvelewijt.be" className="prose-link">
              info@kcvvelewijt.be
            </a>
            .
          </p>

          <DottedDivider color="paper-edge" />
          <h2>Cookiebeleid</h2>
          <p>
            Onze website gebruikt cookies om de gebruikerservaring te
            verbeteren:
          </p>
          <ul>
            <li>
              <strong>Noodzakelijke cookies:</strong> Voor basisfunctionaliteit
              van de website
            </li>
            <li>
              <strong>Analytische cookies:</strong> Om te begrijpen hoe
              bezoekers de site gebruiken (geanonimiseerd)
            </li>
          </ul>
          <p>Je kan cookies beheren via je browserinstellingen.</p>

          <DottedDivider color="paper-edge" />
          <h2>Beveiliging</h2>
          <p>
            We nemen passende technische en organisatorische maatregelen om je
            gegevens te beschermen tegen verlies, misbruik of ongeautoriseerde
            toegang. Onze website gebruikt HTTPS-encryptie en gegevens worden
            opgeslagen op beveiligde servers.
          </p>

          <DottedDivider color="paper-edge" />
          <h2>Wijzigingen</h2>
          <p>
            We kunnen deze privacyverklaring van tijd tot tijd aanpassen. De
            meest recente versie vind je altijd op deze pagina. Laatst
            bijgewerkt: {LAST_UPDATED}.
          </p>

          <DottedDivider color="paper-edge" />
          <h2>Vragen over privacy?</h2>
          <p>
            Heb je vragen over hoe we met je gegevens omgaan? Neem gerust
            contact met ons op via de{" "}
            <Link href="/hulp" className="prose-link">
              hulppagina
              <LinkPendingDots />
            </Link>{" "}
            of stuur een e-mail naar{" "}
            <a href="mailto:info@kcvvelewijt.be" className="prose-link">
              info@kcvvelewijt.be
            </a>
            .
          </p>
        </div>
      </PageContainer>
    </div>
  );
};

export default PrivacyPage;
