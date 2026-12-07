import type {GuideEntry} from './guide-model'

/**
 * Per-document-type editor guidance. Add an entry here to opt a document type
 * into the always-visible guide panel at the top of its document form (see
 * `GuideFormInput`); types without an entry are left with Sanity's default form.
 *
 * Each entry helps the editor get the document into the right configuration
 * and spot: `intro` (what it is / why it matters), `placement` (where it shows
 * up on the site), and optional `tips` (config guidance for the non-obvious
 * bits). Keep the copy in plain Dutch, matching the `responsibility` reference.
 */
export const guideContent: Record<string, GuideEntry> = {
  responsibility: {
    intro:
      'Een info-pad beantwoordt één concrete vraag van een bezoeker (bijv. "Hoe sluit ik mijn kind aan?") en leidt hem in enkele stappen naar het juiste antwoord en aanspreekpunt.',
    placement:
      'Bezoekers vinden dit via de zoekfunctie op de site en op de detailpagina `/info/{slug}`, plus via "Zie ook"-links onderaan verwante info-paden.',
    tips: [
      'Doelgroep en categorie bepalen wie dit te zien krijgt en hoe het gegroepeerd wordt — kies ze zorgvuldig.',
      'Voeg royaal keywords (synoniemen) toe zodat bezoekers het ook vinden met andere woorden dan in de vraag.',
      'Kies bij Contact een vaste organigram-positie (blijft up-to-date bij rolwissels), een teamrol (toont enkel een generiek label + link naar /ploegen), of handmatige gegevens.',
    ],
  },
  article: {
    intro:
      'Een artikel is nieuws op de site: een interview, transfer, aankondiging of wedstrijdvoor-/nabeschouwing. Het gekozen type bepaalt de vorm en welke velden verschijnen.',
    placement:
      'Verschijnt in de nieuwssectie, bij de recentste artikels op de homepage, en op de detailpagina `/nieuws/{slug}`.',
    tips: [
      'Kies eerst het type — Interview toont portretten + Q&A, Transfer/Event vragen een fact-blok, Match preview/recap koppelt aan een wedstrijd.',
      'Match preview/recap hebben een numeriek PSD-wedstrijd-id nodig (kopieer het uit de /wedstrijd/[id] URL).',
    ],
  },
  sponsor: {
    intro:
      'Een sponsor is een partner die de club steunt. De tier bepaalt hoe prominent de sponsor op de site getoond wordt.',
    placement:
      'Hoofdsponsors en sponsors komen op de homepage; alle actieve sponsors (incl. sympathisanten) staan op de sponsorpagina. Het logo toont standaard in grijswaarden en kleurt in bij hover.',
    tips: [
      'Upload het logo bij voorkeur met transparante achtergrond (PNG of SVG).',
      'Zet "Featured" enkel aan om een sponsor in de spotlight-sectie uit te lichten — spaarzaam gebruiken.',
      'Zet "Active" uit om een sponsor tijdelijk te verbergen (bijv. aflopend contract) zonder hem te verwijderen.',
    ],
  },
  photoGallery: {
    intro:
      "Een fotogalerij is een reeks foto's van een wedstrijd, evenement of clubmoment. De eerste foto is automatisch de cover van de galerij.",
    placement:
      'Verschijnt in het galerijoverzicht `/galerij` en op de detailpagina `/galerij/{slug}` met lightbox. Een koppeling aan een wedstrijd of evenement toont de galerij bovendien onderaan die detailpagina.',
    tips: [
      'Sleep de foto\'s in de juiste volgorde — de eerste is de cover en de deelafbeelding.',
      'Vul een standaard-credit in voor de hele reeks; overschrijf hem per foto waar nodig.',
      'Koppel een PSD-wedstrijd-id of een evenement om de galerij op die pagina te laten verschijnen.',
    ],
  },
  page: {
    intro:
      'Een pagina is een vrije infopagina (bijv. praktische info of clubgeschiedenis) — voor inhoud die niet in nieuws, ploegen of evenementen past.',
    placement:
      "Bereikbaar op `/{slug}` en linkbaar vanuit menu's of andere pagina's. Ze verschijnt niet automatisch in een overzicht.",
    tips: [
      'Wijzig de slug niet meer na publicatie — bestaande links breken anders.',
      'Laat de SEO-velden leeg om automatisch terug te vallen op titel en het begin van de tekst.',
    ],
  },
  banner: {
    intro:
      'Een banner is een brede promo-afbeelding (bijv. een webshop- of sponsoractie) die je in een bannerslot op de homepage plaatst.',
    placement:
      'Verschijnt enkel wanneer je hem koppelt aan een bannerslot (A/B/C) in het Homepage-document. Een niet-gekoppelde banner wordt nergens getoond.',
    tips: [
      'Gebruik een brede, liggende afbeelding (~6:1) zodat ze niet ongelukkig bijgesneden wordt.',
      'Alt-tekst is verplicht voor toegankelijkheid en zoekmachines.',
      'Vul een kliklink in om de hele banner klikbaar te maken; laat leeg voor een statische banner.',
    ],
  },
  homePage: {
    intro:
      'De homepage-configuratie stuurt enkele optionele blokken op de homepage aan. Het is een singleton — er is één exemplaar dat je aanpast, niet opnieuw aanmaakt.',
    placement:
      'Bepaalt de drie bannerslots (onder het wedstrijdenblok, de nieuws- en de jeugdsectie) en het placeholder-wedstrijdenblok op de homepage.',
    tips: [
      'Een bannerslot verwijst naar een Banner-document — maak eerst de Banner aan en koppel ze hier.',
      'Laat een slot leeg om hem over te slaan; de homepage schuift dan gewoon door.',
      'De placeholder verschijnt enkel wanneer er geen aankomende wedstrijden zijn.',
    ],
  },
  organigramNode: {
    intro:
      'Een organigram-node is één positie in de clubstructuur (bijv. "Voorzitter" of "TVJO"). Je koppelt er de staffleden aan die de functie bekleden.',
    placement:
      'Verschijnt in het organigram op de clubpagina. De positie is bovendien herbruikbaar als contactpersoon in info-paden (via "Organigram positie").',
    tips: [
      '"Rapporteert aan" bepaalt de hiërarchie — leeg laten voor een positie op het hoogste niveau.',
      'Meerdere leden = gedeelde positie; geen leden = vacante positie.',
      'Gebruik "Sortering" om de volgorde binnen eenzelfde niveau te sturen (lagere waarde eerst).',
    ],
  },
  jeugdLandingPage: {
    intro:
      'De jeugd-landingspagina stelt het kaartenraster bovenaan de jeugdpagina samen. Het is een singleton — je past het ene exemplaar aan, je maakt geen nieuwe.',
    placement:
      'Verschijnt als kaartenraster bovenaan `/jeugd`. Navigatiekaarten linken door; artikelkaarten vullen zich automatisch met de recentste jeugd-artikels.',
    tips: [
      'Kies per kaart een rasterpositie (Featured / Medium / Third) en een type (Navigatie of Dynamisch artikel).',
      'Artikelkaarten negeren de tekstvelden — die worden automatisch ingevuld vanuit Sanity.',
      'Max. 12 kaarten voor een nette layout.',
    ],
  },
  staffMember: {
    intro:
      'Een staflid is een persoon binnen de clubwerking (bestuur, trainer, vrijwilliger). Een deel van de gegevens komt automatisch uit PSD.',
    placement:
      "Verschijnt op de staf- en clubpagina's en is koppelbaar als lid van een organigram-positie.",
    tips: [
      'De PSD-velden (functietitel, PSD-ID, gearchiveerd) worden gesynchroniseerd — niet handmatig bewerken.',
      'Voeg een foto en bio toe voor een vollediger profiel op de site.',
    ],
  },
  event: {
    intro:
      'Een evenement is een activiteit met datum (clubfeest, supportersactiviteit, jeugdwerking …). Het type bepaalt de kleurcode in de agenda.',
    placement:
      'Verschijnt in de evenementenkalender en op de detailpagina. "Featured on homepage" plaatst het in de uitgelichte slot van de nieuwssectie op de homepage.',
    tips: [
      'Vul een einddatum in voor meerdaagse evenementen; laat leeg voor een evenement op één moment.',
      'Laat het type leeg voor "Andere".',
      'Gebruik de externe link voor een inschrijvings- of ticketpagina.',
    ],
  },
  player: {
    intro:
      'Een speler is een lid van een ploeg. De identiteit (naam, geboortedatum, foto) komt automatisch uit PSD; jij verrijkt het profiel met bio, foto\'s en de positie.',
    placement:
      'Verschijnt in de ploegoverzichten en op het spelersprofiel. De transparante foto vervangt de PSD-foto op de site.',
    tips: [
      'De velden onder "Identiteit (PSD)" zijn gesynchroniseerd en alleen-lezen — wijzig ze in PSD, niet hier.',
      'Vul onder "Redactioneel" de bio, een transparante foto en de positie in — PSD levert die niet aan voor KCVV.',
      'Het redactionele "Position"-veld is wat op de site verschijnt; "Position (PSD)" is voor KCVV vaak leeg.',
    ],
  },
  team: {
    intro:
      'Een ploeg is een team binnen de club. De identiteit (naam, leeftijdsgroep, spelers) komt uit PSD; jij verrijkt ze met beschrijving, foto, trainingen en staf.',
    placement:
      'Verschijnt in de ploegoverzichten en op de ploegpagina `/ploegen/{slug}`. "Show in navigation" bepaalt of de ploeg in de navigatie verschijnt.',
    tips: [
      'De velden onder "Identiteit" (naam, leeftijd, spelers, seizoen) zijn gesynchroniseerd vanuit PSD en alleen-lezen — beheer ze in PSD.',
      'Division en Division (full) zijn wél redactioneel — vul de competitiecode en -naam zelf in.',
      'Koppel onder "Staf" de trainers/afgevaardigden en voeg onder "Trainingen" de trainingsmomenten toe.',
    ],
  },
  matchbal: {
    intro:
      'Een Matchbal koppelt één wedstrijd aan de sponsor die de matchbal aanbiedt. Per wedstrijd kan er maar één Matchbal zijn.',
    placement:
      'De wedstrijdpagina `/wedstrijd/{id}` toont onder het scorebord "Matchbal aangeboden door", met de naam en het logo van de sponsor. Dat blijft staan na de wedstrijd. De homepage toont onder "Eerste ploegen" een band voor de eerstvolgende wedstrijd van een ploeg met een Matchbal, tot die begint.',
    tips: [
      'Kopieer het wedstrijd-id uit de link van de wedstrijdpagina: kcvvelewijt.be/wedstrijd/3414 geeft 3414.',
      'Een sponsor die op "Active" uit staat, toont niet op de wedstrijdpagina.',
    ],
  },
  shortLink: {
    intro:
      'Een korte link is een eenvoudig adres op de site (bijv. kcvvelewijt.be/stage) dat bezoekers doorstuurt naar een andere pagina of website. Handig voor drukwerk, affiches en sociale media.',
    placement:
      'Wie het adres intypt of de QR-code scant, komt rechtstreeks op de bestemming terecht: er verschijnt geen eigen pagina. Een bestaande pagina van de site wint altijd van een korte link met dezelfde naam.',
    tips: [
      'Hou de naam kort en in kleine letters: hij staat ongewijzigd op gedrukt materiaal.',
      'De bestemming mag per seizoen wijzigen, de gedrukte link blijft werken.',
    ],
  },
  formRoutingConfig: {
    intro:
      'Hier stel je in naar welk e-mailadres de melding gaat wanneer iemand interesse toont om lid te worden, per rol (speler, trainer, vrijwilliger, ...). Er bestaat maar één van dit document.',
    placement:
      'Op `/club/word-lid`: wie het formulier invult, krijgt een bevestigingsmail, en de melding voor de club gaat naar het adres van de gekozen rol. De contactpersoon van de rol wordt in die bevestigingsmail genoemd.',
    tips: [
      'Een leeg of ongeldig adres stuurt de melding naar het algemene clubadres (info@kcvvelewijt.be), niet naar de persoon van die rol.',
      'Kies bij de contactpersoon een organigram-positie, geen persoon: de naam in de mail volgt dan elke rolwissel.',
    ],
  },
  dartsSignup: {
    intro:
      'Een inschrijving van één ploeg voor het EK Darts. Ploegen schrijven zich meestal zelf in via het formulier op `/darts`; maak er hier enkel zelf een aan voor een ploeg die via-via inschrijft.',
    placement:
      'Op `/darts` telt de site de gepubliceerde inschrijvingen zonder wachtlijst om het aantal vrije plaatsen te tonen. Zolang er een ploeg op de wachtlijst staat, zijn er geen vrije plaatsen. Een verwijderde inschrijving maakt dus enkel een plaats vrij als de wachtlijst leeg is; anders schuif je zelf een wachtlijstploeg op.',
    tips: [
      'Een ploeg op de wachtlijst schuift niet vanzelf op: vink "Wachtlijst" uit om ze toe te laten.',
    ],
  },
}
