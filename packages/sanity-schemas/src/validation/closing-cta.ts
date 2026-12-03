const hasText = (value: unknown): boolean => typeof value === 'string' && value.trim().length > 0

/** `page.closingCta` as seen from inside its own object (`ctx.parent` of each sub-field). */
export interface ClosingCtaValue {
  heading?: string
  emphasis?: string
  lead?: string
  buttonLabel?: string
  href?: string
}

/**
 * `heading` / `lead` / `buttonLabel` / `href` share one rule: optional while the
 * object is untouched (no band on the page), required the moment any sibling is
 * filled in. A half-filled band must never publish.
 */
export const validateClosingCtaRequired = (
  cta: ClosingCtaValue | undefined,
  value: unknown,
  message: string,
): true | string => {
  const started = [cta?.heading, cta?.emphasis, cta?.lead, cta?.buttonLabel, cta?.href].some(hasText)
  if (!started) return true
  return hasText(value) ? true : message
}

/**
 * `emphasis` must be a literal substring of `heading` when set. Both sides are
 * trimmed, as `<CtaBand>`'s `<EditorialHeading>` matches on the trimmed text.
 */
export const validateClosingCtaEmphasis = (
  cta: ClosingCtaValue | undefined,
  emphasis: unknown,
): true | string => {
  if (!hasText(emphasis)) return true
  const heading = (cta?.heading ?? '').trim()
  return heading.includes((emphasis as string).trim())
    ? true
    : 'Het accentwoord moet letterlijk voorkomen in de kop.'
}
