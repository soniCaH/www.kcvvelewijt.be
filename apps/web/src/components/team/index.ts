/**
 * The root file of `components/team`: the only door into its feature folders
 * (docs/agents/module-borders.md). A folder's own component goes in here when
 * a caller outside `team` needs it.
 */
// The opponent page's match rows (`app/(main)/tegenstander/[clubId]/view.tsx`).
export { TeamAgendaRow } from "./TeamMatchesSection";
// The team pages (`app/(main)/ploegen/`, #3990).
export { TeamFlagship } from "./TeamFlagship";
export { YouthDirectory, groupsWithTeams } from "./YouthDirectory";
export { TeamHero } from "./TeamHero";
export { StandingsSection } from "./StandingsSection";
export { TeamMatchesSection } from "./TeamMatchesSection";
// The pure predicates, from their own file: `TeamMatchesSection`'s barrel also
// re-exports a `"use client"` component, and a server page reads a plain
// predicate (#2636 finding 11).
export {
  findNextMatch,
  hasVisibleMatches,
} from "./TeamMatchesSection/match-visibility";
export { CompetitiveStatusLine } from "./CompetitiveStatusLine";
export { SquadGrid } from "./SquadGrid";
export { TeamEnrolmentCta } from "./TeamEnrolmentCta";
export { TeamStaff } from "./TeamStaff";
export type { TeamStaffMemberData } from "./TeamStaff";
export { TeamEditorial } from "./TeamEditorial";
