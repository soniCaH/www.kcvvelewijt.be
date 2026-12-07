import {defineField, defineType} from 'sanity'

export const qaBlock = defineType({
  name: 'qaBlock',
  title: 'Q&A',
  type: 'object',
  fields: [
    defineField({
      name: 'pairs',
      title: 'Pairs',
      type: 'array',
      of: [{type: 'qaPair'}],
      // Seed one ready-to-fill pair (with its one respondent) when a Q&A block
      // is inserted, so the editor lands on question + answer, not an empty
      // array (#2277).
      initialValue: [
        {
          _type: 'qaPair',
          _key: 'pair-0',
          tag: 'standard',
          respondents: [{_type: 'qaPairRespondent', _key: 'respondent-0'}],
        },
      ],
      validation: (r) => r.min(1).error('Minstens één Q&A-paar vereist.'),
    }),
    defineField({
      name: 'groupAtTail',
      title: 'Onderaan groeperen',
      type: 'boolean',
      description:
        'Groepeer deze Q&A onderaan het artikel in plaats van in de tekstvloei.',
      initialValue: false,
    }),
  ],
  preview: {
    select: {pairs: 'pairs'},
    prepare({pairs}) {
      const count = Array.isArray(pairs) ? pairs.length : 0
      return {
        title: 'Q&A block',
        subtitle: `${count} pair${count === 1 ? '' : 's'}`,
      }
    },
  },
})
