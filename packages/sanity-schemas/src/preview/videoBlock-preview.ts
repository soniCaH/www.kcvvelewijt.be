import {extractEmbedHost} from '../validation/embed-host'

/**
 * Sanity preview select + prepare for `videoBlock`: the embed URL with its host, else the uploaded
 * file's name and size.
 */

export const videoBlockPreviewSelect = {
  originalFilename: 'uploadedFile.asset.originalFilename',
  size: 'uploadedFile.asset.size',
  embedUrl: 'embedUrl',
}

interface VideoBlockPreviewSelection {
  originalFilename?: unknown
  size?: unknown
  embedUrl?: unknown
}

export const prepareVideoBlockPreview = ({
  originalFilename,
  size,
  embedUrl,
}: VideoBlockPreviewSelection) => {
  if (typeof embedUrl === 'string' && embedUrl.length > 0) {
    const host = (extractEmbedHost(embedUrl) ?? 'embed').replace(/^www\./, '')
    return {title: embedUrl, subtitle: `Video — embed (${host})`}
  }
  const title =
    typeof originalFilename === 'string' && originalFilename.length > 0
      ? originalFilename
      : 'Video (geen bestand geüpload)'
  const subtitle =
    typeof size === 'number' && size > 0
      ? `Video — upload · ${(size / 1024 / 1024).toFixed(1)} MB`
      : 'Video — upload'
  return {title, subtitle}
}
