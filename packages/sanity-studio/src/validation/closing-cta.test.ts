import {describe, expect, it} from 'vitest'
import {validateClosingCtaEmphasis, validateClosingCtaRequired} from '@kcvv/sanity-schemas'

describe('validateClosingCtaRequired', () => {
  it('passes an entirely empty closing call-to-action (the default: no band)', () => {
    expect(validateClosingCtaRequired(undefined, undefined, 'Verplicht')).toBe(true)
    expect(validateClosingCtaRequired({}, '', 'Verplicht')).toBe(true)
  })

  it('errors with the message once a sibling field is filled in', () => {
    expect(validateClosingCtaRequired({buttonLabel: 'Naar de hulppagina'}, undefined, 'Verplicht')).toBe(
      'Verplicht',
    )
    expect(validateClosingCtaRequired({href: '/hulp'}, '   ', 'Verplicht')).toBe('Verplicht')
  })

  it('passes the field that is filled in', () => {
    expect(validateClosingCtaRequired({heading: 'Kop'}, 'Kop', 'Verplicht')).toBe(true)
  })
})

describe('validateClosingCtaEmphasis', () => {
  it('passes when no emphasis is set', () => {
    expect(validateClosingCtaEmphasis({heading: 'Staat je vraag er niet bij?'}, undefined)).toBe(true)
    expect(validateClosingCtaEmphasis({heading: 'Kop'}, '  ')).toBe(true)
  })

  it('passes a literal substring of the heading, trimmed', () => {
    expect(validateClosingCtaEmphasis({heading: 'Staat je vraag er niet bij?'}, ' er niet bij ')).toBe(true)
  })

  it('errors when the emphasis is not in the heading', () => {
    expect(validateClosingCtaEmphasis({heading: 'Staat je vraag er niet bij?'}, 'vraag erbij')).toMatch(
      /letterlijk/,
    )
    expect(validateClosingCtaEmphasis({}, 'x')).toMatch(/letterlijk/)
  })
})
