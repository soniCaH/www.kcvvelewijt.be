import { dataLayerEvents } from "@/lib/analytics/data-layer-events.mocks";
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { PageViewTracker } from "./PageViewTracker";

describe("<PageViewTracker>", () => {
  it("fires trackEvent on mount with the supplied params", () => {
    render(
      <PageViewTracker
        eventName="player_profile_view"
        params={{ slug: "x" }}
      />,
    );
    expect(dataLayerEvents()).toHaveLength(1);
    expect(dataLayerEvents()).toContainEqual({
      event: "player_profile_view",
      slug: "x",
    });
  });

  it("renders nothing", () => {
    const { container } = render(<PageViewTracker eventName="x" />);
    expect(container.firstChild).toBeNull();
  });

  it("does not re-fire when params change but eventName stays the same", () => {
    const { rerender } = render(
      <PageViewTracker
        eventName="player_profile_view"
        params={{ slug: "a" }}
      />,
    );
    rerender(
      <PageViewTracker
        eventName="player_profile_view"
        params={{ slug: "b" }}
      />,
    );
    expect(dataLayerEvents()).toHaveLength(1);
  });

  it("re-fires when eventName changes (different page)", () => {
    const { rerender } = render(
      <PageViewTracker
        eventName="player_profile_view"
        params={{ slug: "a" }}
      />,
    );
    rerender(
      <PageViewTracker eventName="team_profile_view" params={{ slug: "a" }} />,
    );
    expect(dataLayerEvents()).toHaveLength(2);
  });

  it("sends the params of the render that changed eventName, not the mount's", () => {
    const { rerender } = render(
      <PageViewTracker
        eventName="player_profile_view"
        params={{ slug: "a" }}
      />,
    );
    rerender(
      <PageViewTracker eventName="team_profile_view" params={{ slug: "b" }} />,
    );
    expect(dataLayerEvents()).toContainEqual({
      event: "team_profile_view",
      slug: "b",
    });
  });
});
