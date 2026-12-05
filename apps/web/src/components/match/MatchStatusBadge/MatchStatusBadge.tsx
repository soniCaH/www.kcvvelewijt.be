import { cn } from "@/lib/utils/cn";
import type { MatchStatus } from "@/lib/utils/match-schedule.types";
import {
  isBadgeStatus,
  STATUS_WORDING,
  type BadgeStatus,
} from "@/lib/utils/match-status-wording";

// The words come from `STATUS_WORDING` (lib); only the tint lives here.
const BADGE_TINTS: Record<BadgeStatus, string> = {
  finished: "bg-cream text-ink",
  forfeited: "bg-cream-deep text-ink",
  postponed: "bg-cream-deep text-ink",
  stopped: "bg-warm text-ink",
  cancelled: "bg-card-red text-cream",
};

// Direction-D paper-chrome base (Phase 2 lock — see redesign-phase-2.md §6.5).
// Sharp corners, 2px ink border, 4px ink offset shadow, mono caps at the
// canonical label size with widened tracking. Tint class is appended per status.
const BASE_CLASS =
  "inline-block border-2 border-ink shadow-paper-sm px-2 py-[5px] " +
  "font-mono font-bold uppercase leading-none " +
  "text-[10px] tracking-[0.16em]";

export interface MatchStatusBadgeProps {
  status: MatchStatus | (string & {});
  className?: string;
}

export const MatchStatusBadge = ({
  status,
  className,
}: MatchStatusBadgeProps) => {
  if (!isBadgeStatus(status)) return null;

  const { abbreviation, longForm } = STATUS_WORDING[status];

  return (
    <span
      data-status={status}
      title={longForm}
      className={cn(BASE_CLASS, BADGE_TINTS[status], className)}
    >
      {abbreviation}
    </span>
  );
};
