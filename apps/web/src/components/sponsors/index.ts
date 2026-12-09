/**
 * Sponsors Component Exports
 *
 * The legacy `<Sponsors>` / `<SponsorsSpotlight>` / `<SponsorGrid>` /
 * `<SponsorCard>` / `<SponsorLogo>` components were retired in Phase 7.5
 * (#2037). `Sponsors` now only carries the shared `Sponsor` domain type.
 */

export type { Sponsor } from "./Sponsors";
// SponsorsBlock is a pure presentational component (takes `sponsors[]` as a
// prop); the Sanity read is `loadSponsorWall` (`components/home/sponsor-wall.ts`).
export { SponsorsBlock } from "./SponsorsBlock";
export type { SponsorsBlockProps } from "./SponsorsBlock";
// The sponsors page wall (`app/(landing)/sponsors/view.tsx`).
export { SponsorsPage } from "./SponsorsPage/SponsorsPage";
// `mockSponsors` and `formatSponsorAlt` are deliberately NOT re-exported
// here: every consumer imports each directly ("../Sponsors.mocks",
// "../formatSponsorAlt"). The `<SponsorsBlock>` mocks have their own root file,
// `sponsors-block.mocks.ts`, for the stories of the pages that mount the wall.
// The wall's impression/click tracker (`components/home/SponsorsSection`).
export { SponsorWallTracker } from "./SponsorWallTracker";
export type { SponsorWallTrackerProps } from "./SponsorWallTracker";
