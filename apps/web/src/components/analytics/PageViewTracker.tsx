"use client";

/**
 * <PageViewTracker> — fires a single `trackEvent(eventName, params)` call
 * once per mount. Use for `*_view` page-level events that should fire as
 * soon as the page hydrates (independent of scroll position).
 *
 * Mount once at the top of a page template. The component renders nothing.
 * Subsequent re-renders DO NOT re-fire; the event ID is captured at mount.
 */

import { useEffect, useRef } from "react";
import { trackEvent } from "@/lib/analytics/track-event";

export interface PageViewTrackerProps {
  eventName: string;
  params?: Record<string, unknown>;
}

export const PageViewTracker = ({
  eventName,
  params,
}: PageViewTrackerProps) => {
  // Mount-once semantics: `params` is read through a ref captured at mount, so a
  // changing param object doesn't re-fire. Pages remount on slug change, which
  // is the only legitimate re-fire trigger.
  const paramsRef = useRef(params);

  useEffect(() => {
    trackEvent(eventName, paramsRef.current);
  }, [eventName]);

  return null;
};
