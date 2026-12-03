import {defineArrayMember, defineField, defineType} from 'sanity'
import {InfoOutlineIcon} from '@sanity/icons/InfoOutline'
import {linkAnnotation} from './blocks/link-annotation'

/**
 * A dark green highlight box in the page body: one large italic line, smaller
 * text under it (bold and links allowed) and an optional icon.
 */
export const infoBox = defineType({
  name: 'infoBox',
  title: 'Uitgelicht kader',
  type: 'object',
  icon: InfoOutlineIcon,
  fields: [
    defineField({
      name: 'headline',
      title: 'Grote zin',
      type: 'text',
      rows: 3,
      description:
        'De zin die het kader opent. Verschijnt groot en cursief. Hou hem kort: één of twee zinnen.',
      validation: (r) => r.required().error('Verplicht. Zonder grote zin heeft het kader geen kop.'),
    }),
    defineField({
      name: 'body',
      title: 'Tekst',
      type: 'array',
      description:
        'Optioneel: kleinere tekst onder de grote zin. Vet en links kunnen. Links krijgen in het kader een onderlijning en een gele kleur, zodat ze opvallen.',
      of: [
        defineArrayMember({
          type: 'block',
          styles: [{title: 'Normaal', value: 'normal'}],
          lists: [],
          marks: {
            decorators: [{title: 'Vet', value: 'strong'}],
            annotations: [linkAnnotation()],
          },
        }),
      ],
    }),
    defineField({
      name: 'icon',
      title: 'Icoon',
      type: 'string',
      description: 'Optioneel icoon links van de tekst.',
      options: {
        list: [
          {title: 'Schild', value: 'shield'},
          {title: 'Geen icoon', value: 'none'},
        ],
        layout: 'radio',
      },
      initialValue: 'shield',
    }),
  ],
  preview: {
    select: {headline: 'headline'},
    prepare({headline}: {headline?: string}) {
      return {title: headline ?? 'Uitgelicht kader', subtitle: 'Uitgelicht kader'}
    },
  },
})
