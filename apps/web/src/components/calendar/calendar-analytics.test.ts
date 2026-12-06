import { describe, it, expect, vi, beforeEach } from "vitest";
import { trackKalenderItemClick } from "./calendar-analytics";
import { dataLayerEvents } from "@/lib/analytics/data-layer-events.mocks";

describe("trackKalenderItemClick", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(["match", "event", "article"] as const)(
    "fires kalender_item_click with source=%s",
    (source) => {
      trackKalenderItemClick(source);
      expect(dataLayerEvents()).toContainEqual({
        event: "kalender_item_click",
        source,
      });
    },
  );
});
