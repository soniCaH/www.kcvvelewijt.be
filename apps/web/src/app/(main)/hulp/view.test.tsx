/**
 * The `/hulp` view with plain data (#3995, ADR 0003): no Sanity, no runtime.
 */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { HulpPageView } from "./view";

describe("HulpPageView", () => {
  it("renders both doors, the FAQ finder and the closing contact band", () => {
    render(
      <HulpPageView
        members={[]}
        responsibilityPaths={[]}
        faqEntries={[]}
        structureIndex={{ posities: 0, mensen: 0, afdelingen: 0 }}
        youthTeamCard={{ teams: [], seasonYear: 2026, calendarYear: 2026 }}
      />,
    );

    expect(
      screen.getByRole("heading", { name: /Veelgestelde vragen/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Het organigram/ }),
    ).toBeInTheDocument();
    // The hero links to the contact page too: the band is the last such link.
    const contact = screen.getAllByRole("link", { name: /Contacteer de club/ });
    expect(contact.at(-1)).toHaveAttribute("href", "/club/contact");
  });
});
