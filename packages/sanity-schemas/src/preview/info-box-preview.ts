/** Sanity preview select + prepare for `infoBox` (#3911): the large line as the title. */
export const infoBoxPreviewSelect = {headline: 'headline'}

export const prepareInfoBoxPreview = ({headline}: {headline?: string}) => {
  return {title: headline ?? 'Uitgelicht kader', subtitle: 'Uitgelicht kader'}
}
