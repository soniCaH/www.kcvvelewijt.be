import {defineArrayMember, defineField} from 'sanity'
import {LinkIcon} from '@sanity/icons/Link'
import {validateLink} from '../validation/link'

/**
 * The `link` annotation every Page text field shares (`page.body`, the
 * `documentCard` and `infoBox` texts). Sanity's default one rejects relative
 * hrefs, so an internal link (`/hulp#sportongeval`) would block publishing.
 * No `internalLink` here — pages don't carry it. A factory, so every field owns
 * a fresh definition (same policy as `editorial-marks.ts`).
 */
export const linkAnnotation = () => {
  return defineArrayMember({
    name: 'link',
    title: 'Link',
    type: 'object',
    icon: LinkIcon,
    fields: [
      defineField({
        name: 'href',
        title: 'URL',
        type: 'url',
        // Two rules, so a bad URL keeps its own message instead of the required one.
        validation: (r) => [
          r
            .required()
            .error('Verplicht. Zonder adres is de link alleen gekleurde tekst die nergens naartoe leidt.'),
          r.uri({allowRelative: true, scheme: ['http', 'https', 'mailto', 'tel']}).custom(validateLink),
        ],
      }),
    ],
  })
}
