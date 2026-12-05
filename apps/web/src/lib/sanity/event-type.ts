import type { Event as SanityEvent } from "@/lib/sanity/sanity.types";

/**
 * Event category. Derived from the generated Sanity `event` schema so adding a
 * new enum value surfaces as a compile error on every `Record<EventType, …>`
 * map in `components/event/event-type-style.ts` (the tear-off date block + the
 * filter chips) rather than a silently-uncoloured surface.
 */
export type EventType = NonNullable<SanityEvent["eventType"]>;
