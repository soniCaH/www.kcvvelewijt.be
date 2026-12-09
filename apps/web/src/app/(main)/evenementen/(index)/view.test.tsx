/**
 * The `/evenementen` view over plain data (#3992, ADR 0003): the real
 * `<EventsBrowser>` renders, nothing is faked.
 */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { EventListItemVM } from "@/lib/repositories/event.repository";
import { EvenementenPageView } from "./view";

const makeEvent = (
  overrides: Partial<EventListItemVM> = {},
): EventListItemVM => ({
  id: "event-1",
  title: "Spaghetti-avond",
  href: "/evenementen/spaghetti-avond",
  eventType: "Clubevent",
  dateStart: "2026-09-12T18:00:00Z",
  dateEnd: null,
  location: "Sportpark Driesput, Elewijt",
  source: "event",
  ...overrides,
});

describe("EvenementenPageView", () => {
  it("renders the page heading", () => {
    render(<EvenementenPageView events={[]} />);

    expect(
      screen.getByRole("heading", { level: 1, name: /Evenementen/i }),
    ).toBeInTheDocument();
  });

  it("renders an empty-state message when there are no upcoming events", () => {
    render(<EvenementenPageView events={[]} />);

    expect(screen.getByText(/Geen evenementen gepland/i)).toBeInTheDocument();
  });

  it("renders a ticket per feed item, linking event docs to /evenementen and event articles to /nieuws", () => {
    render(
      <EvenementenPageView
        events={[
          makeEvent(),
          makeEvent({
            id: "article-1",
            href: "/nieuws/jeugdtornooi-verslag",
            title: "Jeugdtornooi",
            eventType: "Jeugdwerking",
            source: "article",
            dateStart: "2026-09-20T10:00:00Z",
          }),
        ]}
      />,
    );

    // Event-doc ticket → detail route; article ticket → the article itself.
    expect(
      screen.getByRole("link", { name: /Spaghetti-avond/i }),
    ).toHaveAttribute("href", "/evenementen/spaghetti-avond");
    expect(screen.getByRole("link", { name: /Jeugdtornooi/i })).toHaveAttribute(
      "href",
      "/nieuws/jeugdtornooi-verslag",
    );
  });
});
