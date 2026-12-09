import { SponsorsBlock, SponsorWallTracker } from "@/components/sponsors";
import type { Sponsor } from "@/components/sponsors";
import type { SponsorSource } from "@/hooks/useSponsorAnalytics";

export interface SponsorsSectionProps {
  /** The surface this wall sits on; sent on every sponsor event it fires (#3651). */
  source: SponsorSource;
  /** The wall's sponsors, read by `loadSponsorWall` (`../sponsor-wall.ts`). */
  sponsors: Sponsor[];
  className?: string;
}

export const SponsorsSection = ({
  source,
  sponsors,
  className,
}: SponsorsSectionProps) => (
  <SponsorWallTracker source={source}>
    <SponsorsBlock sponsors={sponsors} className={className} />
  </SponsorWallTracker>
);
