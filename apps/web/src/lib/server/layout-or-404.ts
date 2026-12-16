import type { ReactNode } from "react";
import { notFound } from "next/navigation";

/**
 * The body of a same-segment `layout.tsx` that 404s an unknown slug (#2968,
 * #3483): `loading.tsx` never wraps its own segment's layout, so `notFound()`
 * here lands before the shell flushes, a real 404 instead of a soft 200. A
 * known slug passes `children` through untouched. The layout hands in its
 * `cache()`d read; a test hands in the same loader over fake layers.
 */
export const layoutOr404 = async (
  slug: string,
  children: ReactNode,
  read: (slug: string) => Promise<unknown>,
) => {
  if (!(await read(slug))) notFound();
  return children;
};
