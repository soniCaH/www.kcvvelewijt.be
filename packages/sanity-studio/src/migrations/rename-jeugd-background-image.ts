import {defineMigration} from 'sanity/migrate'
import {type MigratedDoc, renameImageFieldInArray} from './rename-image-fields'

// #4001 (ledger row R33). The shared rename logic is in `rename-image-fields.ts`.
export const migrateJeugdBackgroundImage = (doc: MigratedDoc) =>
  renameImageFieldInArray(doc, 'editorialCards', 'backgroundImage')

export default defineMigration({
  title: 'Rename jeugdLandingPage card image to backgroundImage (#4001)',
  documentTypes: ['jeugdLandingPage'],
  migrate: {document: migrateJeugdBackgroundImage},
})
