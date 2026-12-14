import {defineMigration} from 'sanity/migrate'
import {pinned, renameInArray, type RevisionedDoc} from './rename-image-fields'

// #4001 (ledger row R33). The shared rename logic is in `rename-image-fields.ts`.
export const migrateJeugdBackgroundImage = (doc: RevisionedDoc & {editorialCards?: unknown}) =>
  pinned(
    doc,
    renameInArray('editorialCards', doc.editorialCards, () => true, 'image', 'backgroundImage'),
  )

export default defineMigration({
  title: 'Rename jeugdLandingPage card image to backgroundImage (#4001)',
  documentTypes: ['jeugdLandingPage'],
  migrate: {
    document: (doc) => migrateJeugdBackgroundImage(doc as RevisionedDoc),
  },
})
