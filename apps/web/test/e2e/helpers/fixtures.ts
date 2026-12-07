import type { APIRequestContext } from "@playwright/test";

export const ARTICLE_TYPES = [
  "interview",
  "announcement",
  "transfer",
  "event",
] as const;
export type ArticleType = (typeof ARTICLE_TYPES)[number];

/**
 * The suite's fixed subjects in the `staging` dataset — the E2E data contract
 * (#3087). The workflow builds against `staging`; so must a local run.
 *
 * The first six are the fixture documents that
 * `apps/studio/scripts/seed-e2e-fixtures.ts` writes (#3147). If one is
 * missing, re-run that script. The player, the staff member and the team are
 * real staging documents, pinned as they exist ("pin what exists", #3087 §3):
 * nothing syncs staging, so they do not move.
 */
export const FIXTURES = {
  articleSlugByType: {
    interview: "e2e-interview",
    announcement: "e2e-announcement",
    transfer: "e2e-transfer",
    event: "e2e-event",
  } satisfies Record<ArticleType, string>,
  eventSlug: "e2e-event-far-future",
  gallerySlug: "e2e-photo-gallery",
  /** Glenn Breugelmans, first team — `/spelers/[psdId]`. */
  playerSlug: "778",
  /** Dennis Thyssens, a staff member with a PSD id in `staging` — `/staf/[psdId]`. */
  staffSlug: "10049",
  teamSlug: "eerste-elftallen-a",
} as const;

/**
 * The one subject that cannot be pinned: a match is a PSD record, not a
 * Sanity document. It is read off the pinned team's season list each run —
 * one GET, no page probing. Not the sitemap: that lists only the last 7 days
 * (`apps/web/src/app/sitemap.ts`), so any week without a match turned this red
 * (#3625). The season list keeps past and future matches, winter break included.
 */
export const discoverMatchId = async (
  request: APIRequestContext,
): Promise<string | null> => {
  const path = `/ploegen/${FIXTURES.teamSlug}/wedstrijden`;
  const response = await request.get(path);
  if (!response.ok()) {
    throw new Error(`Failed to fetch ${path}: ${response.status()}`);
  }
  return matchIdIn(await response.text());
};

/** The first `/wedstrijd/<id>` link in an HTML body, or `null`. */
export const matchIdIn = (html: string): string | null => {
  return html.match(/href="\/wedstrijd\/([^/"?#]+)/)?.[1] ?? null;
};

/** The first `/tegenstander/<clubId>` link in an HTML body, or `null`. */
export const opponentIdIn = (html: string): string | null => {
  return html.match(/href="\/tegenstander\/([^/"?#]+)/)?.[1] ?? null;
};

/**
 * The competition captions of a match that is no league match: a cup, a friendly, a tournament. PSD's own
 * fallback labels (`mapCompetitionLabel` in `apps/api/src/psd/transforms.ts`) and the words a cup's own name
 * carries. Everything else a row of the season list prints is a league name ("Tweede Provinciale A").
 */
const NOT_A_LEAGUE_CAPTION =
  /beker|cup|vriendschappelijk|oefen|tornooi|tournooi|internationaal/i;

/**
 * The id of the first league match of a season list (`/ploegen/<slug>/wedstrijden`), or `null`: a row is the
 * `<a href="/wedstrijd/<id>">` that wraps its text, and its caption names the competition.
 */
export const leagueMatchIdIn = (html: string): string | null => {
  const rows = html.matchAll(
    /<a\b[^>]*href="\/wedstrijd\/([^/"?#]+)"[^>]*>([\s\S]*?)<\/a>/g,
  );
  for (const [, id, inner] of rows) {
    if (!NOT_A_LEAGUE_CAPTION.test(inner.replace(/<[^>]+>/g, " "))) return id;
  }
  return null;
};

/**
 * The opponent page cannot be pinned either: a club id is a PSD record. A match page links to its opponent
 * only for a league match of a senior squad (`hasOpponentPage`), so this picks a league match off the pinned
 * team's season list by its caption, then reads the link off that one match page.
 */
export const discoverOpponentId = async (
  request: APIRequestContext,
): Promise<string | null> => {
  const list = await request.get(`/ploegen/${FIXTURES.teamSlug}/wedstrijden`);
  if (!list.ok()) {
    throw new Error(`Failed to fetch the season list: ${list.status()}`);
  }
  const matchId = leagueMatchIdIn(await list.text());
  if (!matchId) return null;
  const match = await request.get(`/wedstrijd/${matchId}`);
  if (!match.ok()) {
    throw new Error(`Failed to fetch /wedstrijd/${matchId}: ${match.status()}`);
  }
  return opponentIdIn(await match.text());
};
