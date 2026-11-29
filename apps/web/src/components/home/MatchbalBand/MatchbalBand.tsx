import { SanityImage } from "@/lib/image/sanity-image";
import { SponsorWallTracker } from "@/components/sponsors/SponsorWallTracker";
import { formatSponsorAlt } from "@/components/sponsors/formatSponsorAlt";
import type { MatchbalSponsorVM } from "@/lib/repositories/sponsor.repository";
import type { MatchbalFixture } from "./matchbal-band";

export interface MatchbalBandProps {
  sponsor: MatchbalSponsorVM;
  fixture: MatchbalFixture;
}

/**
 * The homepage's matchday sponsor band (#3918, design look A of #3913): a
 * cream band right under "Eerste ploegen". A green team tag, "Matchbal · day ·
 * time", the two teams, "aangeboden door {Sponsor}" and the framed logo on the
 * right. `<SponsorWallTracker>` reads the markers on the logo frame and sends
 * `sponsor_impression` / `sponsor_click` with `source: "matchbal"`.
 */
export const MatchbalBand = ({ sponsor, fixture }: MatchbalBandProps) => {
  const Frame = sponsor.url ? "a" : "div";
  return (
    <section
      className="bg-cream-soft border-ink border-b-2"
      aria-label="Matchbal"
      data-testid="matchbal-band"
    >
      <div className="mx-auto flex max-w-[var(--container-index)] flex-wrap items-center justify-between gap-6 px-4 py-8 md:px-8">
        <div>
          <p className="flex flex-wrap items-center gap-3">
            {fixture.team && (
              <span className="bg-jersey-deep text-cream text-label px-[7px] py-[3px] font-mono whitespace-nowrap uppercase">
                {fixture.team}
              </span>
            )}
            <span className="text-ink-muted text-label font-mono font-semibold uppercase">
              Matchbal · {fixture.when}
            </span>
          </p>
          <p className="font-display text-ink mt-1 text-2xl font-bold">
            {fixture.teams}
          </p>
          {sponsor.name && (
            <p className="text-ink-muted mt-1">
              aangeboden door{" "}
              <span className="text-ink font-semibold">{sponsor.name}</span>
            </p>
          )}
        </div>
        <SponsorWallTracker source="matchbal">
          <Frame
            {...(sponsor.url && {
              href: sponsor.url,
              target: "_blank",
              rel: "noopener noreferrer",
            })}
            data-sponsor-id={sponsor.id}
            className="bg-cream border-ink shadow-paper-sm block border-2 px-6 py-4"
          >
            {sponsor.logoUrl ? (
              <SanityImage
                src={sponsor.logoUrl}
                alt={formatSponsorAlt(sponsor.name)}
                width={200}
                height={100}
                className="h-auto max-h-[88px] w-auto max-w-[260px] object-contain"
                sizes="260px"
              />
            ) : (
              <span className="font-display text-ink text-xl italic">
                {sponsor.name}
              </span>
            )}
          </Frame>
        </SponsorWallTracker>
      </div>
    </section>
  );
};
