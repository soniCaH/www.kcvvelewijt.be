/**
 * Team Detail Page — /ploegen/[slug]: runs the loader and renders the view
 * (#3990, ADR 0003). `loader.ts` holds the reads, `view.tsx` the markup.
 */

import { Effect } from "effect";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { runPromise } from "@/lib/effect/runtime";
import { SponsorsSection } from "@/components/home";
import { loadSponsorWall } from "@/components/home/sponsor-wall";
import { loadTeamPage, teamMetadata } from "./loader";
import { TeamPageView } from "./view";
import { fetchTeamOrNull } from "../team-data";

interface TeamPageProps {
  params: Promise<{ slug: string }>;
}

// No static prerendering — the body fetches PSD data via the rate-limited BFF.
// Pages are built on-demand and ISR-cached (revalidate below).
export const generateStaticParams = async () => {
  return [];
};

export const generateMetadata = async ({
  params,
}: TeamPageProps): Promise<Metadata> => {
  const { slug } = await params;
  // Subject read: this route's metadata is entirely about this one team, so
  // a failed read takes it down with it (#2864). `fetchTeamOrNull`
  // (`../team-data.ts`) is shared with `../layout.tsx` (the existence check)
  // and this page's own subject read via `cache()` (#2968).
  return teamMetadata(slug, await fetchTeamOrNull(slug));
};

const TeamPage = async ({ params }: TeamPageProps) => {
  const { slug } = await params;

  // Subject read: the team is this page's entire content, so a failed read
  // takes it down with it — `null` (genuinely no such team) is the only case
  // that resolves to `notFound()` (#2864). `../layout.tsx` (not the
  // strip-only `./layout.tsx`) already ran this exact check before the shell flushed (#2968);
  // `cache()` means this call reuses that read.
  const team = await fetchTeamOrNull(slug);

  if (!team) notFound();

  const [data, sponsors] = await Promise.all([
    runPromise(
      // A failed BFF read the loader does not degrade is transient by
      // construction; `orDie` only makes it a rejection `runPromise` accepts,
      // so ISR keeps the last good page (see `loadTeamPage`).
      loadTeamPage(team).pipe(Effect.orDie),
    ),
    runPromise(loadSponsorWall()),
  ]);

  return (
    <TeamPageView
      {...data}
      sponsors={<SponsorsSection source="team" sponsors={sponsors} />}
    />
  );
};

export default TeamPage;

// 15 min ISR — the page renders live PSD match data (fixtures + standings), so
// its cache is aligned to the BFF freshness window. Editor publishes still
// invalidate rosters on demand via /api/revalidate (revalidateTag 'teams').
export const revalidate = 900;
