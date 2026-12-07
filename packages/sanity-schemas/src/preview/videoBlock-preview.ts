/**
 * Sanity preview select + prepare for `videoBlock`: the embed URL with its host, else the uploaded
 * file's name and size.
 */

// Matches `https://<host>[/...]` where <host> is any valid hostname.
// Deliberately avoids `new URL()` so the schema package can stay on the
// ES2017 lib without pulling in the DOM types.
const HTTPS_URL_RE = /^https:\/\/([^/?#]+)(?:[/?#]|$)/i

/** The lower-cased host of an `https://` URL, or `null` when it is no such URL. */
export const extractHost = (raw: string): string | null => {
  const match = HTTPS_URL_RE.exec(raw)
  return match ? match[1].toLowerCase() : null
}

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
    const host = (extractHost(embedUrl) ?? 'embed').replace(/^www\./, '')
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
