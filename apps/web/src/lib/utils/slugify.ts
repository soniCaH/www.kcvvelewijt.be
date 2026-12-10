/**
 * Slugify a single string: lowercased, diacritics stripped, `&` → " en ",
 * non-alphanumerics collapsed to single hyphens. Mirrors the studio's
 * `slugifyTitle` so behaviour is consistent across the codebase (studio's
 * version is not importable — `packages/sanity-studio` is not a dependency
 * of `@kcvv/web`).
 *
 * Deliberately dependency-free (no Effect, no Sanity, no anything) so it is
 * safe to import from a client component's hot path without pulling in
 * unrelated module-scope side effects. `lib/seo/legacy-redirect.ts`'s
 * `nameToSlug` builds on this; so does the analytics facet slugging in
 * `components/analytics/EmptyStateUndoTracker.tsx` (#2691/#2719) — that
 * second caller is *why* this lives here rather than in `legacy-redirect.ts`
 * itself: a component importing it must not pull in Sanity or the runtime.
 */
export const slugify = (value: string): string => {
  return value
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/&/g, " en ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
};
