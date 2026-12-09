/**
 * A club CMS page (`/club/<slug>`): reads the page and renders the view
 * (#3994, ADR 0003). `loader.ts` holds the read and the mapping, `read.ts` the
 * read the layout and the metadata share, `view.tsx` the markup.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { buildPageMetadata } from "@/lib/seo/page-metadata";
import { readClubPage } from "./read";
import { ClubPageView } from "./view";

interface Props {
  params: Promise<{ slug: string }>;
}

// Deliberately empty — CMS pages are not enumerated at build time, so a new
// page goes live without a redeploy. Required all the same: without this export
// the segment never enters the ISR cache and `revalidate` is inert (#2391).
export const generateStaticParams = async () => {
  return [];
};

export const generateMetadata = async ({
  params,
}: Props): Promise<Metadata> => {
  const { slug } = await params;
  const data = await readClubPage(slug);
  if (!data)
    return {
      title: "Pagina niet gevonden",
      // #2963/#2968: belt-and-braces. The same-segment `layout.tsx` now
      // gets a real 404 here, but this noindex stays in case a future
      // `loading.tsx`/ancestor boundary ever reintroduces the soft 200.
      robots: { index: false, follow: false },
    };

  const { page } = data;
  const description =
    page.metaDescription?.trim() || `${page.title} — KCVV Elewijt`;
  const ogImageUrl = page.ogImageUrl || page.heroImageUrl;
  const ogImage = ogImageUrl ? { url: ogImageUrl, alt: page.title } : undefined;

  return buildPageMetadata({
    title: page.title,
    description,
    path: `/club/${slug}`,
    ogTitle: `${page.title} - KCVV Elewijt`,
    ogImage,
  });
};

export const revalidate = 3600;

const DynamicClubPage = async ({ params }: Props) => {
  const { slug } = await params;
  const data = await readClubPage(slug);
  if (!data) return notFound();

  return <ClubPageView {...data} />;
};

export default DynamicClubPage;
