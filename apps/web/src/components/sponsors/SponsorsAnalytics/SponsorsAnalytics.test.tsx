import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import { dataLayerEventsNamed } from "@/lib/analytics/data-layer-events.mocks";
import { SponsorsAnalytics } from "./SponsorsAnalytics";

describe("SponsorsAnalytics", () => {
  it("fires sponsor_view once on mount", () => {
    render(
      <SponsorsAnalytics>
        <div>body</div>
      </SponsorsAnalytics>,
    );
    expect(dataLayerEventsNamed("sponsor_view")).toEqual([
      { event: "sponsor_view" },
    ]);
  });

  it("tracks the CTA button click", () => {
    render(
      <SponsorsAnalytics>
        <a data-sponsor-cta="true" href="#">
          Word sponsor
        </a>
      </SponsorsAnalytics>,
    );
    fireEvent.click(screen.getByText("Word sponsor"));
    expect(dataLayerEventsNamed("sponsor_cta_click")).toEqual([
      { event: "sponsor_cta_click" },
    ]);
  });

  it("ignores clicks outside the CTA, tile markers included", () => {
    render(
      <SponsorsAnalytics>
        <a data-sponsor-id="w1" href="#">
          tile
        </a>
      </SponsorsAnalytics>,
    );
    fireEvent.click(screen.getByText("tile"));
    expect(dataLayerEventsNamed("sponsor_cta_click")).toEqual([]);
  });
});
