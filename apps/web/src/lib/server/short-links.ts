import { unstable_cache } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { Effect } from "effect";
import { runPromise } from "@/lib/effect/runtime";
import { findShortLinks } from "@/lib/repositories/short-link.repository";
import { SANITY_LIST_REVALIDATE, SANITY_TAGS } from "@/lib/sanity/cache-tags";
import { sendShortLinkClick } from "./short-link-click";

/**
 * Every short link (#3573), read from Sanity once per cache fill, never per
 * request: the top-level catch-all calls this for any one-segment path no real
 * route owns, bots on random paths included.
 *
 * No time limit of its own. The Sanity webhook busts `SANITY_TAGS.shortLinks`
 * on a `shortLink` change (`/api/revalidate`); the daily revalidate is only
 * the net under a missed delivery.
 *
 * Subject read: with no list the catch-all cannot tell a short link from a
 * typo, so a Sanity failure is a 500 (and uncached: `unstable_cache` stores no
 * throw). Answering 404 would tell a flyer's QR code the link is gone.
 */
export const getShortLinks = unstable_cache(
  async () => runPromise(findShortLinks().pipe(Effect.orDie)), // subject read, see above
  ["short-links"],
  { revalidate: SANITY_LIST_REVALIDATE, tags: [SANITY_TAGS.shortLinks] },
);

export type ShortLink = Awaited<ReturnType<typeof getShortLinks>>[number];

/**
 * The short link for a path segment among `links`, or `null`. Case-insensitive,
 * as the `redirects()` entries it replaces were (`/Stage` on a printed flyer
 * works): names are stored lowercase.
 */
export const resolveShortLink = (
  links: readonly ShortLink[],
  segment: string,
) => {
  const name = segment.toLowerCase();
  const link = links.find((link) => link.name === name);
  return link && isSafeRedirectTarget(link.target) ? link : null;
};

/** The short link for a path segment, or `null`. */
export const findShortLink = async (segment: string) =>
  resolveShortLink(await getShortLinks(), segment);

/**
 * Answers a visit to a short link: a 404 for no link, else a 307 to its target.
 * `redirect` and `notFound` throw an error whose `digest` carries the HTTP
 * status Next answers with. Only known names are counted, so bots on random
 * paths never reach GA4, and the count runs after the response is sent.
 */
export const redirectToShortLink = (link: ShortLink | null): never => {
  if (!link) notFound();
  after(() => sendShortLinkClick(link.name));
  return redirect(link.target);
};

/**
 * The Studio validates `target`, but a write through the API skips it, and
 * `redirect("//evil.com")` would be an open redirect. Only an `https://` URL or
 * a single-slash own-site path, with no whitespace or control character, is
 * ever redirected to; anything else is a 404.
 */
export const isSafeRedirectTarget = (target: string): boolean => {
  return (
    /^(https:\/\/[^/]|\/(?![/\\]))/.test(target) &&
    ![...target].some((ch) => {
      const code = ch.charCodeAt(0);
      return code <= 32 || code === 127 || /\s/.test(ch);
    })
  );
};
