/**
 * The event read the layout, the page and `generateMetadata` share (#3992).
 *
 * Subject read: the event is this route's entire content, so a failed read
 * takes it down with it via `Effect.orDie` (#2864). Wrapped in React `cache()`
 * so the same-segment `layout.tsx` (existence check, #2968),
 * `generateMetadata` and the page share one `findEventBySlug` per request
 * instead of three (#2441). The loader's `findEvents` and galleries reads are
 * a second, necessary call: they depend on the event's id and only run once
 * existence is confirmed.
 */
import { cache } from "react";
import { Effect } from "effect";
import { runPromise } from "@/lib/effect/runtime";
import {
  findEventBySlug,
  type EventDetailVM,
} from "@/lib/repositories/event.repository";

export const readEvent = cache((slug: string) =>
  runPromise(
    findEventBySlug(slug).pipe(
      // The event is this page's whole content: a failure takes the page with it.
      Effect.orDie,
    ),
  ),
);

/**
 * The one not-found condition for this route — kept in one place, next to the
 * cached read, because it is compound (#2968 review): a missing document, or
 * one whose `dateStart` was cleared in Studio. GROQ projects `dateStart` via
 * `coalesce(dateStart, "")`, so a cleared field arrives as `""`, not `null` —
 * left unchecked, it would render `Invalid DateTime` instead of a clean 404.
 * Both `layout.tsx` and `page.tsx` call this one function so a future
 * tightening of the condition cannot drift between the two the way two
 * independent `!event || !event.dateStart` copies could.
 */
export const isEventNotFound = (event: EventDetailVM | null): event is null =>
  !event || !event.dateStart;
