import {at, patch, set, unset} from 'sanity/migrate'
import {describe, expect, it} from 'vitest'
import {migrateJeugdBackgroundImage} from './rename-jeugd-background-image'

const img = {
  _type: 'image',
  asset: {_type: 'reference', _ref: 'image-abc-10x10-png'},
}
const pin = {ifRevision: 'rev-1'}

describe('migrateJeugdBackgroundImage', () => {
  it('moves each card image to backgroundImage by card key', () => {
    const doc = {
      _id: 'jeugdLandingPage',
      _rev: 'rev-1',
      editorialCards: [
        {_key: 'c1', image: img},
        {_key: 'c2', title: 'no picture'},
      ],
    }
    expect(migrateJeugdBackgroundImage(doc)).toEqual(
      patch(
        'jeugdLandingPage',
        [
          at('editorialCards[_key=="c1"].backgroundImage', set(img)),
          at('editorialCards[_key=="c1"].image', unset()),
        ],
        pin,
      ),
    )
  })

  it('returns undefined when no card holds the old field', () => {
    expect(
      migrateJeugdBackgroundImage({
        _id: 'j',
        _rev: 'rev-1',
        editorialCards: [{_key: 'c1'}],
      }),
    ).toBeUndefined()
  })
})
