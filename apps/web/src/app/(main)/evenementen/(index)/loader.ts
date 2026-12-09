/**
 * The events list page's data (#3992, ADR 0003): the upcoming feed, merged
 * from `event` documents and `articleType:event` articles (#1968). `page.tsx`
 * runs it; a test gives it `SanityService.layerTest` rows.
 */
import { Effect } from "effect";
import {
  findUpcomingEventFeed,
  type EventListItemVM,
} from "@/lib/repositories/event.repository";

export interface EvenementenPageData {
  readonly events: EventListItemVM[];
}

export const loadEvenementenPage = Effect.fn("loadEvenementenPage")(
  function* () {
    const events = yield* findUpcomingEventFeed();
    return { events } satisfies EvenementenPageData;
  },
);
