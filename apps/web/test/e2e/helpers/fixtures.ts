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
 * The first seven are the fixture documents that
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
  /** A CMS `page` document — `/club/[slug]` (#3994). */
  clubPageSlug: "e2e-club-page",
  /** Glenn Breugelmans, first team — `/spelers/[psdId]`. */
  playerSlug: "778",
  /**
   * The name-slug of the same player, as the legacy Gatsby site keyed it — `/player/[name-slug]` (#3993). The
   * document is a pinned staging one, not seeded, so a legacy spec asserts a redirect to some `/spelers/<psdId>`,
   * never to this one.
   */
  playerLegacySlug: "glenn-breugelmans",
  /** Dennis Thyssens, a staff member with a PSD id in `staging` — `/staf/[psdId]`. */
  staffSlug: "10049",
  /** The name-slug of the same staff member — `/staff/[name-slug]` (#3993); asserted as a redirect to some `/staf/<psdId>`. */
  staffLegacySlug: "dennis-thyssens",
  teamSlug: "eerste-elftallen-a",
  /**
   * The role title of the staging organigram node with role code `JVZ` and its member, which
   * `/club/contact` shows as a key-contact card (#4110). A real staging document, pinned as it
   * exists, not seeded.
   */
  keyContactRoleTitle: "Jeugdvoorzitter",
  /**
   * The old Gatsby age token of a youth team that has one team of that age in `staging`, and the slug it now
   * lives at — `/jeugd/[age-token]` (#2227, #3996).
   */
  youthLegacyToken: "u13",
  youthLegacyTeamSlug: "kcvve-u13",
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
 * The words of a competition caption that is no league: PSD's own fallback labels (`mapCompetitionLabel` in
 * `apps/api/src/psd/transforms.ts`) and the words a cup's own name carries. PSD passes any other competition
 * name through as it is, so a caption without these words is only *likely* a league match: it orders the
 * candidates, it never decides one.
 */
const NOT_A_LEAGUE_CAPTION =
  /beker|cup|vriendschappelijk|oefen|tornooi|tournooi|internationaal/i;

/** The most match pages `discoverOpponentId` opens: bounded, so a thin season costs a few requests. */
const MAX_MATCH_PAGES = 5;

/**
 * The match ids of a season list (`/ploegen/<slug>/wedstrijden`), in list order, those whose caption does not
 * look like a cup or a friendly first. A row is the `<a href="/wedstrijd/<id>">` that wraps its text.
 */
export const candidateMatchIdsIn = (html: string): string[] => {
  const rows = [
    ...html.matchAll(
      /<a\b[^>]*href="\/wedstrijd\/([^/"?#]+)"[^>]*>([\s\S]*?)<\/a>/g,
    ),
  ].map(([, id, inner]) => ({
    id,
    looksLikeLeague: !NOT_A_LEAGUE_CAPTION.test(inner.replace(/<[^>]+>/g, " ")),
  }));
  return [
    ...rows.filter((row) => row.looksLikeLeague),
    ...rows.filter((row) => !row.looksLikeLeague),
  ].map((row) => row.id);
};

/**
 * The opponent page cannot be pinned either: a club id is a PSD record. A match page links to its opponent
 * only for a league match of a senior squad (`hasOpponentPage`), so this opens the candidate match pages of
 * the pinned team's season list (likely league matches first) and takes the first one that links to an
 * opponent, at most `MAX_MATCH_PAGES` requests.
 */
export const discoverOpponentId = async (
  request: APIRequestContext,
): Promise<string | null> => {
  const list = await request.get(`/ploegen/${FIXTURES.teamSlug}/wedstrijden`);
  if (!list.ok()) {
    throw new Error(`Failed to fetch the season list: ${list.status()}`);
  }
  for (const id of candidateMatchIdsIn(await list.text()).slice(
    0,
    MAX_MATCH_PAGES,
  )) {
    const match = await request.get(`/wedstrijd/${id}`);
    const opponent = match.ok() ? opponentIdIn(await match.text()) : null;
    if (opponent) return opponent;
  }
  return null;
};
