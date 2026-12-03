import {defineArrayMember, defineField, defineType} from 'sanity'
import {DocumentPdfIcon} from '@sanity/icons/DocumentPdf'
import {linkAnnotation} from './blocks/link-annotation'

/** Longest "Voor wie" label that still fits on one line in the green pill on desktop. */
const DOCUMENT_AUDIENCE_MAX = 40

/**
 * One policy document on a Page: its title, who it is for, a short intro, the
 * PDF and its page count. Only valid inside `documentGroup.documents`.
 * `extra` is optional content under the intro; a card that has it spans the
 * full width of the group, so there is no separate width setting.
 */
export const documentCard = defineType({
  name: 'documentCard',
  title: 'Document',
  type: 'object',
  icon: DocumentPdfIcon,
  fields: [
    defineField({
      name: 'title',
      title: 'Titel',
      type: 'string',
      description:
        'De naam van het document, bijv. "Intern reglement jeugd". Verschijnt als kop van de kaart.',
      validation: (r) => r.required().error('Verplicht. Zonder titel heeft de kaart geen kop.'),
    }),
    defineField({
      name: 'audience',
      title: 'Voor wie',
      type: 'string',
      description: `Voor wie het document bedoeld is, bijv. "Jeugdspelers en ouders". Verschijnt als groen label boven de titel. Maximaal ${DOCUMENT_AUDIENCE_MAX} tekens, zodat het label op één regel blijft.`,
      validation: (r) =>
        r
          .required()
          .max(DOCUMENT_AUDIENCE_MAX)
          .error(
            `Verplicht, en maximaal ${DOCUMENT_AUDIENCE_MAX} tekens. Anders past het label niet op één regel.`,
          ),
    }),
    defineField({
      name: 'intro',
      title: 'Inleiding',
      type: 'array',
      description:
        'Een korte uitleg bij het document: waarover gaat het, wat vind je erin? Gewone tekst met eventueel links (ook naar een pagina op de site, bijv. /hulp#sportongeval).',
      of: [
        defineArrayMember({
          type: 'block',
          styles: [{title: 'Normaal', value: 'normal'}],
          lists: [],
          marks: {decorators: [], annotations: [linkAnnotation()]},
        }),
      ],
      validation: (r) => r.required().min(1).error('Verplicht. Zonder inleiding weet niemand wat in het document staat.'),
    }),
    defineField({
      name: 'file',
      title: 'Bestand (PDF)',
      type: 'file',
      options: {accept: 'application/pdf'},
      description: 'Het PDF-bestand dat de knop "Download" opent. Alleen PDF.',
      validation: (r) => r.required().error('Verplicht. Zonder bestand heeft de knop niets om te openen.'),
    }),
    defineField({
      name: 'pageCount',
      title: 'Aantal bladen',
      type: 'number',
      description:
        'Het aantal bladen van de PDF. Verschijnt onderaan de kaart als "PDF · 4 BLADEN".',
      validation: (r) =>
        r
          .required()
          .integer()
          .min(1)
          .error('Verplicht: een geheel getal van minstens 1.'),
    }),
    defineField({
      name: 'extra',
      title: 'Extra inhoud',
      type: 'array',
      description:
        'Optioneel: extra tekst onder de inleiding, bijv. een lijst met afspraken. Een kaart met extra inhoud neemt de volle breedte van de groep in. Laat leeg voor een gewone kaart.',
      of: [
        defineArrayMember({
          type: 'block',
          styles: [
            {title: 'Normaal', value: 'normal'},
            {title: 'Tussenkop', value: 'h4'},
          ],
          lists: [{title: 'Opsomming', value: 'bullet'}],
          marks: {decorators: [], annotations: [linkAnnotation()]},
        }),
      ],
    }),
  ],
  preview: {
    select: {title: 'title', audience: 'audience', pageCount: 'pageCount'},
    prepare({title, audience, pageCount}: {title?: string; audience?: string; pageCount?: number}) {
      const pages = pageCount === undefined ? undefined : `${pageCount} ${pageCount === 1 ? 'blad' : 'bladen'}`
      return {
        title: title ?? 'Document',
        subtitle: [audience, pages].filter(Boolean).join(' · '),
      }
    },
  },
})
