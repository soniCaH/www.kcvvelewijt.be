import { describe, expect, it } from "vitest";
import {
  ARTICLES_QUERY,
  ARTICLE_BY_SLUG_QUERY,
  RELATED_ARTICLES_QUERY,
} from "./article.repository";
import { EVENTS_QUERY, NEXT_FEATURED_EVENT_QUERY } from "./event.repository";
import { HOMEPAGE_QUERY } from "./homepage.repository";
import { PAGE_BY_SLUG_QUERY } from "./page.repository";
import { PLAYERS_QUERY, PLAYER_BY_PSD_ID_QUERY } from "./player.repository";
import { SPONSORS_QUERY } from "./sponsor.repository";
import { ORGANIGRAM_NODES_QUERY } from "./staff.repository";
import { TEAMS_QUERY, TEAM_BY_SLUG_QUERY } from "./team.repository";

// `fit=max` is the usual value (constrain-within, no crop). Hotspot-aware
// portrait crops use `fit=crop&crop=focalpoint` instead — either is valid
// CDN sizing, the core requirement is that every image URL opts in to
// Sanity's transform pipeline.
const FIT_PATTERN = /fit=(max|crop)/;
const REQUIRED_CDN_PARAMS = ["?w=", "q=80", "fm=webp"];

/**
 * Extracts all `"fieldName": ...asset->url` or `"url": url` projections from a GROQ query,
 * excluding file attachment fields (fileUrl).
 */
const findImageUrlProjections = (
  query: string,
): { field: string; projection: string }[] => {
  const results: { field: string; projection: string }[] = [];

  // Match named image URL projections: "fieldName": something.asset->url..., where the
  // something may be a `coalesce(newName, oldName)` of a renamed field (#4001).
  const namedPattern =
    /"(\w+)":\s*(?:\w[\w.]*|coalesce\([\w, ]+\))\.asset->url(?:\s*\+\s*"[^"]*")?/g;
  for (const match of query.matchAll(namedPattern)) {
    const field = match[1];
    // Skip file attachment fields
    if (field === "fileUrl") continue;
    results.push({ field, projection: match[0] });
  }

  // Match inline body image projections: asset->{ url } or asset->{ "url": url + "..." }
  const inlinePattern =
    /asset->\{\s*(?:"url":\s*)?url(?:\s*\+\s*"[^"]*")?\s*\}/g;
  for (const match of query.matchAll(inlinePattern)) {
    results.push({ field: "url (inline body image)", projection: match[0] });
  }

  return results;
};

describe("Sanity image CDN optimization", () => {
  const queryCases = [
    { name: "PLAYERS_QUERY", query: PLAYERS_QUERY },
    { name: "PLAYER_BY_PSD_ID_QUERY", query: PLAYER_BY_PSD_ID_QUERY },
    { name: "TEAMS_QUERY", query: TEAMS_QUERY },
    { name: "TEAM_BY_SLUG_QUERY", query: TEAM_BY_SLUG_QUERY },
    { name: "ORGANIGRAM_NODES_QUERY", query: ORGANIGRAM_NODES_QUERY },
    { name: "ARTICLES_QUERY", query: ARTICLES_QUERY },
    { name: "ARTICLE_BY_SLUG_QUERY", query: ARTICLE_BY_SLUG_QUERY },
    { name: "RELATED_ARTICLES_QUERY", query: RELATED_ARTICLES_QUERY },
    { name: "HOMEPAGE_QUERY", query: HOMEPAGE_QUERY },
    { name: "EVENTS_QUERY", query: EVENTS_QUERY },
    { name: "NEXT_FEATURED_EVENT_QUERY", query: NEXT_FEATURED_EVENT_QUERY },
    { name: "SPONSORS_QUERY", query: SPONSORS_QUERY },
    { name: "PAGE_BY_SLUG_QUERY", query: PAGE_BY_SLUG_QUERY },
  ];

  for (const { name, query } of queryCases) {
    it(`${name}: all image projections include CDN params`, () => {
      const projections = findImageUrlProjections(query);
      expect(projections.length).toBeGreaterThan(0);

      for (const { field, projection } of projections) {
        for (const param of REQUIRED_CDN_PARAMS) {
          expect(
            projection,
            `${name} field "${field}" should include "${param}"`,
          ).toContain(param);
        }
        expect(
          projection,
          `${name} field "${field}" should include fit=max or fit=crop`,
        ).toMatch(FIT_PATTERN);
      }
    });
  }

  it("staff photo (TEAM_BY_SLUG_QUERY) never over-fetches past the player photo's own width — amendment #2485", () => {
    // The old `w=200` (sized for the 64px circle #2477 deleted) shipped
    // every staff photo visibly softer than the player photo beside it on
    // the shared 3:4 <PlayerCard>. Derived, not restated as a literal: a
    // change to either query's width keeps this test meaningful instead of
    // silently going stale.
    const widthOf = (projection: string) => {
      const match = projection.match(/w=(\d+)/);
      return match ? Number(match[1]) : null;
    };

    const playerWidth = widthOf(
      findImageUrlProjections(PLAYERS_QUERY).find(
        (p) => p.field === "psdImageUrl",
      )!.projection,
    );
    const staffWidth = widthOf(
      findImageUrlProjections(TEAM_BY_SLUG_QUERY).find(
        (p) => p.field === "photoUrl",
      )!.projection,
    );

    expect(playerWidth).not.toBeNull();
    expect(staffWidth).not.toBeNull();
    // Widened well past the deleted circle's 200px floor…
    expect(staffWidth!).toBeGreaterThan(200);
    // …but never past the resolution the player photo itself fetches at.
    expect(staffWidth!).toBeLessThanOrEqual(playerWidth!);
  });

  it("fileUrl fields are NOT modified", () => {
    const queriesWithFiles = [
      TEAM_BY_SLUG_QUERY,
      ARTICLE_BY_SLUG_QUERY,
      PAGE_BY_SLUG_QUERY,
    ];
    for (const query of queriesWithFiles) {
      expect(query).toMatch(/"fileUrl"\s*:\s*file\.asset->url/);
      expect(query).not.toMatch(/"fileUrl"\s*:\s*file\.asset->url\s*\+/);
    }
  });
});
