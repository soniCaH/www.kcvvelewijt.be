import {defineField, defineType} from 'sanity'
import {validateRespondentKey} from './validation/respondent-key'

export const qaPair = defineType({
  name: 'qaPair',
  title: 'Q&A pair',
  type: 'object',
  fields: [
    defineField({
      name: 'question',
      title: 'Question',
      type: 'string',
      validation: (r) => [
        r.required().error('Verplicht. Zonder vraag heeft het antwoord geen kop in het interview.'),
        r.max(240),
      ],
    }),
    defineField({
      name: 'respondents',
      title: 'Respondents',
      description:
        'Eén of meerdere sprekers met elk hun eigen antwoord. Voor een gewoon Q&A: één respondent. Voor een duo-vraag: voeg meerdere toe.',
      type: 'array',
      of: [{type: 'qaPairRespondent'}],
      // Seed one respondent so a new pair is answer-ready without an extra
      // "Add respondent" click (#2277). Editors add more only for duos/panels.
      initialValue: [{_type: 'qaPairRespondent', _key: 'respondent-0'}],
      validation: (r) =>
        r
          .required()
          .min(1)
          .error('Verplicht. Voeg minstens één respondent toe, anders heeft de vraag geen antwoord.')
          .custom((val, ctx) => {
            // Re-run the legacy respondent-key validator per entry: the
            // `key`/`quote` tags still gate the "respondent required"
            // rule when the article has 2+ subjects.
            if (!Array.isArray(val) || val.length === 0) return true
            const document = ctx.document as
              | {articleType?: string; subjects?: Array<{_key?: string}>}
              | undefined
            const parent = ctx.parent as {tag?: string} | undefined
            const errors: Array<{message: string; path: [number, 'respondentKey']}> = []
            for (const [i, entry] of val.entries()) {
              const e = entry as {respondentKey?: unknown} | undefined
              const result = validateRespondentKey(e?.respondentKey, {
                parent,
                document,
              })
              if (typeof result === 'string') {
                errors.push({
                  message: result,
                  path: [i, 'respondentKey'],
                })
              }
            }
            return errors.length > 0 ? errors : true
          }),
    }),
    defineField({
      name: 'tag',
      title: 'Tag',
      type: 'string',
      options: {
        list: [
          {title: 'Standard', value: 'standard'},
          {title: 'Key quote', value: 'key'},
          {title: 'Standalone quote', value: 'quote'},
          {title: 'Rapid-fire', value: 'rapid-fire'},
        ],
      },
      initialValue: 'standard',
    }),
  ],
  preview: {
    select: {question: 'question', tag: 'tag'},
    prepare({question, tag}) {
      return {
        title: question ?? 'Naamloos Q&A-paar',
        // Distinguish an explicitly-set `standard` from an unset tag so
        // editors can see at a glance whether the field has been touched.
        subtitle: tag ? `Tag: ${tag}` : 'Tag: — (defaults to standard)',
      }
    },
  },
})
