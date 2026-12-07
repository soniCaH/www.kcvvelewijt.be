import {defineField, defineType} from 'sanity'
import {
  prepareQaPairRespondentPreview,
  qaPairRespondentPreviewSelect,
} from './preview/qa-pair-respondent-preview'

/**
 * One respondent's answer inside a qaPair. The 5.B.int data model
 * treats a qaPair as one question + one-or-more `respondents`, each
 * carrying their own respondent key + Portable Text answer.
 *
 * Validation on `respondentKey` is intentionally light here — the
 * outer qaPair's validator pulls `respondents[]` apart and reuses
 * `validateRespondentKey` against the article-level `subjects[]`
 * (where the `tag` lives) so we don't have to walk up the path here.
 */
export const qaPairRespondent = defineType({
  name: 'qaPairRespondent',
  title: 'Respondent',
  type: 'object',
  fields: [
    defineField({
      name: 'respondentKey',
      title: 'Respondent',
      description: 'Kies wie dit antwoord geeft (referentie naar article.subjects).',
      type: 'string',
    }),
    defineField({
      name: 'answer',
      title: 'Answer',
      type: 'array',
      of: [
        {
          type: 'block',
          // Design §6.1: answer is flat prose — no headings, no lists,
          // no images. Default marks (bold, italic, underline, code,
          // link) are retained.
          styles: [{title: 'Normal', value: 'normal'}],
          lists: [],
        },
      ],
      validation: (r) =>
        r.required().error('Verplicht. Zonder antwoord toont het interview enkel de vraag.'),
    }),
  ],
  preview: {
    select: qaPairRespondentPreviewSelect,
    prepare: prepareQaPairRespondentPreview,
  },
})
