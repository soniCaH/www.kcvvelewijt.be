/**
 * The `/kalender` view over plain data (#3992, ADR 0003): the real hero, agenda
 * band and calendar widget render. The widget reads its URL state through
 * `next/navigation`, the framework edge.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { Match } from "@/lib/effect/match.schema";
import type { CalendarPageData } from "./loader";
import type { CalendarInitialState } from "./initial-state";
import { buildCalendarFeed } from "./utils";
import { CalendarPageView } from "./view";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/kalender",
}));

const nextMatch = {
  id: 501,
  date: new Date("2099-11-01T00:00:00Z"),
  time: "15:00",
  home_team: { id: 1235, name: "KCVV Elewijt" },
  away_team: { id: 2, name: "FC Elders" },
  status: "scheduled",
  kcvv_team_label: "A-Ploeg",
} as unknown as Match;

const seed: CalendarInitialState = {
  initialType: undefined,
  initialView: undefined,
  initialAbonneer: undefined,
  initialIsPhone: false,
};

const view = (over: Partial<CalendarPageData> = {}) => (
  <CalendarPageView feed={[]} teams={[]} upcoming={[]} {...seed} {...over} />
);

describe("CalendarPageView", () => {
  it("shows the agenda between the hero and the calendar", () => {
    render(view({ upcoming: [nextMatch] }));

    const hero = screen.getByRole("heading", { level: 1 });
    const agenda = screen.getByRole("heading", {
      level: 2,
      name: /komende wedstrijden/i,
    });
    const calendar = screen.getByRole("button", { name: "Maand" });
    expect(
      hero.compareDocumentPosition(agenda) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      agenda.compareDocumentPosition(calendar) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText("FC Elders")).toBeInTheDocument();
  });

  it("adds the ItemList JSON-LD only when the feed has an upcoming item", () => {
    const itemLists = (container: HTMLElement) =>
      [...container.querySelectorAll('script[type="application/ld+json"]')]
        .map((script) => JSON.parse(script.textContent ?? "{}"))
        .filter((data) => data["@type"] === "ItemList");

    const feedOn = (dateStart: string) =>
      buildCalendarFeed(
        [],
        [
          {
            id: "event-1",
            title: "Spaghetti-avond",
            href: "/evenementen/spaghetti-avond",
            dateStart,
            dateEnd: null,
            eventType: "Clubevent",
            location: null,
            source: "event",
          },
        ],
      );

    const { container, rerender } = render(view());
    expect(itemLists(container)).toEqual([]);

    rerender(view({ feed: feedOn("2000-01-01T18:00:00Z") }));
    expect(itemLists(container)).toEqual([]);

    rerender(view({ feed: feedOn("2099-11-15T18:00:00Z") }));
    expect(JSON.stringify(itemLists(container))).toContain(
      "/evenementen/spaghetti-avond",
    );
  });

  it("keeps the calendar, and says the agenda is unavailable, when its read failed", () => {
    render(view({ upcoming: null }));

    expect(screen.getByText(/even niet beschikbaar/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Maand" })).toBeInTheDocument();
  });
});
