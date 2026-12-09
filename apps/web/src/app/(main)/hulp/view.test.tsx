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

  const pageJsonLd = (faqEntries: { question: string; answer: string }[]) => {
    const { container } = render(
      <HulpPageView
        members={[]}
        responsibilityPaths={[]}
        faqEntries={faqEntries}
        structureIndex={{ posities: 0, mensen: 0, afdelingen: 0 }}
        youthTeamCard={{ teams: [], seasonYear: 2026, calendarYear: 2026 }}
      />,
    );
    return Array.from(
      container.querySelectorAll('script[type="application/ld+json"]'),
    ).map((script) => JSON.parse(script.textContent ?? "") as unknown);
  };

  it("ships the FAQ rich result when a path yields a question", () => {
    expect(
      pageJsonLd([
        { question: "Hoe schrijf ik me in?", answer: "Via de club." },
      ]),
    ).toContainEqual(
      expect.objectContaining({
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: "Hoe schrijf ik me in?",
            acceptedAnswer: { "@type": "Answer", text: "Via de club." },
          },
        ],
      }),
    );
  });

  it("ships no FAQ rich result without a question, and keeps the breadcrumb", () => {
    const data = pageJsonLd([]);

    expect(data).toContainEqual(
      expect.objectContaining({ "@type": "BreadcrumbList" }),
    );
    expect(data).not.toContainEqual(
      expect.objectContaining({ "@type": "FAQPage" }),
    );
  });
});
