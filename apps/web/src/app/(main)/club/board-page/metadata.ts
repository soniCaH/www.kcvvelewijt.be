/**
 * A board route's metadata (#4116): the team's name, tagline and photo, or a
 * generic fallback when the read fails.
 */
import type { Metadata } from "next";
import { notFound, unstable_rethrow } from "next/navigation";
import { buildPageMetadata } from "@/lib/seo/page-metadata";
import type { BoardPageData } from "./loader";

export interface BoardConfig {
  /** Sanity team slug (`bestuur`, `jeugdbestuur`, `angels`). */
  slug: string;
  /** Description used when the team has no tagline, or Sanity is unreachable. */
  fallbackDescription: string;
  /** Title used when Sanity is unreachable. */
  fallbackTitle: string;
}

export const boardMetadata = async (
  { slug, fallbackDescription, fallbackTitle }: BoardConfig,
  read: (slug: string) => Promise<BoardPageData | null>,
): Promise<Metadata> => {
  try {
    const data = await read(slug);
    if (!data) notFound();
    const { name, tagline, imageUrl } = data.header;

    return buildPageMetadata({
      title: name,
      description: tagline ? `${name} — ${tagline}` : fallbackDescription,
      path: `/club/${slug}`,
      ogTitle: name,
      ogImage: imageUrl ? { url: imageUrl, alt: `${name} foto` } : undefined,
    });
  } catch (error) {
    // Not a `NEXT_` digest check: `runPromise`'s build-time bailout
    // (`DYNAMIC_SERVER_USAGE`) has no such prefix and would be swallowed into
    // generic metadata baked into the prerendered page (#3135).
    unstable_rethrow(error);
    return buildPageMetadata({
      title: fallbackTitle,
      description: fallbackDescription,
      path: `/club/${slug}`,
    });
  }
};
