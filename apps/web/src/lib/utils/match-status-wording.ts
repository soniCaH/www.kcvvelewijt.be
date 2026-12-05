import type { MatchStatus } from "@kcvv/api-contract";

export type BadgeStatus = Extract<
  MatchStatus,
  "finished" | "forfeited" | "postponed" | "cancelled" | "stopped"
>;

interface StatusWording {
  abbreviation: string;
  longForm: string;
}

export const STATUS_WORDING: Readonly<
  Record<BadgeStatus, Readonly<StatusWording>>
> = {
  finished: { abbreviation: "FT", longForm: "Voltijd" },
  forfeited: { abbreviation: "FF", longForm: "Forfait" },
  postponed: { abbreviation: "PP", longForm: "Uitgesteld" },
  stopped: { abbreviation: "STOP", longForm: "Gestopt" },
  cancelled: { abbreviation: "CANC", longForm: "Geannuleerd" },
};

export const isBadgeStatus = (status: string): status is BadgeStatus => {
  return Object.hasOwn(STATUS_WORDING, status);
};

/**
 * The wording for a status, without the badge chrome. Lets tighter surfaces
 * (`<TeamAgendaRow>`'s 9px caption line) name a status in their own register
 * while still drawing the words from this one table — "Forfait" must not be
 * spelled differently on the match hero and on an agenda row (#2423).
 * `<MatchStatusBadge>` adds the tint per status on top of it.
 *
 * Returns `null` for a status with nothing to say (`scheduled`).
 */
export const matchStatusWording = (
  status: MatchStatus | (string & {}),
): StatusWording | null => {
  if (!isBadgeStatus(status)) return null;
  return STATUS_WORDING[status];
};
