import {defineField, defineType} from 'sanity'
import {prepareSubjectPreview, subjectPreviewSelect} from './preview/subject-preview'

/**
 * Discriminated union describing the person attributed to an interview
 * (`article.subject`). Used by the `key` and `quote` qaBlock treatments and
 * the Phase 3 interview hero. Sanity Studio conditionally shows only the
 * branch fields matching the selected `kind`.
 */
export const subject = defineType({
  name: 'subject',
  title: 'Subject',
  type: 'object',
  fields: [
    defineField({
      name: 'kind',
      title: 'Subject kind',
      type: 'string',
      options: {
        list: [
          {title: 'KCVV Player', value: 'player'},
          {title: 'Staff member', value: 'staff'},
          {title: 'Custom (not in squad)', value: 'custom'},
        ],
        layout: 'radio',
      },
      initialValue: 'player',
      validation: (r) =>
        r.required().error('Verplicht. Zonder soort weet het artikel niet of de persoon een speler, staflid of gast is.'),
    }),

    defineField({
      name: 'playerRef',
      title: 'Player',
      type: 'reference',
      to: [{type: 'player'}],
      hidden: ({parent}) => parent?.kind !== 'player',
      validation: (r) =>
        r.custom((val, ctx) => {
          const parent = ctx.parent as {kind?: string} | undefined
          return parent?.kind === 'player' && !val ? 'Verplicht' : true
        }),
    }),

    defineField({
      name: 'staffRef',
      title: 'Staff member',
      type: 'reference',
      to: [{type: 'staffMember'}],
      hidden: ({parent}) => parent?.kind !== 'staff',
      validation: (r) =>
        r.custom((val, ctx) => {
          const parent = ctx.parent as {kind?: string} | undefined
          return parent?.kind === 'staff' && !val ? 'Verplicht' : true
        }),
    }),

    defineField({
      name: 'customName',
      title: 'Name',
      type: 'string',
      hidden: ({parent}) => parent?.kind !== 'custom',
      validation: (r) =>
        r.custom((val, ctx) => {
          const parent = ctx.parent as {kind?: string} | undefined
          return parent?.kind === 'custom' && !val ? 'Verplicht' : true
        }),
    }),
    defineField({
      name: 'customPhoto',
      title: 'Photo',
      type: 'image',
      options: {hotspot: true},
      hidden: ({parent}) => parent?.kind !== 'custom',
      validation: (r) =>
        r.custom((val, ctx) => {
          const parent = ctx.parent as {kind?: string} | undefined
          return parent?.kind === 'custom' && !val
            ? 'Een foto is verplicht voor aangepaste personen — QaPairKey toont een portretkolom die anders leeg blijft.'
            : true
        }),
    }),
    defineField({
      name: 'customRole',
      title: 'Role',
      type: 'string',
      description: 'Bijv. "Trainer tegenstander", "Supporter", "Oud-speler"',
      hidden: ({parent}) => parent?.kind !== 'custom',
    }),
  ],
  preview: {select: subjectPreviewSelect, prepare: prepareSubjectPreview},
})
