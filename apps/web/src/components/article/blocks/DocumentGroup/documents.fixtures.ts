import type { PortableTextBlock } from "@portabletext/react";
import type { DocumentCardValue } from "./types";

// Copy is the agreed page copy (docs/editorial/reglementen-en-beleid/page.md).

export const block = (
  key: string,
  text: string,
  extra: Partial<PortableTextBlock> = {},
): PortableTextBlock =>
  ({
    _type: "block",
    _key: key,
    style: "normal",
    markDefs: [],
    children: [{ _type: "span", _key: `${key}s`, text, marks: [] }],
    ...extra,
  }) as PortableTextBlock;

const FILE = "https://files.example.com/documenten";

export const trots: DocumentCardValue = {
  _key: "trots",
  title: "Trots op 55",
  audience: "Iedereen in de club",
  intro: [
    block(
      "trots-i",
      "Onze gedragscode in vijf regels, voor iedereen in de club: er is maar één plezantste compagnie, onze begeleiders zijn rolmodellen, onze spelers worden onze grootste supporters, onze ouders voelen zich betrokken, en onze omgeving is trots op onze club.",
    ),
  ],
  pageCount: 1,
  fileUrl: `${FILE}/trots-op-55-a1b2c3d4.pdf`,
  fileMimeType: "application/pdf",
};

export const internReglement: DocumentCardValue = {
  _key: "intern",
  title: "Intern reglement jeugd",
  audience: "Jeugdspelers en ouders",
  intro: [
    block(
      "intern-i",
      "Alle praktische afspraken voor jeugdspelers en hun ouders: afmelden, vervoer, kledij, kleedkamers, ophalen en sancties.",
    ),
  ],
  pageCount: 4,
  fileUrl: `${FILE}/intern-reglement-jeugd-b2c3d4e5.pdf`,
  fileMimeType: "application/pdf",
};

export const blessures: DocumentCardValue = {
  _key: "blessures",
  title: "Blessures en revalidatie",
  audience: "Geblesseerde jeugdspelers en ouders",
  intro: [
    {
      _type: "block",
      _key: "blessures-i",
      style: "normal",
      markDefs: [{ _type: "link", _key: "l1", href: "/hulp#sportongeval" }],
      children: [
        {
          _type: "span",
          _key: "a",
          text: "Geblesseerd? Lees hoe je revalideert met onze clubkinesist. Een ongeval meld je binnen de week: ",
          marks: [],
        },
        { _type: "span", _key: "b", text: "zo doe je dat", marks: ["l1"] },
        { _type: "span", _key: "c", text: ".", marks: [] },
      ],
    } as PortableTextBlock,
  ],
  pageCount: 1,
  fileUrl: `${FILE}/blessures-c3d4e5f6.pdf`,
  fileMimeType: "application/pdf",
};

export const opleidingsvisie: DocumentCardValue = {
  _key: "visie",
  title: "Opleidingsvisie",
  audience: "Ouders en trainers",
  intro: [
    block(
      "visie-i",
      "Hoe we spelers opleiden, van de voetbalspeeltuin tot de U21: fun and formation, per leeftijdsgroep uitgewerkt.",
    ),
  ],
  pageCount: 34,
  fileUrl: `${FILE}/opleidingsvisie-d4e5f6a7.pdf`,
  fileMimeType: "application/pdf",
};

export const integriteit: DocumentCardValue = {
  _key: "integriteit",
  title: "Integriteit en grensoverschrijdend gedrag",
  audience: "Iedereen, vooral ouders",
  intro: [
    block(
      "integ-i",
      "Wat verstaan we onder grensoverschrijdend gedrag, en wat doen we als het gebeurt? Dit document beschrijft de vormen die de voetbalbond onderscheidt, de rol van onze API, onze ethische code en hoe we een melding of klacht behandelen.",
    ),
  ],
  pageCount: 4,
  fileUrl: `${FILE}/integriteit-e5f6a7b8.pdf`,
  fileMimeType: "application/pdf",
  extra: [
    block("e-h", "De ethische code van de voetbalbond", { style: "h4" }),
    block(
      "e-lead",
      'KCVV Elewijt volgt de ethische code "naast het veld" van de Belgische voetbalbond:',
    ),
    ...[
      "We leven de toepasselijke wetgeving en de reglementen na.",
      "We behandelen iedereen rechtvaardig, eerlijk en met respect.",
      "We zijn statutair neutraal en omarmen de diversiteit binnen onze organisatie en de samenleving.",
      "We vermijden te allen tijde belangenconflicten.",
      "We beschermen en maken correct gebruik van de middelen van de federatie.",
      "We gaan respectvol om met vertrouwelijke informatie en beschermen de persoonsgegevens in ons bezit en beheer.",
      "We drukken ons steeds loyaal uit tegenover de pers en op sociale media.",
      "Onze bedrijfsvoering gebeurt op transparante wijze.",
      "We hanteren een nultolerantie ten aanzien van elke vorm van omkoping.",
      "We nemen geen deel aan gokactiviteiten en tolereren geen enkele vorm van matchfixing.",
    ].map((t, i) =>
      block(`e-b${i}`, t, { listItem: "bullet", level: 1 } as never),
    ),
    block(
      "e-after",
      "Loyaal zijn betekent voor ons niet dat je nooit kritiek mag hebben, ook niet op de club. Zit je iets dwars? Zeg het ons gerust, het liefst rechtstreeks: aan de trainer, het (jeugd)bestuur of de API.",
    ),
  ],
};

export const ideale: DocumentCardValue = {
  _key: "ideale",
  title: "De ideale voetbal(groot)ouder",
  audience: "Ouders, grootouders, supporters",
  intro: [
    block(
      "ideale-i",
      "Een brief aan ouders, grootouders en supporters. Moedig positief aan, kijk naar het hele team en respecteer de scheidsrechter, de tegenstander en onze trainers: zij zijn vrijwilligers.",
    ),
  ],
  pageCount: 1,
  fileUrl: `${FILE}/voetbalgrootouder-f6a7b8c9.pdf`,
  fileMimeType: "application/pdf",
};
