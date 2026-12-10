/**
 * What the request seeds the calendar widget's first render with (#3382,
 * #3480, #3788, #3875): reading it costs nothing on this `force-dynamic` page.
 * A deep link is then not painted as month/"all" and flipped after hydration;
 * the widget narrows `type` and `view` itself, and the URL stays the source of
 * truth after mount.
 */
import { KALENDER_ABONNEER_PARAM } from "@/components/calendar/abonneer";
import { firstParam } from "@/hooks/filterParam";
import { guessIsPhone } from "./guess-is-phone";

export interface CalendarSearchParams {
  type?: string | string[];
  view?: string | string[];
  [KALENDER_ABONNEER_PARAM]?: string | string[];
}

export interface CalendarInitialState {
  readonly initialType: string | undefined;
  readonly initialView: string | undefined;
  readonly initialAbonneer: string | undefined;
  readonly initialIsPhone: boolean;
}

export const readCalendarInitialState = (
  searchParams: CalendarSearchParams,
  requestHeaders: { get(name: string): string | null },
): CalendarInitialState => ({
  initialType: firstParam(searchParams.type),
  initialView: firstParam(searchParams.view),
  // Handed over raw: the widget validates it against the shown teams.
  initialAbonneer: firstParam(searchParams[KALENDER_ABONNEER_PARAM]),
  // Without an explicit `?view=` a phone's first paint is the agenda, not the
  // month grid it flips away from after mount. Per-request is safe here:
  // `force-dynamic`, never CDN-cached.
  initialIsPhone: guessIsPhone(requestHeaders),
});
