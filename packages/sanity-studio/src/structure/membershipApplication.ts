import {AddCircleIcon} from '@sanity/icons/AddCircle'
import {CheckmarkCircleIcon} from '@sanity/icons/CheckmarkCircle'
import {CloseCircleIcon} from '@sanity/icons/CloseCircle'
import {CommentIcon} from '@sanity/icons/Comment'
import {EnvelopeIcon} from '@sanity/icons/Envelope'
import type {StructureBuilder} from 'sanity/structure'

const STATUSES = [
  {title: 'Nieuw', value: 'new', icon: AddCircleIcon},
  {title: 'Gecontacteerd', value: 'contacted', icon: CommentIcon},
  {title: 'Goedgekeurd', value: 'approved', icon: CheckmarkCircleIcon},
  {title: 'Afgewezen', value: 'rejected', icon: CloseCircleIcon},
] as const

const NEWEST_FIRST = [{field: 'submittedAt', direction: 'desc'}] as const

/**
 * Interesse desk structure: all applications plus one filter view per
 * status. Mirrors the feedback section's filter-chip pattern. Labels in Dutch.
 */
export const membershipApplicationStructure = (S: StructureBuilder) => {
  return S.listItem()
    .title('Interesse')
    .icon(EnvelopeIcon)
    .child(
      S.list()
        .title('Interesse')
        .items([
          S.listItem()
            .title('Alle interesseaanvragen')
            .child(
              S.documentList()
                .title('Alle interesseaanvragen')
                .filter('_type == "membershipApplication"')
                .defaultOrdering([...NEWEST_FIRST]),
            ),
          S.divider(),
          ...STATUSES.map(({title, value, icon}) =>
            S.listItem()
              .title(title)
              .icon(icon)
              .child(
                S.documentList()
                  .title(title)
                  .filter('_type == "membershipApplication" && status == $status')
                  .params({status: value})
                  .defaultOrdering([...NEWEST_FIRST]),
              ),
          ),
        ]),
    )
}
