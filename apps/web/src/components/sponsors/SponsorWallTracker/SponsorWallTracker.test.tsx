import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import { dataLayerEventsNamed } from "@/lib/analytics/data-layer-events.mocks";
import { hashMemberId } from "@/lib/analytics/hash-member-id";
import { SponsorWallTracker } from "./SponsorWallTracker";

describe("SponsorWallTracker", () => {
  it("tracks a tile click with id + tier (delegated from a child element)", () => {
    render(
      <SponsorWallTracker>
        <a data-sponsor-id="w1" data-sponsor-tier="sponsor" href="#">
          <span>logo</span>
        </a>
      </SponsorWallTracker>,
    );
    fireEvent.click(screen.getByText("logo"));
    expect(dataLayerEventsNamed("sponsor_click")).toEqual([
      {
        event: "sponsor_click",
        sponsor_id: hashMemberId("w1"),
        tier: "sponsor",
      },
    ]);
    expect(dataLayerEventsNamed("sponsor_featured_click")).toEqual([]);
  });

  it("passes the surface through as the click source", () => {
    render(
      <SponsorWallTracker source="homepage">
        <a data-sponsor-id="w1" href="#">
          Tile
        </a>
      </SponsorWallTracker>,
    );
    fireEvent.click(screen.getByText("Tile"));
    expect(dataLayerEventsNamed("sponsor_click")).toEqual([
      {
        event: "sponsor_click",
        sponsor_id: hashMemberId("w1"),
        source: "homepage",
      },
    ]);
  });

  it("tracks a featured marquee click, and not as a tile click", () => {
    render(
      <SponsorWallTracker>
        <a
          data-sponsor-id="f1"
          data-sponsor-tier="hoofdsponsor"
          data-sponsor-featured="true"
          href="#"
        >
          Featured
        </a>
      </SponsorWallTracker>,
    );
    fireEvent.click(screen.getByText("Featured"));
    expect(dataLayerEventsNamed("sponsor_featured_click")).toEqual([
      {
        event: "sponsor_featured_click",
        sponsor_id: hashMemberId("f1"),
        tier: "hoofdsponsor",
      },
    ]);
    expect(dataLayerEventsNamed("sponsor_click")).toEqual([]);
  });

  it("sends no click for a marked tile that is not a link", () => {
    render(
      <SponsorWallTracker>
        <div data-sponsor-id="u1" data-sponsor-tier="sponsor">
          Unlinked
        </div>
      </SponsorWallTracker>,
    );
    fireEvent.click(screen.getByText("Unlinked"));
    expect(dataLayerEventsNamed("sponsor_click")).toEqual([]);
    expect(dataLayerEventsNamed("sponsor_featured_click")).toEqual([]);
  });

  it("ignores clicks outside any sponsor element", () => {
    render(
      <SponsorWallTracker>
        <div>plain</div>
      </SponsorWallTracker>,
    );
    fireEvent.click(screen.getByText("plain"));
    expect(dataLayerEventsNamed("sponsor_click")).toEqual([]);
    expect(dataLayerEventsNamed("sponsor_featured_click")).toEqual([]);
  });

  it("adds no layout box (display: contents)", () => {
    const { container } = render(
      <SponsorWallTracker>
        <span>wall</span>
      </SponsorWallTracker>,
    );
    expect(container.firstElementChild).toHaveClass("contents");
  });
});
