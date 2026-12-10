/**
 * The `/club/contact` view over plain data (#4116, ADR 0003): the real contact
 * page renders, nothing is mocked. The real `<MapEmbed>` mounts an iframe, and
 * happy-dom prints a "Failed to load iframe page" trace for it: expected, the
 * tests pass.
 */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ContactPageView } from "./view";

describe("ContactPageView", () => {
  it("renders the contact hero with the up-link to /club", () => {
    render(<ContactPageView keyContacts={[]} />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Contact",
    );
    const upLink = screen.getByTestId("up-link");
    expect(upLink).toHaveAttribute("href", "/club");
    expect(upLink).toHaveTextContent("De club");
  });

  it("merges the key contacts into the contact grid", () => {
    render(
      <ContactPageView
        keyContacts={[
          { role: "Voorzitter", name: "Jan Janssens", email: "jan@kcvv.be" },
        ]}
      />,
    );

    expect(screen.getByText("Jan Janssens")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /jan@kcvv\.be/ })).toHaveAttribute(
      "href",
      "mailto:jan@kcvv.be",
    );
  });

  it("names the page in the breadcrumb trail", () => {
    const { container } = render(<ContactPageView keyContacts={[]} />);

    const trail = container.querySelector(
      'script[type="application/ld+json"]',
    )?.innerHTML;
    expect(trail).toContain("/club/contact");
  });
});
