import {at, patch, set, unset} from 'sanity/migrate'
import {describe, expect, it} from 'vitest'
import {migrateBannerImage} from './rename-banner-image'

const img = {
  _type: 'image',
  asset: {_type: 'reference', _ref: 'image-abc-10x10-png'},
}
const pin = {ifRevision: 'rev-1'}

describe('migrateBannerImage', () => {
  it('moves image to bannerImage, pinned to the revision it read', () => {
    expect(migrateBannerImage({_id: 'b-1', _rev: 'rev-1', image: img})).toEqual(
      patch('b-1', [at('bannerImage', set(img)), at('image', unset())], pin),
    )
  })

  it('leaves a migrated banner alone', () => {
    expect(migrateBannerImage({_id: 'b-1', _rev: 'rev-1', bannerImage: img})).toBeUndefined()
  })

  it('keeps a bannerImage an editor already set and only drops the old field', () => {
    const editorPick = {
      ...img,
      asset: {_type: 'reference', _ref: 'image-new-10x10-png'},
    }
    expect(
      migrateBannerImage({
        _id: 'b-1',
        _rev: 'rev-1',
        image: img,
        bannerImage: editorPick,
      }),
    ).toEqual(patch('b-1', [at('image', unset())], pin))
  })
})
