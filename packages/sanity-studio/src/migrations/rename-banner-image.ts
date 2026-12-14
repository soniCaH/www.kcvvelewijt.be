import {defineMigration} from 'sanity/migrate'
import {type MigratedDoc, renameImageField} from './rename-image-fields'

// #4001 (ledger row R33). The shared rename logic is in `rename-image-fields.ts`.
export const migrateBannerImage = (doc: MigratedDoc) => renameImageField(doc, 'bannerImage')

export default defineMigration({
  title: 'Rename banner.image to bannerImage (#4001)',
  documentTypes: ['banner'],
  migrate: {document: migrateBannerImage},
})
