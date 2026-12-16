/**
 * The board read the layout, the page and `generateMetadata` share (#4116).
 *
 * Subject read: the board team is this page's entire content, so a failed read
 * takes it down with it (#2864); `null` (genuinely no such team) is the only
 * case that resolves to `notFound()`. React `cache()` shares the one read
 * between the three, so a build does not read Sanity three times per board
 * page (#3135).
 */
import { cache } from "react";
import { Effect } from "effect";
import { runPromise } from "@/lib/effect/runtime";
import { loadBoardPage } from "./loader";

/** The whole read, un-run: what `readBoardPage` runs and a test runs over
 *  `SanityService.layerTest`. */
export const boardPageProgram = (slug: string) =>
  loadBoardPage(slug).pipe(
    // The board team is this route's whole content: a failure takes the page with it.
    Effect.orDie,
  );

export const readBoardPage = cache((slug: string) =>
  runPromise(boardPageProgram(slug)),
);
