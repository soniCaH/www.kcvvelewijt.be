/**
 * The event detail view over plain data (#3992, ADR 0003): the real hero, CTAs,
 * view tracker and related row render; nothing is faked.
 */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { dataLayerEventsNamed } from "@/lib/analytics/data-layer-events.mocks";
import type { EventDetailVM } from "@/lib/repositories/event.repository";
import type { RelatedRowItem } from "@/lib/utils/related-content.types";
import { EventPageView } from "./view";
import type { EventPageData } from "./loader";

const event = (over: Partial<EventDetailVM> = {}): EventDetailVM => ({
  id: "event-1",
  updatedAt: "2026-04-01T12:00:00Z",
  title: "Spaghetti-avond",
  slug: "spaghetti-avond",
  eventType: "Clubevent",
  dateStart: "2026-04-15T18:00:00Z",
  dateEnd: null,
  location: "Sportpark Driesput, Elewijt",
  coverImageUrl: null,
  coverImageAlt: null,
  externalLink: null,
  ...over,
});

const data = (over: Partial<EventPageData> = {}): EventPageData => ({
  event: event(),
  canonicalUrl: "https://www.kcvvelewijt.be/evenementen/spaghetti-avond",
  eventJsonLdInput: undefined,
  relatedRowItems: [],
  ...over,
});

const related: RelatedRowItem[] = [
  {
    title: "Kerstmarkt",
    href: "/evenementen/kerstmarkt",
    badge: "EVENEMENT",
    analyticsId: "event-2",
    analyticsSource: "domain",
    analyticsType: "event",
    analyticsTargetSlug: "kerstmarkt",
  },
];

describe("EventPageView", () => {
  it("names the event, with an up-link to the list", () => {
    render(<EventPageView {...data()} />);

    expect(
      screen.getByRole("heading", { level: 1, name: /Spaghetti-avond/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Evenementen/ })).toHaveAttribute(
      "href",
      "/evenementen",
    );
  });

  it("offers the reserve button only when the event has an external link", () => {
    const { unmount } = render(<EventPageView {...data()} />);
    expect(
      screen.queryByRole("link", { name: /Reserveer/i }),
    ).not.toBeInTheDocument();
    unmount();

    render(
      <EventPageView
        {...data({
          event: event({
            externalLink: {
              url: "https://tickets.example.com",
              label: "Reserveer",
            },
          }),
        })}
      />,
    );
    expect(screen.getByRole("link", { name: /Reserveer/i })).toHaveAttribute(
      "href",
      "https://tickets.example.com",
    );
  });

  it("fires event_view for the event's slug and type", () => {
    render(<EventPageView {...data()} />);

    expect(dataLayerEventsNamed("event_view")).toEqual([
      expect.objectContaining({
        event_slug: "spaghetti-avond",
        event_type: "Clubevent",
      }),
    ]);
  });

  it("renders the related row under the hero", () => {
    render(<EventPageView {...data({ relatedRowItems: related })} />);

    expect(screen.getByRole("link", { name: /Kerstmarkt/ })).toHaveAttribute(
      "href",
      "/evenementen/kerstmarkt",
    );
  });

  it("shows the cover photo only when the event has one", () => {
    const { container, rerender } = render(<EventPageView {...data()} />);
    expect(container.querySelector("figure img")).toBeNull();

    rerender(
      <EventPageView
        {...data({
          event: event({
            // The shape `EVENT_BY_SLUG` builds: asset URL plus the crop params.
            coverImageUrl:
              "https://cdn.sanity.io/images/vhb33jaz/production/spaghetti-1600x900.jpg?w=1200&h=675&q=80&fm=webp&fit=crop&crop=focalpoint&fp-x=0.3&fp-y=0.4",
          }),
        })}
      />,
    );
    const src = container.querySelector("figure img")?.getAttribute("src");
    expect(src).toMatch(
      /^https:\/\/cdn\.sanity\.io\/images\/vhb33jaz\/production\/spaghetti-1600x900\.jpg\?/,
    );
    expect(src).toContain("fp-x=0.3");
  });

  it("gives the cover the editor's alt text, and an empty alt when there is none", () => {
    const coverImageUrl =
      "https://cdn.sanity.io/images/vhb33jaz/production/spaghetti-1600x900.jpg?w=1200&h=675&q=80&fm=webp&fit=crop";
    const { container, rerender } = render(
      <EventPageView
        {...data({
          event: event({ coverImageUrl, coverImageAlt: "Gezellige tafels" }),
        })}
      />,
    );
    expect(container.querySelector("figure img")?.getAttribute("alt")).toBe(
      "Gezellige tafels",
    );

    rerender(<EventPageView {...data({ event: event({ coverImageUrl }) })} />);
    expect(container.querySelector("figure img")?.getAttribute("alt")).toBe("");
  });

  it("adds the Event JSON-LD only when the loader found a place for it", () => {
    const { container, rerender } = render(<EventPageView {...data()} />);
    const types = () =>
      [...container.querySelectorAll('script[type="application/ld+json"]')].map(
        (script) => JSON.parse(script.textContent ?? "{}")["@type"],
      );
    expect(types()).toEqual(["BreadcrumbList"]);

    rerender(
      <EventPageView
        {...data({
          eventJsonLdInput: {
            name: "Spaghetti-avond",
            startDate: "2026-04-15T18:00:00Z",
            location: "Sportpark Driesput, Elewijt",
            url: "https://www.kcvvelewijt.be/evenementen/spaghetti-avond",
          },
        })}
      />,
    );
    expect(types()).toEqual(["BreadcrumbList", "Event"]);
  });
});
