/**
 * Staff Member Detail Page — /staf/[slug]: runs the loader and renders the view
 * (#3993, ADR 0003). Displays individual staff member profiles from Sanity
 * (slug = psdId). `loader.ts` holds the reads, `view.tsx` the markup.
 */

import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { runPromise } from "@/lib/effect/runtime";
import { SITE_CONFIG, DEFAULT_OG_IMAGE } from "@/lib/constants";
import { loadStaffPage } from "./loader";
import { fetchStaffMemberOrNull } from "./staff-data";
import { StaffPageView } from "./view";

interface StaffPageProps {
  params: Promise<{ slug: string }>;
}

// Deliberately empty (#3135, flake class H): an enumerated slug is rendered at
// build, so its own subject read runs against live Sanity and one 503 there
// killed the whole build. Each slug renders on its first request instead and
// ISR caches it; a failed first request is a 500 that is never cached.
// Required all the same: without this export `revalidate` is inert (#2391).
export const generateStaticParams = async () => {
  return [];
};

export const generateMetadata = async ({
  params,
}: StaffPageProps): Promise<Metadata> => {
  const { slug } = await params;
  try {
    const member = await fetchStaffMemberOrNull(slug);
    if (!member)
      return {
        title: "Stafmedewerker niet gevonden",
        // #2963/#2968: belt-and-braces. The same-segment `layout.tsx` now
        // gets a real 404 here, but this noindex stays in case a future
        // `loading.tsx`/ancestor boundary ever reintroduces the soft 200.
        robots: { index: false, follow: false },
      };

    const fullName = `${member.firstName} ${member.lastName}`.trim() || "Staf";
    const description = "KCVV Elewijt stafmedewerker";

    return {
      title: fullName,
      description,
      alternates: { canonical: `${SITE_CONFIG.siteUrl}/staf/${slug}` },
      openGraph: {
        title: fullName,
        description,
        type: "profile",
        firstName: member.firstName,
        lastName: member.lastName,
        images: member.imageUrl
          ? [{ url: member.imageUrl, alt: fullName }]
          : [DEFAULT_OG_IMAGE],
      },
    };
  } catch {
    return {
      title: "Stafmedewerker niet gevonden",
      // Deliberately NOT noindex: this `catch` fires on a read failure
      // (Sanity/BFF outage, timeout, parse error), not only on an unknown
      // id. Emitting noindex here would ask Google to drop a live, indexed
      // page during an outage. Only the genuine not-found branch above
      // carries it.
    };
  }
};

const StafPage = async ({ params }: StaffPageProps) => {
  const { slug } = await params;

  // Subject read: the staff member is this page's entire content, so a
  // failed read takes it down with it — `null` (genuinely no such member) is
  // the only case that resolves to `notFound()` (#2864). The same-segment
  // `layout.tsx` already ran this exact check before the shell flushed
  // (#2968); `cache()` means this call reuses that read.
  const member = await fetchStaffMemberOrNull(slug);

  if (!member) notFound();

  return <StaffPageView {...await runPromise(loadStaffPage(slug, member))} />;
};

export default StafPage;

// 24h ISR — staff data is PSD-synced + editor-published; on-demand
// revalidation keeps it fresh via /api/revalidate (revalidateTag 'staff').
export const revalidate = 86400;
