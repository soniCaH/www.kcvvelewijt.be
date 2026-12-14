import {defineMigration} from 'sanity/migrate'
import {pinned, renameInArray, type RevisionedDoc} from './rename-image-fields'

// #4001 (ledger row R33). The shared rename logic is in `rename-image-fields.ts`.
export const migrateArticleBodyImage = (doc: RevisionedDoc & {body?: unknown}) =>
  pinned(
    doc,
    renameInArray(
      'body',
      doc.body,
      (block) => block._type === 'articleImage',
      'image',
      'bodyImage',
    ),
  )

export default defineMigration({
  title: 'Rename articleImage.image to bodyImage in article and page bodies (#4001)',
  documentTypes: ['article', 'page'],
  migrate: {document: (doc) => migrateArticleBodyImage(doc as RevisionedDoc)},
})
