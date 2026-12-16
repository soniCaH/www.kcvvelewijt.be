"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LinkPendingDots } from "@/components/design-system/LinkPendingDots";
import { CaretLeft } from "@/lib/icons.redesign";
import { CHIP_LINK_CLASSES } from "../press-down";
import { trackEvent } from "@/lib/analytics/track-event";
import { UP_LINK_TOP_AIR, type UpLinkTone } from "./up-link-air";

export type { UpLinkTone };

export interface UpLinkProps {
  /** The structural parent's route — a fixed per-route fact, never derived
   *  from referrer or history (#2428). */
  href: string;
  /** The bare parent name, e.g. "Nieuws" — never "Terug naar …" (#2428). */
  label: string;
  /**
   * `ink` (default) — the paper chip on a cream/paper surface. `cream` — the
   * tone-swapped chip rendered *inside* a dark-register opening band, where
   * ink is invisible and a cream-on-cream offset shadow would double the
   * edge, so the shadow goes warm instead (#2442 rule 2).
   */
  tone?: UpLinkTone;
  className?: string;
}

// Plain string concatenation, not `cn()` (tailwind-merge): combining the
// `text-label` custom font-size token with a `text-ink` / `text-cream`
// colour in the same twMerge call gets the size silently dropped — twMerge
// files unrecognised size tokens under its text-colour group and keeps only
// the last one (#2769 / [[reference_twmerge_drops_custom_text_tokens]]).
// `<MonoLabel>` sidesteps the same trap the same way.
//
// Neither tone sets a focus ring: the global one (`globals.css`) takes its
// colour from the ground the chip sits on — jersey-deep on cream, warm inside
// the dark band the `cream` tone lives in (this chip is the first focusable
// element after the header on all 17 routes).
const TONE_CLASS: Record<UpLinkTone, string> = {
  ink: `${UP_LINK_TOP_AIR.ink} border-ink bg-cream text-ink`,
  cream: "border-cream bg-transparent text-cream shadow-warm",
};

/**
 * `<UpLink>` — the one up-link every detail route renders to its structural
 * parent (#2428/#2442). A bordered paper chip, not a bare text link: it
 * carries its own background (survives on any surface, including the dark
 * register) and reaches a 30px tap target from `border-2` + `py-2` around an
 * 11px `--text-label` line box, with no dependency on the type ramp.
 *
 * Placement is `<PageHero>`'s own job on the ten routes it opens (above the
 * opening for `band`/`cream` and `minimal`, inside the field for `band`/
 * `dark`) and `<UltrasHero>`'s for `/club/ultras`; the seven routes with a
 * bespoke opening (`MatchHero`, `PlayerHero`, `StaffHero`, `TeamHero`,
 * `EditorialHero`, `EventHero` — #2428 §5's sanctioned departures) render
 * this component directly, page-side. Always the container's left edge —
 * the chip never adopts the opening's own alignment (`<EventHero>` is
 * centred; the chip still isn't).
 *
 * **The chip owns its own top air (#2877).** `tone="ink"` carries `mt-12
 * lg:mt-16` (48px / 64px); `tone="cream"` carries none. Before this, no
 * vertical spacing lived here at all — whichever container hosted the chip
 * supplied the gap above it, and every hand-rendered route disagreed (32px /
 * 48px flat / 48→64px / 56→80px, plus further undocumented values on routes
 * `<PageHero>` also opens — `pt-10`, `pt-8`, `pt-12 sm:pt-16` among them —
 * that #2877's own audited table missed), because #2570 mounted the chip
 * inside whatever container each route already had rather than deciding the
 * value once. The value now lives here, the one place a route can't drift
 * it.
 */
export const UpLink = ({
  href,
  label,
  tone = "ink",
  className,
}: UpLinkProps) => {
  const pathname = usePathname();

  return (
    <Link
      href={href}
      data-testid="up-link"
      data-tone={tone}
      onClick={() => {
        // Reuses the existing `page_slug` param (unregistered, `registered: false`) for the
        // source route rather than minting a new one — the `nav_` family's
        // own convention (`nav_link_click` / `footer_link_click` mint none
        // of their own either, #2419/#2400) and GA4's 50 event-scoped
        // custom-dimension cap held 48 on 2026-12-04.
        trackEvent("nav_parent_click", {
          page_slug: pathname ?? "",
          destination: href,
        });
      }}
      className={`${CHIP_LINK_CLASSES} ${TONE_CLASS[tone]}${className ? ` ${className}` : ""}`}
    >
      <CaretLeft aria-hidden size={12} />
      {label}
      <LinkPendingDots
        spaced={false}
        tone={tone === "cream" ? "light" : "default"}
      />
    </Link>
  );
};
