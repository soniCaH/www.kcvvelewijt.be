import {defineMigration} from 'sanity/migrate'
import {renameAt, type Keyed, pinned, type RevisionedDoc} from './rename-image-fields'

// #4001 (ledger row R33). The shared rename logic is in `rename-image-fields.ts`.
export const migrateBannerImage = (doc: RevisionedDoc & Keyed) =>
  pinned(doc, renameAt('', doc, 'image', 'bannerImage'))

export default defineMigration({
  title: 'Rename banner.image to bannerImage (#4001)',
  documentTypes: ['banner'],
  migrate: {
    document: (doc) => migrateBannerImage(doc as RevisionedDoc & Keyed),
  },
})
