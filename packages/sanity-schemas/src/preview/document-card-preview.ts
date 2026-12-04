import {countLabel} from './count-label'

/** Sanity preview select + prepare for `documentCard` (#3911): the title, then "voor wie" and the page count. */
export const documentCardPreviewSelect = {
  title: 'title',
  audience: 'audience',
  pageCount: 'pageCount',
}

interface DocumentCardPreviewSelection {
  title?: string
  audience?: string
  pageCount?: number
}

export const prepareDocumentCardPreview = ({
  title,
  audience,
  pageCount,
}: DocumentCardPreviewSelection) => {
  const pages = pageCount === undefined ? undefined : countLabel(pageCount, 'blad', 'bladen')
  return {
    title: title ?? 'Document',
    subtitle: [audience, pages].filter(Boolean).join(' · '),
  }
}
