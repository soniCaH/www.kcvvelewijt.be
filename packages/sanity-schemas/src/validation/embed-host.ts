// Matches `https://<host>[/...]` where <host> is any valid hostname.
// Deliberately avoids `new URL()` so the schema package can stay on the
// ES2017 lib without pulling in the DOM types.
const HTTPS_URL_RE = /^https:\/\/([^/?#]+)(?:[/?#]|$)/i

/** The lower-cased host of an `https://` URL, or `null` when it is no such URL. */
export const extractEmbedHost = (raw: string): string | null => {
  const match = HTTPS_URL_RE.exec(raw)
  return match ? match[1].toLowerCase() : null
}
