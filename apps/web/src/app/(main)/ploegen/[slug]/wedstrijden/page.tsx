/**
 * Team fixture list — /ploegen/[slug]/wedstrijden: runs the loader and renders
 * the view (#3990, ADR 0003). `loader.ts` holds the reads, `view.tsx` the
 * markup.
 */
import { Effect } from "effect";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { runPromise } from "@/lib/effect/runtime";
import { SITE_CONFIG, DEFAULT_OG_IMAGE } from "@/lib/constants";
import { loadTeamMatchesPage } from "./loader";
import { TeamMatchesPageView } from "./view";
import { fetchTeamOrNull } from "../team-data";

interface WedstrijdenPageProps {
  params: Promise<{ slug: string }>;
}

export const generateMetadata = async ({
  params,
}: WedstrijdenPageProps): Promise<Metadata> => {
  const { slug } = await params;
  // Subject read: this route's metadata is entirely about this one team, so
  // a failed read takes it down with it — `null` (genuinely no such team) is
  // the only case that degrades to the "niet gevonden" fallback (#2864).
  // `fetchTeamOrNull` (`../team-data.ts`) is shared with the same-segment
  // `layout.tsx` and this page's own subject read via `cache()` (#2968).
  const team = await fetchTeamOrNull(slug);
  if (!team)
    return {
      title: "Team niet gevonden",
      // #2963/#2968: belt-and-braces. The same-segment `layout.tsx` now
      // gets a real 404 here, but this noindex stays in case a future
      // `loading.tsx`/ancestor boundary ever reintroduces the soft 200.
      robots: { index: false, follow: false },
    };

  const displayName = team.displayName;
  const title = `Wedstrijden — ${displayName}`;
  const description = `Volledig wedstrijdschema van ${displayName}.`;
  const url = `${SITE_CONFIG.siteUrl}/ploegen/${slug}/wedstrijden`;

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      type: "website",
      images: team.teamImageUrl
        ? [{ url: team.teamImageUrl, alt: `${displayName} teamfoto` }]
        : [DEFAULT_OG_IMAGE],
    },
  };
};

const WedstrijdenPage = async ({ params }: WedstrijdenPageProps) => {
  const { slug } = await params;

  // Subject read: the team is this page's entire content, so a failed read
  // takes it down with it — `null` (genuinely no such team) is the only case
  // that resolves to `notFound()` (#2864). The same-segment `layout.tsx`
  // already ran this exact check before the shell flushed (#2968);
  // `cache()` means this call reuses that read.
  const team = await fetchTeamOrNull(slug);

  if (!team) notFound();

  const data = await runPromise(
    // `force-dynamic`: a failed matches read always hits the error boundary on
    // this exact request, same as before — `Effect.orDie` only makes that
    // pre-existing decision visible to the narrowed `runPromise` signature
    // (#2864).
    loadTeamMatchesPage(team).pipe(Effect.orDie),
  );

  return <TeamMatchesPageView {...data} />;
};

export default WedstrijdenPage;

// Render on every request so the "next match" highlight and live scores
// reflect the current time instead of a stale 1-hour ISR snapshot (this
// low-traffic route rarely regenerated). PSD rate limits stay protected by the
// BFF itself — KV-backed reads plus global rate limiting and single-flight
// (#2326/#2328); the BffService `getMatches` cache that used to be cited here
// is gone (#2389), and no repository cache sits under this route.
// Mirrors `/kalender`, which is force-dynamic for the same reason.
export const dynamic = "force-dynamic";
