/**
 * Team Detail Page — /ploegen/[slug]: runs the loader and renders the view
 * (#3990, ADR 0003). `loader.ts` holds the reads, `view.tsx` the markup.
 */

import { Effect } from "effect";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { runPromise } from "@/lib/effect/runtime";
import { SITE_CONFIG, DEFAULT_OG_IMAGE } from "@/lib/constants";
import { SponsorsSection } from "@/components/home";
import { loadSponsorWall } from "@/components/home/sponsor-wall";
import { loadTeamPage } from "./loader";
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
  // a failed read takes it down with it — `null` (genuinely no such team) is
  // the only case that degrades to the "niet gevonden" fallback (#2864).
  // `fetchTeamOrNull` (`../team-data.ts`) is shared with `../layout.tsx` (the
  // existence check) and this page's own subject read via `cache()` (#2968).
  const team = await fetchTeamOrNull(slug);
  if (!team)
    return {
      title: "Team niet gevonden",
      // #2963/#2968: belt-and-braces. `../layout.tsx` now gets a real
      // 404 here, but this noindex stays in case a future
      // `loading.tsx`/ancestor boundary ever reintroduces the soft 200.
      robots: { index: false, follow: false },
    };

  // Tab, share card and heading all read the one resolved name, so a visitor is
  // never shown three names for one team (#2630).
  const displayName = team.displayName;
  const typeLabel = team.teamType === "youth" ? "Jeugdploeg" : "Ploeg";
  // The division moved here from the tagline. Deleting `computeTagline`'s
  // fallback was about the *hero*, where the mono pill already showed it — a
  // search result has no pill, so dropping it there too would degrade three
  // senior descriptions to a bare page type for no gain (#2630).
  const subtitle = team.tagline ?? team.divisionFull ?? team.division;
  const description = subtitle
    ? `${displayName} - ${subtitle}`
    : `${displayName} - KCVV Elewijt ${typeLabel}`;

  return {
    title: displayName,
    description,
    alternates: { canonical: `${SITE_CONFIG.siteUrl}/ploegen/${slug}` },
    openGraph: {
      title: displayName,
      description,
      type: "website",
      images: team.teamImageUrl
        ? [{ url: team.teamImageUrl, alt: `${displayName} teamfoto` }]
        : [DEFAULT_OG_IMAGE],
    },
  };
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
