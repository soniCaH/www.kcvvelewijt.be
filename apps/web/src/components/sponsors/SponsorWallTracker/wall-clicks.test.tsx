/**
 * Event pins for the sponsor wall clicks (#3649): every wall click must reach
 * GA4 exactly once, with today's name and parameters, whichever page wrapper
 * surrounds the wall. Rendered through the real hook, `hashMemberId` included,
 * so a second handler on the way up would double-count here.
 */
import type { ReactNode } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  dataLayerEvents,
  dataLayerEventsNamed,
} from "@/lib/analytics/data-layer-events.mocks";
import { hashMemberId } from "@/lib/analytics/hash-member-id";
import { HomepageAnalytics } from "@/components/home/HomepageAnalytics";
import { SponsorsAnalytics } from "../SponsorsAnalytics";
import { SponsorWallTracker } from "./SponsorWallTracker";

// The same nesting the pages render: the page wrapper outside, the wall's
// tracker inside it.
const homepage = (wall: ReactNode) => (
  <HomepageAnalytics>
    <SponsorWallTracker source="homepage">{wall}</SponsorWallTracker>
  </HomepageAnalytics>
);
const sponsorsPage = (wall: ReactNode) => (
  <SponsorsAnalytics>
    <SponsorWallTracker source="sponsors">{wall}</SponsorWallTracker>
  </SponsorsAnalytics>
);

const tile = (
  <a
    href="https://sponsor.example"
    data-sponsor-id="s-1"
    data-sponsor-tier="sponsor"
  >
    Tile
  </a>
);
const featured = (
  <a
    href="https://sponsor.example"
    data-sponsor-id="f-1"
    data-sponsor-tier="hoofdsponsor"
    data-sponsor-featured="true"
  >
    Featured
  </a>
);

describe("sponsor wall clicks", () => {
  // Nothing outside the tracker handles a sponsor marker: if a page wrapper
  // kept its sponsor branch it would fire here, and in every test below it
  // would make the call count 2.
  it.each([
    ["homepage", HomepageAnalytics],
    ["/sponsors", SponsorsAnalytics],
  ])("%s wrapper alone does not handle a sponsor click", async (_, Page) => {
    render(<Page>{tile}</Page>);
    await userEvent.click(screen.getByRole("link", { name: "Tile" }));

    expect(
      dataLayerEvents().filter((e) =>
        String((e as Record<string, unknown>).event).startsWith("sponsor_c"),
      ),
    ).toEqual([]);
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("homepage tile: one sponsor_click with source homepage", async () => {
    render(homepage(tile));
    await userEvent.click(screen.getByRole("link", { name: "Tile" }));

    expect(dataLayerEvents()).toHaveLength(1);
    expect(dataLayerEvents()).toContainEqual({
      event: "sponsor_click",
      sponsor_id: hashMemberId("s-1"),
      tier: "sponsor",
      source: "homepage",
    });
  });

  it("never sends the raw sponsor id", async () => {
    render(
      homepage(
        <a href="https://x.example" data-sponsor-id="raw-secret">
          Secret
        </a>,
      ),
    );
    await userEvent.click(screen.getByRole("link", { name: "Secret" }));

    const params = dataLayerEvents()[0] as Record<string, unknown>;
    expect(params.sponsor_id).toBe(hashMemberId("raw-secret"));
  });

  it("/sponsors tile: one sponsor_click with source sponsors", async () => {
    render(sponsorsPage(tile));
    await userEvent.click(screen.getByRole("link", { name: "Tile" }));

    const clicks = dataLayerEventsNamed("sponsor_click");
    expect(clicks).toEqual([
      {
        event: "sponsor_click",
        sponsor_id: hashMemberId("s-1"),
        tier: "sponsor",
        source: "sponsors",
      },
    ]);
  });

  it("/sponsors featured card: one sponsor_featured_click, no sponsor_click", async () => {
    render(sponsorsPage(featured));
    await userEvent.click(screen.getByRole("link", { name: "Featured" }));

    const clicks = dataLayerEvents().filter(
      (e) => (e as Record<string, unknown>).event !== "sponsor_view",
    );
    expect(clicks).toEqual([
      {
        event: "sponsor_featured_click",
        sponsor_id: hashMemberId("f-1"),
        tier: "hoofdsponsor",
        source: "sponsors",
      },
    ]);
  });

  it("/sponsors fires sponsor_view once and the CTA once", async () => {
    render(
      sponsorsPage(
        <a href="#" data-sponsor-cta="true">
          Word sponsor
        </a>,
      ),
    );
    await userEvent.click(screen.getByRole("link", { name: "Word sponsor" }));

    expect(dataLayerEventsNamed("sponsor_view")).toHaveLength(1);
    expect(dataLayerEventsNamed("sponsor_cta_click")).toHaveLength(1);
  });

  it("homepage banner and identity buttons fire once, not as sponsor clicks", async () => {
    render(
      homepage(
        <>
          <a href="https://campaign.example" data-banner-slot="a">
            Banner
          </a>
          <a href="/club" data-identity-cta="onze_club">
            Identity
          </a>
        </>,
      ),
    );
    await userEvent.click(screen.getByRole("link", { name: "Banner" }));
    await userEvent.click(screen.getByRole("link", { name: "Identity" }));

    expect(dataLayerEvents()).toEqual([
      {
        event: "banner_click",
        position: "a",
        destination: "https://campaign.example",
      },
      { event: "identity_band_click", cta: "onze_club" },
    ]);
  });
});
