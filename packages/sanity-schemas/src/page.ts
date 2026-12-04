import {defineField, defineType} from 'sanity'
import {linkAnnotation} from './blocks/link-annotation'
import {validateClosingCtaEmphasis, validateClosingCtaRequired} from './validation/closing-cta'
import type {ClosingCtaValue} from './validation/closing-cta'
import {validateLink} from './validation/link'

export const page = defineType({
  name: 'page',
  title: 'Page',
  type: 'document',
  // Editor-UX rework groups (#1508). `inhoud` is the default tab.
  groups: [
    {name: 'inhoud', title: 'Inhoud', default: true},
    {name: 'seo', title: 'SEO'},
  ],
  fields: [
    defineField({
      name: 'title',
      title: 'Title',
      type: 'string',
      group: 'inhoud',
      description:
        'De titel van de pagina (bijv. "Praktische info" of "Geschiedenis"). Wordt als hoofdtitel bovenaan de pagina getoond en in de browsertab.',
      validation: (r) =>
        r.required().error('Verplicht. Zonder titel heeft de pagina geen kop en geen bruikbare browsertitel.'),
    }),
    defineField({
      name: 'slug',
      title: 'Slug',
      type: 'slug',
      group: 'inhoud',
      options: {source: 'title'},
      description:
        'Het URL-pad van de pagina (`/club/{slug}`). Eens gepubliceerd: niet meer wijzigen — externe links breken anders. Klik "Generate" om hem uit de titel af te leiden.',
      validation: (r) =>
        r.required().error(
          'Verplicht. De slug bepaalt de URL waarop de pagina bereikbaar is — zonder slug verschijnt ze niet op de site.',
        ),
    }),
    defineField({
      name: 'heroImage',
      title: 'Hero image',
      type: 'image',
      group: 'inhoud',
      options: {hotspot: true},
      description:
        'Optionele bannerafbeelding bovenaan de pagina. Wordt in kleur en volle breedte getoond. Zonder afbeelding start de pagina meteen met de titel en de tekst.',
    }),
    defineField({
      name: 'body',
      title: 'Body',
      type: 'array',
      group: 'inhoud',
      // Styles match article.body: H1 is dropped so the page title stays the
      // only <h1>. H2 renders as the section divider; H3–H6 as plain
      // subheadings (all serialized in <ArticleBody>). Lists keep their
      // bullet+number defaults (now serialized).
      of: [
        {
          type: 'block',
          styles: [
            {title: 'Normaal', value: 'normal'},
            {title: 'Tussentitel (groene divider)', value: 'h2'},
            {title: 'Kop 3', value: 'h3'},
            {title: 'Kop 4', value: 'h4'},
            {title: 'Kop 5', value: 'h5'},
            {title: 'Kop 6', value: 'h6'},
            {title: 'Citaat', value: 'blockquote'},
          ],
          // Same `link` annotation as article.body: Sanity's default one rejects
          // relative hrefs, so an internal link (/club/cashless/voorwaarden, #3569)
          // would block publishing. No `internalLink` here — pages don't carry it.
          marks: {annotations: [linkAnnotation()]},
        },
        {type: 'articleImage'},
        {type: 'fileAttachment'},
        {type: 'documentGroup'},
        {type: 'infoBox'},
      ],
      description:
        'De inhoud van de pagina: opgemaakte tekst, afbeeldingen en bijlagen (bijv. een PDF met reglement). Dit is wat bezoekers als hoofdtekst lezen. "Tussentitel" toont een groene divider. Voor een pagina met meerdere documenten: gebruik "Documentengroep" (kaarten met PDF, bladen en uitleg) en eventueel een "Uitgelicht kader".',
    }),
    defineField({
      name: 'closingCta',
      title: 'Afsluitende oproep',
      type: 'object',
      group: 'inhoud',
      description:
        'Optioneel: een brede groene band onder aan de pagina met kop, tekst en knop (dezelfde band als op /jeugd en /sponsors). Laat alles leeg voor een pagina zonder band. Vul je één veld in, dan zijn ze allemaal verplicht.',
      fields: [
        defineField({
          name: 'heading',
          title: 'Kop',
          type: 'string',
          description: 'De koptekst van de band, bijv. "Staat je vraag er niet bij?". Verschijnt groot en cursief.',
          validation: (r) =>
            r.custom((value, ctx) =>
              validateClosingCtaRequired(
                ctx.parent as ClosingCtaValue | undefined,
                value,
                'Verplicht. Je vulde een afsluitende oproep in, dus alle velden zijn nodig: zonder kop heeft de band geen kop.',
              ),
            ),
        }),
        defineField({
          name: 'emphasis',
          title: 'Accentwoord',
          type: 'string',
          description:
            'Optioneel: een woord of korte reeks uit de kop die geel geaccentueerd wordt. Moet letterlijk voorkomen in de kop hierboven.',
          validation: (r) =>
            r.custom((value, ctx) =>
              validateClosingCtaEmphasis(ctx.parent as ClosingCtaValue | undefined, value),
            ),
        }),
        defineField({
          name: 'lead',
          title: 'Tekst',
          type: 'string',
          description: 'Eén regel onder de kop, bijv. "Op de hulppagina vind je altijd de juiste persoon.".',
          validation: (r) =>
            r.custom((value, ctx) =>
              validateClosingCtaRequired(
                ctx.parent as ClosingCtaValue | undefined,
                value,
                'Verplicht. Je vulde een afsluitende oproep in, dus alle velden zijn nodig: zonder tekst blijft de band leeg onder de kop.',
              ),
            ),
        }),
        defineField({
          name: 'buttonLabel',
          title: 'Knoptekst',
          type: 'string',
          description: 'Tekst op de knop, bijv. "Naar de hulppagina".',
          validation: (r) =>
            r.custom((value, ctx) =>
              validateClosingCtaRequired(
                ctx.parent as ClosingCtaValue | undefined,
                value,
                'Verplicht. Je vulde een afsluitende oproep in, dus alle velden zijn nodig: zonder knoptekst heeft de knop geen label.',
              ),
            ),
        }),
        defineField({
          name: 'href',
          title: 'Link',
          type: 'url',
          description:
            'Waar de knop naartoe leidt: een pad op de site (bijv. /hulp) of een volledige link (https://…).',
          validation: (r) =>
            r
              .uri({allowRelative: true, scheme: ['http', 'https', 'mailto', 'tel']})
              .custom((value, ctx) => {
                const required = validateClosingCtaRequired(
                  ctx.parent as ClosingCtaValue | undefined,
                  value,
                  'Verplicht. Je vulde een afsluitende oproep in, dus alle velden zijn nodig: zonder link doet de knop niets.',
                )
                return required === true ? validateLink(value) : required
              }),
        }),
      ],
    }),
    defineField({
      name: 'metaDescription',
      title: 'Meta description',
      type: 'string',
      group: 'seo',
      description:
        'Optionele SEO-omschrijving (max. 160 tekens). Verschijnt in Google-zoekresultaten en bij het delen op sociale media. Laat leeg om automatisch terug te vallen op het begin van de tekst.',
      validation: (r) => r.max(160),
    }),
    defineField({
      name: 'ogImage',
      title: 'OG image',
      type: 'image',
      group: 'seo',
      description:
        'Optionele afbeelding voor het delen op sociale media (Open Graph). Valt terug op de hero-afbeelding als dit leeg blijft. Gebruik bij voorkeur een liggende afbeelding van 1200×630 pixels.',
      options: {hotspot: true},
    }),
  ],
  preview: {
    select: {title: 'title', media: 'heroImage', subtitle: 'slug.current'},
  },
})
