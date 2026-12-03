const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);

/**
 * Is `href` an absolute URL with a protocol we link to (http, https, mailto,
 * tel)? A `javascript:` or `data:` URL, or anything that is not an absolute
 * URL, is not. A root-relative path or an anchor is no absolute URL: callers
 * that accept those check for them first.
 */
export const isSafeHref = (href: string): boolean => {
  try {
    return SAFE_PROTOCOLS.has(new URL(href).protocol);
  } catch {
    return false;
  }
};
