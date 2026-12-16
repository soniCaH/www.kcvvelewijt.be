import { layoutOr404 } from "@/lib/server/layout-or-404";
import { readBoardPage } from "../board-page/read";

/**
 * Same-segment layout: `loading.tsx` never wraps the layout of its own
 * segment, so a missing team throws `notFound()` before the `200` shell is
 * flushed instead of baking a soft 404 into the prerender (#3483, the
 * pattern of `club/[slug]/layout.tsx`, #2968). The read is the `cache()`d one
 * the page and `generateMetadata` share, so Sanity is still read once.
 */
const JeugdbestuurLayout = async ({
  children,
}: {
  children: React.ReactNode;
}) => layoutOr404(await readBoardPage("jeugdbestuur"), children);

export default JeugdbestuurLayout;
