/**
 * A club CMS page (`/club/<slug>`): reads the page and renders the view
 * (#3994, ADR 0003). `loader.ts` holds the read and the mapping, `read.ts` the
 * read the layout and the metadata share, `view.tsx` the markup.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { clubPageMetadata } from "./loader";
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
  return clubPageMetadata(slug, await readClubPage(slug));
};

export const revalidate = 3600;

const DynamicClubPage = async ({ params }: Props) => {
  const { slug } = await params;
  const data = await readClubPage(slug);
  if (!data) return notFound();

  return <ClubPageView {...data} />;
};

export default DynamicClubPage;
