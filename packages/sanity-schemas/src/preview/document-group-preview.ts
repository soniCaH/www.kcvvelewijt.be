import {countLabel} from './count-label'

/** Sanity preview select + prepare for `documentGroup` (#3911): the heading and the number of cards. */
export const documentGroupPreviewSelect = {
  title: 'title',
  documents: 'documents',
}

interface DocumentGroupPreviewSelection {
  title?: string
  documents?: unknown[]
}

export const prepareDocumentGroupPreview = ({title, documents}: DocumentGroupPreviewSelection) => {
  return {
    title: title ?? 'Documentengroep',
    subtitle: countLabel(documents?.length ?? 0, 'document', 'documenten'),
  }
}
