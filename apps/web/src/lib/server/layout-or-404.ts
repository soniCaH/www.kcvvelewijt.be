import type { ReactNode } from "react";
import { notFound } from "next/navigation";

/**
 * The body of a same-segment `layout.tsx` that 404s an unknown slug (#2968,
 * #3483): `loading.tsx` never wraps its own segment's layout, so `notFound()`
 * here lands before the shell flushes, a real 404 instead of a soft 200. The
 * layout awaits its `cache()`d read and hands in the result: nothing found
 * 404s, anything found passes `children` through untouched.
 */
export const layoutOr404 = (found: unknown, children: ReactNode) => {
  if (!found) notFound();
  return children;
};
