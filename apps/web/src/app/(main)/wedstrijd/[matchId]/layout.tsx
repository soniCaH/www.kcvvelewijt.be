import { notFound } from "next/navigation";
import { parsePsdId } from "@/lib/utils/psd-id";
import { MatchStripSlot } from "@/components/layout/MatchStrip";
import { readMatch } from "./read";

interface MatchLayoutProps {
  children: React.ReactNode;
  params: Promise<{ matchId: string }>;
}

/**
 * Same-segment layout — the existence check that gets a real `404` instead
 * of a soft one (#2968). See `(main)/spelers/[slug]/layout.tsx` for the full
 * mechanism doc.
 *
 * `readMatch` answers an unknown match with `NotFound`, a value (#3995), so
 * awaiting it here, in the shell, is what actually gets the 404 onto the
 * wire; the page's later `await` of the same `cache()`-memoized promise only
 * re-observes it. A failed read is rethrown, so ISR keeps the last good page.
 * A `matchId` that is not a strict PSD id
 * (`parsePsdId`, #3486) never reaches the BFF at all.
 *
 * It also mounts `<MatchStripSlot />` above the page, for the same reason
 * the check lives here: this layout sits outside the sibling `loading.tsx`,
 * so the strip stays on screen with its real data while the page loads,
 * instead of a stand-in guessing its height (#3027).
 */
const MatchLayout = async ({ children, params }: MatchLayoutProps) => {
  const { matchId } = await params;
  const numericId = parsePsdId(matchId);
  if (numericId === null) notFound();

  const read = await readMatch(numericId);
  if (read._tag === "NotFound") notFound();
  // Rethrown, so ISR keeps serving the last good render.
  if (read._tag === "Failed") throw read.error;
  return (
    <>
      <MatchStripSlot />
      {children}
    </>
  );
};

export default MatchLayout;
