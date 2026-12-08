import { createClient, type SanityClient } from "@sanity/client";
import { readOptionalServerEnv, readSanityEnvOrThrow } from "@/lib/env/server";

/** The published client and its preview twin. Server-only: both carry the read token. */
export interface SanityClients {
  readonly published: SanityClient;
  readonly preview: SanityClient;
}

/**
 * Builds the Sanity clients. The env is read here, when the app runs, not at
 * import (#3981): `SanityService.layer` calls it, and so do the two direct
 * readers (the sitemap and the preview endpoint).
 */
export const makeSanityClients = (): SanityClients => {
  const sanityEnv = readSanityEnvOrThrow();
  const published = createClient({
    projectId: sanityEnv.NEXT_PUBLIC_SANITY_PROJECT_ID,
    dataset: sanityEnv.NEXT_PUBLIC_SANITY_DATASET ?? "production",
    apiVersion: "2024-01-01",
    useCdn: true,
    token: readOptionalServerEnv().SANITY_API_READ_TOKEN,
    // Published-only: with a token and no perspective, @sanity/client v7
    // defaults to "raw", which returns BOTH drafts and published documents.
    // That leaks unpublished edits into the live site (an in-progress Studio
    // draft of a team surfaced as a duplicate nav entry). The one exception
    // is preview mode (#3619), through `preview` below.
    perspective: "published",
  });
  return {
    published,
    // Unpublished changes: drafts perspective, no API CDN (the CDN would
    // serve a stale pre-edit answer). Used only while preview mode is on.
    preview: published.withConfig({ useCdn: false, perspective: "drafts" }),
  };
};
