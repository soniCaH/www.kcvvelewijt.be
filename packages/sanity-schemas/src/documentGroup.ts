import {defineArrayMember, defineField, defineType} from 'sanity'
import {DocumentsIcon} from '@sanity/icons/Documents'

/**
 * A titled group of `documentCard`s, shown wider than the text column: two
 * columns on desktop, one on the phone. A card that would stand alone in its
 * row spans both columns, so a group never shows an empty half row.
 */
export const documentGroup = defineType({
  name: 'documentGroup',
  title: 'Documentengroep',
  type: 'object',
  icon: DocumentsIcon,
  fields: [
    defineField({
      name: 'title',
      title: 'Titel',
      type: 'string',
      description:
        'De kop boven de groep, bijv. "Samen veilig en respectvol". Verschijnt groot, als sectiekop.',
      validation: (r) => r.required().error('Verplicht. Zonder titel heeft de groep geen kop.'),
    }),
    defineField({
      name: 'documents',
      title: 'Documenten',
      type: 'array',
      description:
        'De documenten van deze groep, in de volgorde waarin ze verschijnen. Op een computer staan ze in twee kolommen; een kaart die alleen op een rij zou staan, neemt de volle breedte.',
      of: [defineArrayMember({type: 'documentCard'})],
      validation: (r) => r.required().min(1).error('Voeg minstens één document toe.'),
    }),
  ],
  preview: {
    select: {title: 'title', documents: 'documents'},
    prepare({title, documents}: {title?: string; documents?: unknown[]}) {
      const count = documents?.length ?? 0
      return {
        title: title ?? 'Documentengroep',
        subtitle: `${count} ${count === 1 ? 'document' : 'documenten'}`,
      }
    },
  },
})
