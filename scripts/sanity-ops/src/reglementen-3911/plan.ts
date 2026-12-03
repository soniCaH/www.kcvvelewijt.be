/**
 * The Page `Reglementen en beleid` (#3911): the eight club policy PDFs as
 * Sanity file assets, shown as document cards on `/club/reglementen`. Pure: the
 * body, the document and the decision (create / unchanged / differs) are built
 * here so the dry run and the write judge the same data and a test can pin it.
 *
 * Every word comes from `docs/editorial/reglementen-en-beleid/page.md`;
 * `plan.test.ts` reads that file and fails when this one drifts from it.
 */

export const PAGE_ID = "page-reglementen";
export const PAGE_SLUG = "reglementen";
export const PAGE_TITLE = "Reglementen en beleid";
export const META_DESCRIPTION =
  "Alle reglementen en beleidsteksten van KCVV Elewijt: gedragscode Trots op 55, integriteit, intern reglement jeugd, blessures en de huisregels van de sportsite.";

/** A run of text: plain, bold, or a link. */
export type Inline =
  string | { text: string; strong: true } | { text: string; href: string };

export interface Span {
  _key: string;
  _type: "span";
  marks: string[];
  text: string;
}
export interface LinkDef {
  _key: string;
  _type: "link";
  href: string;
}
export interface Block {
  _key: string;
  _type: "block";
  style: "normal" | "h4";
  listItem?: "bullet";
  level?: 1;
  markDefs: LinkDef[];
  children: Span[];
}

const isLink = (part: Inline): part is { text: string; href: string } =>
  typeof part === "object" && "href" in part;

const marksOf = (key: string, part: Inline, links: object[]): string[] => {
  if (typeof part === "string") return [];
  return isLink(part) ? [`${key}-l${links.indexOf(part) + 1}`] : ["strong"];
};

const block = (
  key: string,
  inlines: Inline[],
  options: { style?: "normal" | "h4"; bullet?: boolean } = {},
): Block => {
  const links = inlines.filter(isLink);
  return {
    _key: key,
    _type: "block",
    style: options.style ?? "normal",
    ...(options.bullet
      ? { listItem: "bullet" as const, level: 1 as const }
      : {}),
    markDefs: links.map((link, i) => ({
      _key: `${key}-l${i + 1}`,
      _type: "link",
      href: link.href,
    })),
    children: inlines.map((part, i) => ({
      _key: `${key}-s${i + 1}`,
      _type: "span",
      text: typeof part === "string" ? part : part.text,
      marks: marksOf(key, part, links),
    })),
  };
};

export interface DocumentSpec {
  key: string;
  /** The PDF's file name in the folder the script is pointed at. */
  pdf: string;
  title: string;
  audience: string;
  intro: Inline[];
  pages: number;
  /** The ethische code of the integriteit card: subheading, lead, bullets, closing paragraph. */
  extra?: { heading: string; lead: string; bullets: string[]; after: string };
}

export interface GroupSpec {
  key: string;
  title: string;
  documents: DocumentSpec[];
}

export const GROUPS: GroupSpec[] = [
  {
    key: "samen-veilig",
    title: "Samen veilig en respectvol",
    documents: [
      {
        key: "trots-op-55",
        pdf: "Trots op 55 2026-10-06.pdf",
        title: "Trots op 55",
        audience: "Iedereen in de club",
        intro: [
          "Onze gedragscode in vijf regels, voor iedereen in de club: er is maar 1 plezantste compagnie, onze begeleiders zijn rolmodellen, onze spelers worden onze grootste supporters, onze ouders voelen zich betrokken, en onze omgeving is trots op onze club.",
        ],
        pages: 1,
      },
      {
        key: "integriteit",
        pdf: "Integriteit en grensoverschrijdend gedrag 2026-10-06.pdf",
        title: "Integriteit en grensoverschrijdend gedrag",
        audience: "Iedereen, vooral ouders",
        intro: [
          "Wat verstaan we onder grensoverschrijdend gedrag, en wat doen we als het gebeurt? Dit document beschrijft de vormen die de voetbalbond onderscheidt, de rol van onze API, onze ethische code en hoe we een melding of klacht behandelen.",
        ],
        pages: 4,
        extra: {
          heading: "De ethische code van de voetbalbond",
          lead: 'KCVV Elewijt volgt de ethische code "naast het veld" van de Belgische voetbalbond:',
          bullets: [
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
          ],
          after:
            "Loyaal zijn betekent voor ons niet dat je nooit kritiek mag hebben, ook niet op de club. Zit je iets dwars? Zeg het ons gerust, het liefst rechtstreeks: aan de trainer, het (jeugd)bestuur of de API.",
        },
      },
      {
        key: "ideale-voetbalgrootouder",
        pdf: "De Ideale Voetbal(groot)ouder 2026-09-21.pdf",
        title: "De ideale voetbal(groot)ouder",
        audience: "Ouders, grootouders, supporters",
        intro: [
          "Een brief aan ouders, grootouders en supporters. Moedig positief aan, kijk naar het hele team en respecteer de scheidsrechter, de tegenstander en onze trainers: zij zijn vrijwilligers.",
        ],
        pages: 1,
      },
    ],
  },
  {
    key: "jeugdspelers-en-ouders",
    title: "Voor jeugdspelers en ouders",
    documents: [
      {
        key: "intern-reglement-jeugd",
        pdf: "Intern Reglement Jeugd 2026-09-25.pdf",
        title: "Intern reglement jeugd",
        audience: "Jeugdspelers en ouders",
        intro: [
          "Alle praktische afspraken voor jeugdspelers en hun ouders: afmelden, vervoer, kledij, kleedkamers, ophalen en sancties. Afmelden doe je minstens 24 uur vooraf via PSD (ProSoccerData), de app waarin de club ook alle officiële berichten, wedstrijd- en trainingsschema's en wijzigingen deelt.",
        ],
        pages: 4,
      },
      {
        key: "blessures-en-revalidatie",
        pdf: "Blessures en revalidatie Jeugd 2026-10-06.pdf",
        title: "Blessures en revalidatie",
        audience: "Geblesseerde jeugdspelers en ouders",
        intro: [
          "Geblesseerd? Lees hoe je revalideert met onze clubkinesist, wat de verzekering van de voetbalbond terugbetaalt en welke termijnen je niet mag missen. Een ongeval op training of wedstrijd meld je binnen de week: ",
          { text: "zo doe je dat", href: "/hulp#sportongeval" },
          ".",
        ],
        pages: 1,
      },
      {
        key: "lifestyle-en-gezondheid",
        pdf: "Lifestyle- en gezondheidsbeleid Jeugd 2026-10-06.pdf",
        title: "Lifestyle en gezondheid",
        audience: "Jeugdspelers en ouders",
        intro: [
          "Hoe we jeugdspelers helpen gezond te kiezen: eten, drinken, slapen, hygiëne, en geen alcohol, tabak of vapes tijdens clubactiviteiten. Met de jaarplanning van onze gezondheidsposters: elke maand één thema.",
        ],
        pages: 3,
      },
      {
        key: "opleidingsvisie",
        pdf: "Opleidingsvisie Jeugd 2026-10-06.pdf",
        title: "Opleidingsvisie",
        audience: "Ouders en trainers",
        intro: [
          "Hoe we spelers opleiden, van de voetbalspeeltuin tot de U21: fun and formation, per leeftijdsgroep uitgewerkt. Kinderen komen met goesting naar de training en gaan met tegengoesting naar huis.",
        ],
        pages: 34,
      },
    ],
  },
  {
    key: "op-de-sportsite",
    title: "Op de sportsite",
    documents: [
      {
        key: "reglement-van-inwendige-orde",
        pdf: "Reglement van Inwendige Orde 2026-09-21.pdf",
        title: "Reglement van Inwendige Orde",
        audience: "Iedereen op de sportsite",
        intro: [
          "De huisregels van onze sportsite, het Reglement van Inwendige Orde (RIO). Ze gelden voor iedereen, op elk evenement: wie de sportsite betreedt, aanvaardt ze. Je leest er onder meer welke voorwerpen en welk gedrag niet toegelaten zijn.",
        ],
        pages: 6,
      },
    ],
  },
];

export const DOCUMENTS: DocumentSpec[] = GROUPS.flatMap((g) => g.documents);

/** Sanity names a file asset `file-<sha1>-<ext>`, so the id is known before any upload. */
export const assetIdFor = (sha1: string): string => `file-${sha1}-pdf`;

const cardExtra = (
  extra: NonNullable<DocumentSpec["extra"]>,
  key: string,
): Block[] => [
  block(`${key}-extra-h`, [extra.heading], { style: "h4" }),
  block(`${key}-extra-lead`, [extra.lead]),
  ...extra.bullets.map((bullet, i) =>
    block(`${key}-extra-b${i + 1}`, [bullet], { bullet: true }),
  ),
  block(`${key}-extra-after`, [extra.after]),
];

export interface PageDoc {
  _id: string;
  _type: "page";
  title: string;
  slug: { _type: "slug"; current: string };
  metaDescription: string;
  body: unknown[];
  closingCta: {
    heading: string;
    emphasis: string;
    lead: string;
    buttonLabel: string;
    href: string;
  };
}

/** `assets` maps a document key to the id of its uploaded PDF. */
export const buildPage = (assets: Record<string, string>): PageDoc => {
  const asset = (key: string): string => {
    const id = assets[key];
    if (!id) throw new Error(`No file asset for "${key}".`);
    return id;
  };

  return {
    _id: PAGE_ID,
    _type: "page",
    title: PAGE_TITLE,
    slug: { _type: "slug", current: PAGE_SLUG },
    metaDescription: META_DESCRIPTION,
    body: [
      block("intro", [
        "Bij KCVV Elewijt, de plezantste compagnie, zorgen we voor mekaar. Daarvoor maken we duidelijke afspraken: voor spelers, ouders, begeleiders en iedereen die onze sportsite betreedt.",
      ]),
      {
        _key: "api-box",
        _type: "infoBox",
        headline:
          "Elk kind moet zich veilig voelen bij onze club. Zie of voel je iets dat niet klopt? Ons Aanspreekpunt Integriteit (API) luistert, vertrouwelijk en zonder drempel.",
        body: [
          block("api-box-body", [
            { text: "Aanspreekpunt Integriteit:", strong: true },
            " mail naar ",
            { text: "api@kcvvelewijt.be", href: "mailto:api@kcvvelewijt.be" },
            ". Liever bellen of iemand spreken? ",
            {
              text: "Hier vind je wie onze API is",
              href: "/hulp?categorie=gedrag#hulp",
            },
            ".",
          ]),
        ],
        icon: "shield",
      },
      block("index", [
        "Hieronder vind je al onze afspraken: van Trots op 55, onze gedragscode (55 is ons stamnummer bij de voetbalbond), tot de huisregels van de sportsite.",
      ]),
      ...GROUPS.map((group) => ({
        _key: `group-${group.key}`,
        _type: "documentGroup",
        title: group.title,
        documents: group.documents.map((doc) => ({
          _key: `doc-${doc.key}`,
          _type: "documentCard",
          title: doc.title,
          audience: doc.audience,
          intro: [block(`${doc.key}-intro`, doc.intro)],
          file: {
            _type: "file",
            asset: { _type: "reference", _ref: asset(doc.key) },
          },
          pageCount: doc.pages,
          ...(doc.extra ? { extra: cardExtra(doc.extra, doc.key) } : {}),
        })),
      })),
    ],
    closingCta: {
      heading: "Staat je vraag er niet bij?",
      emphasis: "er niet bij",
      lead: "Op de hulppagina vind je altijd de juiste persoon.",
      buttonLabel: "Naar de hulppagina",
      href: "/hulp",
    },
  };
};

/** Sorted keys, so two documents with the same content compare equal whatever order they came in. */
export const canonical = (value: unknown): string => {
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort);
    if (v && typeof v === "object") {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, val]) => [k, sort(val)]),
      );
    }
    return v;
  };
  return JSON.stringify(sort(value));
};

/** The fields this script owns; what the dataset returns for the existing page is cut down to these. */
export const ownedFields = (doc: object) => {
  const d = doc as Record<string, unknown>;
  return {
    _id: d._id,
    _type: d._type,
    title: d.title,
    slug: d.slug,
    metaDescription: d.metaDescription,
    body: d.body,
    closingCta: d.closingCta,
  };
};

export type Decision =
  { action: "create" } | { action: "unchanged" } | { action: "differs" };

/**
 * A second run changes nothing: the page is created only when it is absent. A
 * page that exists and reads the same is `unchanged`; one that reads
 * differently (an editor changed it in the Studio) is `differs` and is left
 * alone, never overwritten.
 */
export const decide = (existing: object | null, desired: PageDoc): Decision => {
  if (!existing) return { action: "create" };
  return canonical(ownedFields(existing)) === canonical(ownedFields(desired))
    ? { action: "unchanged" }
    : { action: "differs" };
};

/** What the read found, so `preflight` can refuse before anything is planned. */
export interface Snapshot {
  /** Ids (the published page, a draft, a version) holding the page id or the slug, as read raw. */
  holders: string[];
  /** `drafts.` and `versions.` copies of the downloads page, as read raw. */
  downloadsDrafts: string[];
}

export const preflight = (snap: Snapshot): string[] => {
  const errors: string[] = [];
  const others = snap.holders.filter((id) => id !== PAGE_ID);
  if (others.length > 0) {
    errors.push(
      `Draft or other documents already hold the page id or the slug "${PAGE_SLUG}" (${others.join(", ")}) — publish or discard them first, a draft would be published over this write.`,
    );
  }
  if (snap.downloadsDrafts.length > 0) {
    errors.push(
      `The downloads page has a draft or version (${snap.downloadsDrafts.join(", ")}) — publish or discard it first. Nothing was changed.`,
    );
  }
  return errors;
};

// ── The /club/downloads page links on ────────────────────────────────────────
// `/club` reaches /club/reglementen through its "Downloads" tile (owner,
// 2026-12-04): the downloads page keeps its Aangiftes and loses the policy PDF
// rows that now live on the Page above, plus one line linking to it.

export const DOWNLOADS_ID = "page-downloads";

/** Headings that only ever introduced the policy rows. Kept when anything else sits under them. */
export const POLICY_HEADINGS = ["Reglementen", "Jeugdwerking"];

/** Labels the policy rows carry on production; a row is also matched by its file asset. */
export const POLICY_ROW_LABELS = [
  "Reglement van Inwendige Orde",
  "De ideale voetbal(groot)ouder",
  "Intern reglement jeugd",
  "Trots op 55",
  "Opleidingsvisie jeugd",
  "Lifestyle- en gezondheidsbeleid",
  "Integriteit en grensoverschrijdend gedrag (API)",
  "Blessures en revalidatie",
];

export const REGLEMENTEN_HREF = "/club/reglementen";
const LINK_TEXT = "Reglementen en beleid";

/** One body item of the downloads page: a text block or a `fileAttachment` row. */
export interface BodyItem {
  _key: string;
  _type: string;
  style?: string;
  label?: string;
  file?: {
    asset?: { _ref?: string; [field: string]: unknown };
    [field: string]: unknown;
  };
  children?: { text?: string; [field: string]: unknown }[];
  markDefs?: { _key?: string; href?: string; [field: string]: unknown }[];
  [field: string]: unknown;
}

export interface DownloadsDoc {
  _id: string;
  _rev: string;
  body?: BodyItem[] | null;
}

const textOf = (item: BodyItem): string =>
  (item.children ?? []).map((c) => c.text ?? "").join("");

const isHeading = (item: BodyItem): boolean =>
  item._type === "block" && item.style === "h2";

const isFileRow = (item: BodyItem): boolean => item._type === "fileAttachment";

/** A link to the Page however it was typed: root-relative, absolute on the site, with or without a trailing slash. */
const pointsAtReglementen = (href: string | undefined): boolean =>
  (href ?? "")
    .trim()
    .replace(/^https?:\/\/(www\.)?kcvvelewijt\.be/i, "")
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "")
    .toLowerCase() === REGLEMENTEN_HREF;

const LINE_KEY = "reglementen-link";

/**
 * A text block that already is the line this change adds: a normal paragraph
 * that links to the Page, whatever its key. A block that merely carries the
 * key the script gives the line (`LINE_KEY`) is not the line (see
 * `planDownloads`): it is replaced, so a re-run never leaves two blocks with
 * one `_key`.
 */
const isReglementenLine = (item: BodyItem): boolean =>
  item._type === "block" &&
  (item.style ?? "normal") === "normal" &&
  (item.markDefs ?? []).some((d) => pointsAtReglementen(d.href));

/** A short description of a body item, for the dry run. */
export const describeItem = (item: BodyItem): string => {
  if (isFileRow(item)) {
    return `file  ${item.label ?? "(no label)"}  ${item.file?.asset?._ref ?? "(no file)"}`;
  }
  if (isHeading(item)) return `h2    ${textOf(item)}`;
  const link = (item.markDefs ?? []).find((d) => d.href);
  return `${item._type === "block" ? "text " : item._type}  ${textOf(item)}${link ? `  → ${link.href}` : ""}`;
};

/** The line that links to the Page: a normal paragraph whose one span carries the internal link. */
export const buildReglementenLine = (): BodyItem => ({
  _key: LINE_KEY,
  _type: "block",
  style: "normal",
  markDefs: [
    { _key: "reglementen-link-l1", _type: "link", href: REGLEMENTEN_HREF },
  ],
  children: [
    {
      _key: "reglementen-link-s1",
      _type: "span",
      marks: ["reglementen-link-l1"],
      text: LINK_TEXT,
    },
  ],
});

export type DownloadsPlan =
  | { action: "unchanged"; kept: string[] }
  | {
      action: "update";
      id: string;
      rev: string;
      before: string[];
      /** How many rows and headings the update removes. */
      removed: number;
      after: string[];
      /** What stays on the page besides the new line, so the dry run lists everything left alone. */
      kept: string[];
      body: BodyItem[];
    };

/**
 * Plans the downloads page: drops the rows of the eight policy PDFs (matched by
 * their file asset or their label, never by position) and the "Reglementen" /
 * "Jeugdwerking" headings that only introduced them, and puts one line linking
 * `/club/reglementen` at the top. The Aangiftes section and anything else on
 * the page stay as they are. A heading stays when something that is not a
 * policy row sits under it.
 *
 * Already in the target shape (no policy rows, the line present) is `unchanged`.
 */
export const planDownloads = (
  doc: DownloadsDoc,
  policyAssetIds: ReadonlySet<string>,
): DownloadsPlan => {
  const body = doc.body ?? [];
  const isPolicyRow = (item: BodyItem): boolean =>
    isFileRow(item) &&
    (policyAssetIds.has(item.file?.asset?._ref ?? "") ||
      POLICY_ROW_LABELS.includes((item.label ?? "").trim()));

  // A section is a heading and what follows it up to the next heading.
  const removedKeys = new Set<string>();
  body.forEach((item, i) => {
    if (isPolicyRow(item)) removedKeys.add(item._key);
    if (!isHeading(item) || !POLICY_HEADINGS.includes(textOf(item).trim()))
      return;
    const next = body.findIndex((other, j) => j > i && isHeading(other));
    const section = body.slice(i + 1, next === -1 ? undefined : next);
    if (section.every(isPolicyRow)) removedKeys.add(item._key);
  });

  // A block that holds the line's key without being the line is replaced.
  body.forEach((item) => {
    if (item._key === LINE_KEY && !isReglementenLine(item)) {
      removedKeys.add(item._key);
    }
  });
  const hasLine = body.some(isReglementenLine);
  const remaining = body.filter((item) => !removedKeys.has(item._key));
  if (removedKeys.size === 0 && hasLine) {
    return { action: "unchanged", kept: body.map(describeItem) };
  }
  const next = hasLine ? remaining : [buildReglementenLine(), ...remaining];
  return {
    action: "update",
    id: doc._id,
    rev: doc._rev,
    before: body.map((item) =>
      removedKeys.has(item._key)
        ? `${describeItem(item)}   ← removed`
        : describeItem(item),
    ),
    removed: removedKeys.size,
    after: next.map(describeItem),
    kept: remaining.map(describeItem),
    body: next,
  };
};

/**
 * `--step all` runs the Page and the downloads rewrite in one go, so it skips
 * the "Page exists before the downloads change" refusal of the separate step.
 * Production runs them one at a time, on either side of the deploy.
 */
export const stepRefusal = (
  step: string | undefined,
  dataset: string,
): string | null => {
  return step === "all" && dataset === "production"
    ? "--step all is for staging. On production run --step page before the merge and --step downloads after the deploy."
    : null;
};
