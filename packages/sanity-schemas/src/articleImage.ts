import {defineField, defineType} from 'sanity'

export const articleImage = defineType({
  name: 'articleImage',
  title: 'Image',
  type: 'object',
  fields: [
    defineField({
      name: 'bodyImage',
      title: 'Image',
      type: 'image',
      options: {hotspot: true},
      validation: (r) =>
        r.required().error('Verplicht. Zonder afbeelding is er niets om in het artikel te tonen.'),
    }),
    defineField({
      name: 'alt',
      title: 'Alt text',
      type: 'string',
      description: 'Beschrijf de afbeelding voor toegankelijkheid (schermlezers) en SEO.',
      validation: (r) =>
        r.required().warning('Geef een beschrijvende alt-tekst voor toegankelijkheid.'),
    }),
    defineField({
      name: 'width',
      title: 'Width',
      type: 'string',
      description:
        'Breedte van de afbeelding in het artikel. `prose` = standaard tekstbreedte; `wide` = breder dan tekst (1040px); `bleed` = volledige schermbreedte.',
      options: {list: ['prose', 'wide', 'bleed']},
      initialValue: 'prose',
    }),
  ],
  preview: {
    select: {title: 'alt', media: 'bodyImage'},
    prepare({title, media}) {
      return {title: title ?? 'Image', media}
    },
  },
})
