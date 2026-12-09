/**
 * The team of the `/ploegen/[slug]` tests, as Sanity returns it (`teamRow`,
 * typed by typegen) and as the repository maps it (`teamVM`).
 */
import type { TeamDetailVM } from "@/lib/repositories/team.repository";
import type { TEAM_BY_SLUG_QUERY_RESULT } from "@/lib/sanity/sanity.types";

export type TeamRow = Exclude<TEAM_BY_SLUG_QUERY_RESULT, null>;

/** A youth team with no players, staff or editorial content. */
export const teamRow = (over: Partial<TeamRow> = {}): TeamRow => ({
  _id: "team-u13",
  psdId: "9401",
  name: "KCVV Elewijt U13",
  displayName: "U13",
  slug: "kcvv-elewijt-u13",
  age: "U13",
  gender: null,
  footbelId: null,
  division: null,
  divisionFull: null,
  onKalender: true,
  tagline: null,
  body: null,
  contactInfo: null,
  teamImageUrl: null,
  teamImageFullUrl: null,
  players: null,
  staff: null,
  ...over,
});

export const teamVM = (over: Partial<TeamDetailVM> = {}): TeamDetailVM => ({
  id: "team-u13",
  name: "KCVV Elewijt U13",
  displayName: "U13",
  slug: "kcvv-elewijt-u13",
  age: "U13",
  psdId: "9401",
  onKalender: true,
  footbelId: null,
  division: null,
  divisionFull: null,
  tagline: undefined,
  teamType: "youth",
  ageGroup: "U13",
  teamImageUrl: null,
  teamImageFullUrl: null,
  body: null,
  contactInfo: null,
  players: [],
  staff: [],
  ...over,
});
