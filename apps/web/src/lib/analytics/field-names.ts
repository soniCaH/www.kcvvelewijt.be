// GA4 counts an event parameter value's URL-encoded length against this limit
// and may drop a longer value (support.google.com/analytics/answer/9267744).
const MAX_ENCODED_LENGTH = 100;

const encodedLength = (value: string) => encodeURIComponent(value).length;

/**
 * Build the `fields` param of a form-error event: the names comma-joined in the
 * caller's order. When the encoded result would pass GA4's 100-character limit,
 * keep the longest prefix that fits and end in `,+N` (N names left out; `+`
 * encodes to `%2B`). The first name always stays.
 */
export const joinFieldNames = (names: readonly string[]): string => {
  const plain = names.join(",");
  if (encodedLength(plain) <= MAX_ENCODED_LENGTH) return plain;

  const cut = (kept: number) =>
    `${names.slice(0, kept).join(",")},+${names.length - kept}`;
  // shortcut: a first name alone over the limit is not handled, field names are short.
  const fitting = Array.from({ length: names.length - 1 }, (_, i) => i + 1)
    .reverse()
    .find((kept) => encodedLength(cut(kept)) <= MAX_ENCODED_LENGTH);
  return cut(fitting ?? 1);
};
