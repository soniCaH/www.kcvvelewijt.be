import {defineField, defineType} from 'sanity'
import {LinkIcon} from '@sanity/icons/Link'
import {UserIcon} from '@sanity/icons/User'
import {accentTitleOf} from './blocks/editorial-marks'
import {articlePreviewSelect, prepareArticlePreview} from './preview/article-preview'
import {validateSubjectsCount} from './validation/subjects-count'
import {validateUnpublishAt} from './validation/unpublish-at'
import {validateLink} from './validation/link'
import {
  type CallToActionValue,
  validateCallToActionRequiredField,
  validateCallToActionEmphasis,
  validateCallToActionLink,
} from './validation/call-to-action'

export const article = defineType({
  name: "article",
  title: "Article",
  type: "document",
  orderings: [
    {
      title: "Publish date, newest first",
      name: "publishedAtDesc",
      by: [{ field: "publishedAt", direction: "desc" }],
    },
    {
      title: "Publish date, oldest first",
      name: "publishedAtAsc",
      by: [{ field: "publishedAt", direction: "asc" }],
    },
  ],
  // Editor-UX rework groups (#1501). `type` is the default tab — the editor
  // picks the article type first, which drives which conditional fields show.
  groups: [
    { name: "type", title: "Type", default: true },
    { name: "inhoud", title: "Inhoud" },
    { name: "publicatie", title: "Publicatie" },
    { name: "gerelateerd", title: "Gerelateerd" },
  ],
  fields: [
    defineField({
      name: "articleType",
      title: "Article type",
      type: "string",
      group: "type",
      description:
        "Bepaalt de vorm van het artikel: welke velden verschijnen en hoe de pagina rendert. Interview toont portretten + Q&A; Transfer en Event vragen een fact-blok in de inhoud; een Event-artikel verschijnt met zijn eerste Event-fact vanzelf in /evenementen en /kalender, dus maak er geen apart Event-document bij aan; Match preview/recap koppelt aan een wedstrijd. Kies dit eerst — de rest van het formulier past zich erop aan.",
      options: {
        list: [
          { title: "Interview", value: "interview" },
          { title: "Announcement", value: "announcement" },
          { title: "Transfer", value: "transfer" },
          { title: "Event", value: "event" },
          { title: "Match preview", value: "matchPreview" },
          { title: "Match recap", value: "matchRecap" },
        ],
        layout: "radio",
      },
      initialValue: "announcement",
      validation: (r) =>
        r
          .required()
          .error(
            "Verplicht. Zonder type weet de site niet hoe het artikel gerenderd moet worden en welke velden nodig zijn.",
          ),
    }),
    defineField({
      name: "linkedMatch",
      title: "Linked match (preview/recap only)",
      type: "string",
      group: "type",
      description:
        "PSD-wedstrijd-id — kopieer het uit de /wedstrijd/[matchId] URL. Verplicht voor match preview- en match recap-artikels.",
      hidden: ({ parent }) =>
        !["matchPreview", "matchRecap"].includes(parent?.articleType ?? ""),
      validation: (r) =>
        r.custom((value, ctx) => {
          const articleType = (
            ctx.document as { articleType?: string } | undefined
          )?.articleType;
          if (!["matchPreview", "matchRecap"].includes(articleType ?? "")) {
            return true;
          }
          // PSD match ids are numeric (e.g. 2775); enforce digits-only so a
          // mistyped slug/URL can't slip through. An empty value fails this
          // too, so it doubles as the required-field check for the two types.
          const trimmed = typeof value === "string" ? value.trim() : "";
          if (!/^\d+$/.test(trimmed)) {
            return "Match preview- / recap-artikels hebben een numeriek PSD-wedstrijd-id nodig (kopieer het uit de /wedstrijd/[matchId] URL).";
          }
          return true;
        }),
    }),
    defineField({
      name: "subjects",
      title: "Subjects (interview only)",
      type: "array",
      group: "type",
      of: [{ type: "subject" }],
      description:
        "Personen waarover het interview gaat. Voor duo-/panelinterviews voeg je er 2–4 toe. Bepaalt de hero-lay-out (1 = enkel portret, 2 = naast elkaar, 3 = trio, 4 = 2×2-raster), de attributie per persoon op 'key'- en 'quote'-paren, en de JSON-LD-metadata.",
      hidden: ({ parent }) => parent?.articleType !== "interview",
      validation: (r) =>
        r.custom((subjects, ctx) =>
          validateSubjectsCount(subjects, {
            document: ctx.document as { articleType?: string } | undefined,
          }),
        ),
    }),
    defineField({
      name: "title",
      title: "Title",
      type: "array",
      group: "inhoud",
      description:
        "Houd de titel kort en krachtig (richtlijn: ~60 tekens). Selecteer één woord en klik op 'Accent' voor de groene cursief. Op de homepagina wordt de titel na 3 regels afgekapt met een ellipsis.",
      // Constrained Portable Text — single block, no styles, no
      // annotations, ONE custom decorator named `accent` (shared
      // `accentTitleOf()`, which adds the toolbar icon). Editor selects a
      // word + clicks Accent → that span renders italic + jersey-deep
      // via <EditorialHeading>.
      // Spec: docs/design/mockups/phase-3-b-editorial-hero/fields.md Ask 9.
      of: accentTitleOf(),
      validation: (r) =>
        r
          .required()
          .error(
            "Verplicht. Zonder titel heeft het artikel geen kop op de pagina en kan er geen slug gegenereerd worden.",
          )
          .max(1)
          .custom((blocks) => {
            const arr = blocks as
              | { children?: { text?: string }[] }[]
              | undefined;
            const text =
              arr?.[0]?.children?.map((c) => c.text ?? "").join("") ?? "";
            return text.trim().length > 0 ? true : "Titel mag niet leeg zijn.";
          }),
    }),
    defineField({
      name: "lead",
      title: "Lead",
      type: "string",
      group: "inhoud",
      description:
        "Korte samenvatting boven het artikel — toont op homepage, news cards, hero, social shares. Laat leeg om de eerste alinea van de body te gebruiken. Richtlijn: ~280 tekens.",
      validation: (r) => r.max(280),
    }),
    defineField({
      name: "author",
      title: "Auteur (Door)",
      type: "string",
      group: "inhoud",
      description:
        "Naam van de schrijver. Wordt getoond in de byline boven het artikel en in het ArticleCredits-blok onderaan. Leeg = geen byline: er komt dan nergens een naam te staan (geen 'redactie', geen clubnaam). Optioneel — bij interviews en lange stukken aanbevolen.",
    }),
    defineField({
      name: "photographer",
      title: "Fotograaf (Beeld)",
      type: "string",
      group: "inhoud",
      description:
        "Naam van de fotograaf. Wordt getoond in het ArticleCredits-blok onderaan. Optioneel — bij interviews, evenementenverslagen en toekomstige fotogalerijen vermelden.",
    }),
    defineField({
      name: "slug",
      title: "Slug",
      type: "slug",
      group: "publicatie",
      description:
        "De URL van het artikel (bijv. /nieuws/jouw-titel). Klik 'Generate' om hem uit de titel te maken. Wijzig hem niet meer nadat het artikel gepubliceerd en gedeeld is — bestaande links breken anders.",
      // `title` is Portable Text (an array of blocks), so the default
      // string-path source resolver hands slugify a non-string and Generate
      // produces nothing (and clears a manual entry). Flatten the title's
      // text spans to a plain string for slugify.
      options: {
        source: (doc) => {
          // Flatten EVERY block's text spans (not just the first) — the schema
          // caps new titles at one block, but legacy/imported titles can be
          // multi-block and would otherwise generate a truncated slug.
          const blocks = (doc as {title?: {children?: {text?: string}[]}[]})
            .title;
          return (
            blocks
              ?.map((b) => b.children?.map((c) => c.text ?? "").join("") ?? "")
              .join(" ")
              .trim() ?? ""
          );
        },
      },
      validation: (r) =>
        r
          .required()
          .error(
            "Verplicht. Zonder slug heeft het artikel geen URL en is het niet bereikbaar op de site.",
          ),
    }),
    defineField({
      name: "publishedAt",
      title: "Published at",
      type: "datetime",
      group: "publicatie",
      description:
        "Publicatiedatum en -tijd. Bepaalt de volgorde in nieuwsoverzichten (nieuwste eerst) en de datum in de byline. Leeg bij publiceren? Dan vult de Studio automatisch het huidige tijdstip in. Zet een datum in de toekomst om het artikel pas dan te tonen.",
    }),
    defineField({
      name: "unpublishAt",
      title: "Unpublish at",
      type: "datetime",
      group: "publicatie",
      description:
        "Optioneel: datum waarop het artikel automatisch van de site verdwijnt. Handig voor tijdelijke aankondigingen. Laat leeg om het artikel online te houden.",
      validation: (r) =>
        r.custom((unpublishAt, ctx) =>
          validateUnpublishAt(unpublishAt, {
            document: ctx.document as { publishedAt?: string } | undefined,
          }),
        ),
    }),
    defineField({
      name: "featured",
      title: "Featured",
      type: "boolean",
      group: "publicatie",
      description:
        "Zet aan om dit artikel uit te lichten (groter op de homepage / bovenaan overzichten). Gebruik spaarzaam — als alles uitgelicht is, valt niets meer op.",
      initialValue: false,
    }),
    defineField({
      name: "coverImage",
      title: "Cover image",
      type: "image",
      group: "inhoud",
      description:
        "Verplichte cover-afbeelding (16:9 landschap). Wordt overal gebruikt — homepage, news cards, hero, social shares. Eén upload per artikel.",
      options: { hotspot: true },
      validation: (r) =>
        r
          .required()
          .error(
            "Verplicht. De cover-afbeelding wordt overal getoond (homepage, kaarten, hero, social shares) — zonder cover oogt het artikel onaf.",
          ),
    }),
    defineField({
      name: "tags",
      title: "Tags",
      type: "array",
      group: "inhoud",
      description:
        "Trefwoorden voor filtering en gerelateerde artikels (bijv. 'eerste elftal', 'jeugd'). Typ een woord en druk op Enter. Optioneel, maar helpt lezers verwante artikels te vinden.",
      of: [{ type: "string" }],
      options: { layout: "tags" },
    }),
    defineField({
      name: "body",
      title: "Body",
      type: "array",
      group: "inhoud",
      description:
        "De volledige inhoud van het artikel. Gebruik het + menu om naast tekst ook beelden, video, Q&A en tabellen toe te voegen. Een event-artikel heeft minstens één Event-fact nodig, een transfer-artikel minstens één Transfer-fact; bij interviews structureer je met Q&A-paren en -secties.",
      // articleType=event requires ≥1 eventFact block, articleType=transfer
      // requires ≥1 transferFact block. Hero has nothing to render without
      // it. Spec: fields.md Ask 6.
      validation: (r) =>
        r.custom((blocks, ctx) => {
          const articleType = (ctx.document as { articleType?: string })
            ?.articleType;
          const arr = (blocks as { _type?: string }[] | undefined) ?? [];
          if (
            articleType === "event" &&
            !arr.some((b) => b._type === "eventFact")
          ) {
            return "Een event-artikel heeft minstens één Event-fact nodig in de inhoud — voeg er één toe via het + menu in de body editor.";
          }
          if (
            articleType === "transfer" &&
            !arr.some((b) => b._type === "transferFact")
          ) {
            return "Een transfer-artikel heeft minstens één Transfer-fact nodig in de inhoud — voeg er één toe via het + menu in de body editor.";
          }
          return true;
        }),
      of: [
        {
          type: "block",
          // H1 is dropped so the article title stays the page's only <h1>.
          // H2 renders as the section divider; H3–H6 as plain subheadings
          // (all serialized in <ArticleBody>). Lists keep their bullet+number
          // defaults (now serialized).
          styles: [
            { title: "Normaal", value: "normal" },
            { title: "Tussentitel (groene divider)", value: "h2" },
            { title: "Kop 3", value: "h3" },
            { title: "Kop 4", value: "h4" },
            { title: "Kop 5", value: "h5" },
            { title: "Kop 6", value: "h6" },
            // Renamed from bare "Citaat" (#2517 review) — the `pullQuote`
            // object type in the insert (+) menu now owns that title, and
            // the two are different authoring paths (an attributed quote
            // block vs. this unattributed paragraph style).
            { title: "Citaat (zonder spreker)", value: "blockquote" },
          ],
          marks: {
            annotations: [
              {
                name: "link",
                title: "Link",
                type: "object",
                icon: LinkIcon,
                fields: [
                  {
                    name: "href",
                    title: "URL",
                    type: "url",
                    validation: (r) => [
                      r
                        .required()
                        .error(
                          "Verplicht. Zonder adres verwijst de gelinkte tekst nergens naartoe.",
                        ),
                      r.uri({
                        allowRelative: true,
                        scheme: ["http", "https", "mailto", "tel"],
                      }),
                      r.custom(validateLink),
                    ],
                  },
                ],
              },
              {
                name: "internalLink",
                title: "Link naar speler, staf, ploeg of pagina",
                type: "object",
                icon: UserIcon,
                fields: [
                  {
                    name: "reference",
                    title: "Naar",
                    // #2527: the only way a name in an article becomes a link —
                    // nothing links automatically — so say what the link does.
                    description:
                      "De naam wordt een link naar hun pagina. Ze verschijnen ook onderaan dit artikel, en dit artikel verschijnt op hún pagina. Link bij een squadvoorstelling elke naam.",
                    type: "reference",
                    to: [
                      { type: "player" },
                      { type: "staffMember" },
                      { type: "team" },
                      { type: "article" },
                      { type: "page" },
                    ],
                    validation: (r) =>
                      r
                        .required()
                        .error(
                          "Verplicht. Zonder doel is de naam in de tekst geen link, en verschijnt dit artikel niet op hun pagina.",
                        ),
                  },
                ],
              },
            ],
          },
        },
        { type: "articleImage" },
        { type: "videoBlock" },
        { type: "fileAttachment" },
        { type: "htmlTable" },
        { type: "qaBlock" },
        { type: "qaSectionDivider" },
        { type: "transferFact" },
        { type: "eventFact" },
        { type: "pullQuote" },
      ],
    }),
    defineField({
      name: "metaDescription",
      title: "Meta description",
      type: "string",
      group: "publicatie",
      description: "Overschrijving voor SEO meta-omschrijving en OG-omschrijving (max. 160 tekens).",
      validation: (r) => r.max(160),
    }),
    defineField({
      name: "ogImage",
      title: "OG image",
      type: "image",
      group: "publicatie",
      description: "Optionele overschrijving voor de Open Graph-afbeelding. Valt terug op de omslagafbeelding.",
      options: { hotspot: true },
    }),
    defineField({
      name: "relatedContent",
      title: "Related content",
      group: "gerelateerd",
      description:
        "Curated mix van gerelateerde items naast het artikel. Pick artikels, spelers, teams, staf of evenementen die je expliciet wil tonen. Curated picks winnen van automatisch afgeleide vermeldingen uit de body (geen dubbele kaarten). Houd het kort — max 8.",
      type: "array",
      validation: (r) =>
        r.max(8).custom((items: { _ref?: string }[] | undefined) => {
          if (!items?.length) return true
          const seen = new Set<string>()
          // Return per-row markers so Sanity highlights the offending entry
          // instead of flagging the whole field — duplicates are usually
          // editor mistakes that benefit from precise targeting.
          const errors: Array<{ message: string; path: [number] }> = []
          for (const [i, item] of items.entries()) {
            if (!item._ref) continue
            if (seen.has(item._ref)) {
              errors.push({
                message: `Item ${item._ref} verschijnt meer dan één keer.`,
                path: [i],
              })
              continue
            }
            seen.add(item._ref)
          }
          return errors.length > 0 ? errors : true
        }),
      of: [
        {
          type: "reference",
          to: [
            { type: "article" },
            { type: "player" },
            { type: "team" },
            { type: "staffMember" },
            { type: "event" },
          ],
          // Self-reference filter: prune the host article (and its draft twin)
          // out of the article picker so editors can't relate an article to
          // itself. Article _id is unique across types, so filtering on _id
          // is safe even though the picker spans multiple document types.
          options: {
            filter: ({ document }) => {
              if (!document?._id) return {}
              const publishedId = document._id.replace(/^drafts\./, "")
              return {
                filter: "_id != $self && _id != $draftSelf",
                params: {
                  self: publishedId,
                  draftSelf: `drafts.${publishedId}`,
                },
              }
            },
          },
        },
      ],
    }),
    defineField({
      name: "callToAction",
      title: "Oproep onderaan",
      type: "object",
      group: "inhoud",
      description:
        'Optionele oproep die onderaan het artikel verschijnt als een brede band (dezelfde band als op /jeugd en /sponsors) met vraag, tekst en knop. Vul dit alleen in wanneer het artikel de lezer iets concreets vraagt te doen — inschrijven, mailen, tickets kopen. Laat het leeg bij een gewoon nieuwsbericht: een band op elk artikel valt niet meer op en verliest zijn effect.',
      fields: [
        defineField({
          name: "question",
          title: "Vraag",
          type: "string",
          description:
            'De koptekst van de band, bijv. "Kom eens gratis meetrainen?". Verschijnt groot en cursief.',
          validation: (r) =>
            r.custom((value, ctx) =>
              validateCallToActionRequiredField(
                ctx.parent as CallToActionValue | undefined,
                value,
                "Verplicht zodra je een oproep invult. Zonder vraag heeft de band geen kop.",
              ),
            ),
        }),
        defineField({
          name: "emphasis",
          title: "Accentwoord",
          type: "string",
          description:
            "Optioneel: een woord of korte reeks uit de vraag die cursief geaccentueerd wordt. Moet letterlijk voorkomen in de vraag hierboven.",
          validation: (r) =>
            r.custom((value, ctx) =>
              validateCallToActionEmphasis(
                ctx.parent as CallToActionValue | undefined,
                value,
              ),
            ),
        }),
        defineField({
          name: "lead",
          title: "Tekst",
          type: "string",
          description:
            'Eén regel onder de vraag die toelicht wat je vraagt, bijv. "Elke dinsdag en donderdag, iedereen welkom."',
          validation: (r) =>
            r.custom((value, ctx) =>
              validateCallToActionRequiredField(
                ctx.parent as CallToActionValue | undefined,
                value,
                "Verplicht zodra je een oproep invult. Zonder tekst blijft de band leeg onder de vraag.",
              ),
            ),
        }),
        defineField({
          name: "buttonLabel",
          title: "Knoptekst",
          type: "string",
          description:
            'Tekst op de knop, bijv. "Schrijf je in" of "Mail ons".',
          validation: (r) =>
            r.custom((value, ctx) =>
              validateCallToActionRequiredField(
                ctx.parent as CallToActionValue | undefined,
                value,
                "Verplicht zodra je een oproep invult. Zonder knoptekst heeft de knop geen label.",
              ),
            ),
        }),
        defineField({
          name: "reference",
          title: "Interne link",
          type: "reference",
          to: [
            { type: "player" },
            { type: "staffMember" },
            { type: "team" },
            { type: "article" },
            { type: "page" },
          ],
          description:
            "Kies dit óf vul hieronder een URL in — niet beide. Link naar een speler, staflid, ploeg, artikel of pagina op de site.",
          options: {
            // Mirrors the render-time guards: an archived team has no page
            // any more (#3000), and a player/staffMember without a synced
            // psdId can't resolve to /spelers or /staf. Keep those out of
            // the picker rather than letting an editor choose a reference
            // the site silently drops.
            filter:
              '(_type != "team" || archived != true) && ((_type != "player" && _type != "staffMember") || defined(psdId))',
          },
          validation: (r) =>
            r.custom((_value, ctx) =>
              validateCallToActionLink(
                ctx.parent as CallToActionValue | undefined,
                "reference",
              ),
            ),
        }),
        defineField({
          name: "href",
          title: "URL",
          type: "url",
          description:
            "Kies dit óf een interne link hierboven — niet beide. Externe URL (ook een relatief pad zoals /club/word-lid), e-mailadres (mailto:) of telefoonnummer (tel:).",
          validation: (r) =>
            r
              .uri({
                allowRelative: true,
                scheme: ["http", "https", "mailto", "tel"],
              })
              .custom(validateLink)
              .custom((_value, ctx) =>
                validateCallToActionLink(
                  ctx.parent as CallToActionValue | undefined,
                  "href",
                ),
              ),
        }),
      ],
    }),
  ],
  preview: {
    select: articlePreviewSelect,
    prepare: prepareArticlePreview,
  },
});
