/**
 * The opponent read the layout, the page and `generateMetadata` share (#3989).
 * It answers with a result, so each caller branches on it without a
 * try/catch: the data, no data (a 404), or a failed read.
 *
 * Wrapped in React `cache()` so they share one read: they run in the same
 * render pass with the same `clubId`, and Next's `fetch` memoization cannot
 * collapse them because Effect's `FetchHttpClient` always attaches an
 * `AbortSignal`, which opts the request out of it (same reason as
 * `/wedstrijd/[matchId]`'s `readMatch`, #2441). Per-render only, no
 * TTL: see `BffService` (#2389). Getting this wrong doubles the live PSD hops
 * on a read path that already 429s, on every cold render.
 *
 * A failed read is a value only for a genuine failure. Next's own control-flow
 * signals (`notFound()`, the build-time `DYNAMIC_SERVER_USAGE` bailout) are
 * rethrown first (#3135), so they still reach Next from whoever awaits this.
 * The page and the layout rethrow a `Failed` error so ISR keeps the last good
 * page; `generateMetadata` degrades to the not-found title.
 */
import { cache } from "react";
import { Effect } from "effect";
import type { Metadata } from "next";
import { notFound, unstable_rethrow } from "next/navigation";
import { DEFAULT_OG_IMAGE } from "@/lib/constants";
import { runPromise } from "@/lib/effect/runtime";
import { loadOpponentPage } from "./loader";
import {
  opponentHistoryDescription,
  type OpponentPageData,
} from "./opponent-data";

export type OpponentRead =
  | { readonly _tag: "Found"; readonly data: OpponentPageData }
  | { readonly _tag: "NotFound" }
  | { readonly _tag: "Failed"; readonly error: unknown };

/**
 * The loader's answer as an `OpponentRead`: the data, no data, or a failed
 * read. Next's own control-flow signals are rethrown first (#3135).
 */
export const classifyOpponentRead = (
  read: Promise<OpponentPageData | null>,
): Promise<OpponentRead> =>
  read.then(
    (data): OpponentRead =>
      data ? { _tag: "Found", data } : { _tag: "NotFound" },
    (error: unknown): OpponentRead => {
      unstable_rethrow(error);
      return { _tag: "Failed", error };
    },
  );

/** The whole read, un-run: what `readOpponentPage` runs (then classifies) and
 *  a test runs over fake layers. The classification stays outside Effect: it
 *  must see the rejection `runPromise` gives, after its build-phase step. */
export const opponentPageProgram = (clubId: number) =>
  loadOpponentPage(clubId).pipe(
    // Subject read: the senior-team list and each squad's opponent history
    // together are this page's entire content, so an unclassified failure
    // takes it down with it, and ISR keeps the last good page. The
    // per-squad 404 is already a value inside the loader (#2864).
    Effect.orDie,
  );

export const readOpponentPage = cache((clubId: number): Promise<OpponentRead> =>
  classifyOpponentRead(runPromise(opponentPageProgram(clubId))),
);

/**
 * The page's and the layout's shared not-found condition on an opponent read:
 * a read with no data 404s, and a failed read is rethrown so ISR keeps serving
 * the last good render.
 */
export const opponentOr404 = (read: OpponentRead): OpponentPageData => {
  if (read._tag === "NotFound") notFound();
  if (read._tag === "Failed") throw read.error;
  return read.data;
};

/**
 * `opponentOr404` over `readOpponentPage`: a `clubId` that is not a strict PSD
 * id (`null` from `parsePsdId`, #3486) 404s before any read.
 */
export const readOpponentOr404 = async (clubId: number | null) => {
  if (clubId === null) notFound();
  return { clubId, data: opponentOr404(await readOpponentPage(clubId)) };
};

/** Not-found metadata for an unparseable or unknown `clubId`. `robots` is
 *  still carried here — a 404'd opponent page must never become indexable
 *  just because the not-found branch forgot the tag. */
const NOT_FOUND_METADATA: Metadata = {
  title: "Tegenstander niet gevonden",
  robots: { index: false, follow: false },
};

/**
 * SEO metadata for the opponent history page, from its read.
 *
 * `robots: { index: false, follow: false }` is set on every branch — this
 * route stays noindex (triage 2026-09-10) regardless of whether the opponent
 * resolves. No `alternates` on any branch either: `buildPageMetadata` is
 * explicitly "not for noindex routes" (see `src/lib/seo/page-metadata.ts`),
 * so this Metadata object is hand-rolled the way `/wedstrijd/[matchId]` is,
 * minus its `alternates`.
 *
 * The title deliberately does not reuse `/wedstrijd/[matchId]`'s
 * `"KCVV Elewijt vs <opponent>"` string — this page is the whole head-to-head
 * record, not one match, so it borrows the page's own "Onderlinge
 * geschiedenis" kicker instead.
 */
export const opponentMetadataOf = (read: OpponentRead): Metadata => {
  // A failed read degrades metadata generation to the not-found title rather
  // than 500ing here, as /wedstrijd/[matchId]'s generateMetadata does. The
  // page component reads the same memoized result separately and surfaces the
  // real failure through Next's error boundary (or notFound() for a genuinely
  // unknown club).
  if (read._tag !== "Found") {
    return NOT_FOUND_METADATA;
  }

  const { opponentName } = read.data;
  const title = `Onderlinge geschiedenis met ${opponentName}`;
  const description = opponentHistoryDescription(opponentName);

  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: {
      title,
      description,
      type: "website",
      images: [DEFAULT_OG_IMAGE],
    },
  };
};

/**
 * `opponentMetadataOf` over `readOpponentPage` for `clubId` (`null` when the
 * route's id is not a strict PSD id: the not-found metadata, before any read).
 */
export const opponentMetadata = async (
  clubId: number | null,
): Promise<Metadata> =>
  clubId === null
    ? NOT_FOUND_METADATA
    : opponentMetadataOf(await readOpponentPage(clubId));
