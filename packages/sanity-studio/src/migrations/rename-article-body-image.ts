import {defineMigration} from 'sanity/migrate'
import {type MigratedDoc, renameImageFieldInArray} from './rename-image-fields'

// #4001 (ledger row R33). The shared rename logic is in `rename-image-fields.ts`.
export const migrateArticleBodyImage = (doc: MigratedDoc) =>
  renameImageFieldInArray(doc, 'body', 'bodyImage', 'articleImage')

export default defineMigration({
  title: 'Rename articleImage.image to bodyImage in article and page bodies (#4001)',
  documentTypes: ['article', 'page'],
  migrate: {document: migrateArticleBodyImage},
})
