import {at, patch, set, unset} from 'sanity/migrate'

/**
 * The shared logic of three migrations that give a generic image field a name that says what the picture is (#4001,
 * ledger row R33): `banner.image` → `bannerImage`, `jeugdLandingPage.editorialCards[].image` →
 * `backgroundImage`, and `articleImage.image` → `bodyImage` (the image block in the body of an
 * article or a page).
 *
 * Each patch is pinned to the `_rev` the migration read, so an edit made between the read and the
 * write fails that one document instead of being overwritten.
 *
 * Idempotent: a document without the old field gives no patch. When an editor already filled the
 * new field, it is kept and only the old field goes.
 *
 * Each migration, with its own test, is a module beside this one (`rename-banner-image.ts`,
 * `rename-jeugd-background-image.ts`, `rename-article-body-image.ts`). Run order and commands: the
 * facades in `apps/studio-staging/migrations/` and
 * `apps/studio/migrations/`, and the body of the pull request that closes #4001.
 */
export interface RevisionedDoc {
  _id: string
  _rev: string
}

export interface Keyed {
  _key?: string
  _type?: string
  [field: string]: unknown
}

type NodePatch = ReturnType<typeof at>

// Moves `from` to `to` on one object; `path` is the object's path in the document ('' = the root).
export const renameAt = (path: string, value: Keyed, from: string, to: string): NodePatch[] => {
  if (value[from] === undefined) return []
  const prefix = path === '' ? '' : `${path}.`
  const move = value[to] === undefined ? [at(`${prefix}${to}`, set(value[from]))] : []
  return [...move, at(`${prefix}${from}`, unset())]
}

export const renameInArray = (
  field: string,
  items: unknown,
  keep: (item: Keyed) => boolean,
  from: string,
  to: string,
): NodePatch[] =>
  (Array.isArray(items) ? (items as Keyed[]) : [])
    .filter((item) => typeof item?._key === 'string' && keep(item))
    .flatMap((item) => renameAt(`${field}[_key=="${item._key}"]`, item, from, to))

export const pinned = (doc: RevisionedDoc, patches: NodePatch[]) =>
  patches.length > 0 ? patch(doc._id, patches, {ifRevision: doc._rev}) : undefined
