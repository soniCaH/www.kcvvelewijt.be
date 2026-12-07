import {defineField, defineType} from 'sanity'
import {DocumentIcon} from '@sanity/icons/Document'

export const fileAttachment = defineType({
  name: 'fileAttachment',
  title: 'File attachment',
  type: 'object',
  icon: DocumentIcon,
  fields: [
    defineField({
      name: 'file',
      title: 'File',
      type: 'file',
      validation: (r) =>
        r.required().error('Verplicht. Zonder bestand heeft de downloadknop niets om aan te bieden.'),
    }),
    defineField({
      name: 'label',
      title: 'Button label',
      type: 'string',
      description: 'Text shown on the download button, e.g. "Download trainingsschema (PPT)"',
      validation: (r) =>
        r.required().error('Verplicht. Zonder tekst is de downloadknop een lege knop.'),
    }),
  ],
  preview: {
    select: {label: 'label'},
    prepare({label}: {label?: string}) {
      return {title: label ?? 'File attachment'}
    },
  },
})
