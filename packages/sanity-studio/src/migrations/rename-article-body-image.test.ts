import {at, patch, set, unset} from 'sanity/migrate'
import {describe, expect, it} from 'vitest'
import {migrateArticleBodyImage} from './rename-article-body-image'

const img = {
  _type: 'image',
  asset: {_type: 'reference', _ref: 'image-abc-10x10-png'},
}
const pin = {ifRevision: 'rev-1'}

describe('migrateArticleBodyImage', () => {
  it('moves image to bodyImage on articleImage blocks only', () => {
    const doc = {
      _id: 'a-1',
      _rev: 'rev-1',
      body: [
        {_key: 'k1', _type: 'articleImage', image: img, alt: 'x'},
        {_key: 'k2', _type: 'block'},
        {_key: 'k3', _type: 'someOtherBlock', image: img},
      ],
    }
    expect(migrateArticleBodyImage(doc)).toEqual(
      patch(
        'a-1',
        [at('body[_key=="k1"].bodyImage', set(img)), at('body[_key=="k1"].image', unset())],
        pin,
      ),
    )
  })

  it('returns undefined for a document with no body', () => {
    expect(migrateArticleBodyImage({_id: 'a-1', _rev: 'rev-1'})).toBeUndefined()
  })
})
