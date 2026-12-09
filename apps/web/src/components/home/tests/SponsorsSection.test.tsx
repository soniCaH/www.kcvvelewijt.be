/**
 * `<SponsorsSection>` over plain data (#3994): the real wall and tracker
 * render, nothing is mocked. The tracker owns the surface it sends on every
 * event, so the team page's wall reports like the homepage's (#3651).
 */
import { dataLayerEvents } from "@/lib/analytics/data-layer-events.mocks";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FakeIntersectionObserver } from "@/../tests/helpers/fake-observers.helpers";
import { hashMemberId } from "@/lib/analytics/hash-member-id";
import type { Sponsor } from "@/components/sponsors";
import { SponsorsSection } from "../index";

const sponsor: Sponsor = {
  id: "s1",
  name: "Hoofdsponsor BV",
  logo: "https://cdn.example.com/logo.png",
  url: "https://example.com",
  tier: "hoofdsponsor",
};

describe("SponsorsSection", () => {
  it("renders the sponsors it is given", () => {
    const { container } = render(
      <SponsorsSection source="team" sponsors={[sponsor]} />,
    );

    expect(container.querySelector("[data-sponsor-id]")).toBeInTheDocument();
  });

  describe.each(["team", "homepage"] as const)(
    "on the %s surface",
    (source) => {
      beforeEach(() => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        FakeIntersectionObserver.reset();
        vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
      });

      afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
      });

      it("sends sponsor_click with the surface", async () => {
        const { container } = render(
          <SponsorsSection source={source} sponsors={[sponsor]} />,
        );
        const tile = container.querySelector<HTMLElement>("[data-sponsor-id]");
        expect(tile).not.toBeNull();
        await userEvent.click(tile!);

        expect(dataLayerEvents()).toContainEqual({
          event: "sponsor_click",
          sponsor_id: hashMemberId("s1"),
          tier: "hoofdsponsor",
          source,
        });
      });

      it("sends sponsor_impression with the surface after 1 s in view", () => {
        const { container } = render(
          <SponsorsSection source={source} sponsors={[sponsor]} />,
        );
        const tile = container.querySelector<HTMLElement>("[data-sponsor-id]");
        act(() => {
          FakeIntersectionObserver.latest()!.trigger([
            { target: tile!, isIntersecting: true, intersectionRatio: 1 },
          ]);
        });
        act(() => void vi.advanceTimersByTime(1000));

        expect(dataLayerEvents()).toContainEqual({
          event: "sponsor_impression",
          sponsor_id: hashMemberId("s1"),
          tier: "hoofdsponsor",
          source,
        });
      });
    },
  );
});
