import {at, type NodePatch, patch, set, unset} from 'sanity/migrate'

/**
 * The shared logic of three migrations that give a generic image field a name that says what the
 * picture is (#4001, ledger row R33): `banner.image` → `bannerImage`,
 * `jeugdLandingPage.editorialCards[].image` → `backgroundImage`, and `articleImage.image` →
 * `bodyImage` (the image block in the body of an article or a page).
 *
 * Each patch is pinned to the `_rev` the migration read, so an edit made between the read and the
 * write fails that one document instead of being overwritten.
 *
 * Idempotent: a document without the old field gives no patch. When an editor already filled the
 * new field, it is kept and only the old field goes.
 *
 * Each migration, with its own test, is a module beside this one (`rename-banner-image.ts`,
 * `rename-jeugd-background-image.ts`, `rename-article-body-image.ts`). Run order and commands: the
 * facades in `apps/studio-staging/migrations/` and `apps/studio/migrations/`, and the body of the
 * pull request that closes #4001.
 */
export interface MigratedDoc {
  _id: string
  _rev: string
  [field: string]: unknown
}

type Fields = Record<string, unknown>

const OLD = 'image'

// `prefix` is the object's path in the document followed by a dot, or '' for the document itself.
const renameOn = (prefix: string, value: Fields, to: string): NodePatch[] => {
  if (value[OLD] === undefined) return []
  const move = value[to] === undefined ? [at(`${prefix}${to}`, set(value[OLD]))] : []
  return [...move, at(`${prefix}${OLD}`, unset())]
}

const pinned = (doc: MigratedDoc, patches: NodePatch[]) =>
  patches.length > 0 ? patch(doc._id, patches, {ifRevision: doc._rev}) : undefined

export const renameImageField = (doc: MigratedDoc, to: string) => pinned(doc, renameOn('', doc, to))

// Renames the field on each keyed item of the array `field`; `type` keeps only items of that `_type`.
export const renameImageFieldInArray = (
  doc: MigratedDoc,
  field: string,
  to: string,
  type?: string,
) =>
  pinned(
    doc,
    (Array.isArray(doc[field]) ? (doc[field] as Fields[]) : [])
      .filter((item) => typeof item?._key === 'string' && (type === undefined || item._type === type))
      .flatMap((item) => renameOn(`${field}[_key=="${item._key}"].`, item, to)),
  )
