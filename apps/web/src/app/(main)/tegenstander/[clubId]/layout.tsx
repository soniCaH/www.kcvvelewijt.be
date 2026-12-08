import { notFound } from "next/navigation";
import { parsePsdId } from "@/lib/utils/psd-id";
import { readOpponentPage } from "./read";

interface OpponentLayoutProps {
  children: React.ReactNode;
  params: Promise<{ clubId: string }>;
}

/**
 * Same-segment layout — the existence check that gets a real `404` instead
 * of a soft one (#2968). See `(main)/spelers/[slug]/layout.tsx` for the full
 * mechanism doc. Mirrors `page.tsx`'s own two-part not-found condition: a
 * `clubId` that is not a strict PSD id (`parsePsdId`, #3486) never reaches
 * `readOpponentPage` at all, and a valid one that resolves no data (no senior squad, or the squad fan-out
 * came back empty) 404s the same way the page does.
 *
 * **Skeleton trade-off (recorded decision, PR #3057 body):**
 * `readOpponentPage` already IS the page's entire read — one PSD
 * opponent-history call per senior squad — and `OpponentPage` only renders
 * from its result, so this segment's `loading.tsx` no longer has anything
 * to suspend on and is effectively retired for a server-rendered
 * navigation (it still fires on a prefetched client-side one). A cold
 * render now sends no bytes until every squad's history call returns,
 * which is unchanged work moved earlier — this route's 429 exposure to PSD
 * is identical to before, only *when* the response header leaves changes.
 * The file is kept, not deleted.
 */
const OpponentLayout = async ({ children, params }: OpponentLayoutProps) => {
  const { clubId: clubIdStr } = await params;
  const clubId = parsePsdId(clubIdStr);
  if (clubId === null) notFound();

  const read = await readOpponentPage(clubId);
  if (read._tag === "NotFound") notFound();
  // Rethrown, so ISR keeps serving the last good render.
  if (read._tag === "Failed") throw read.error;
  return children;
};

export default OpponentLayout;
