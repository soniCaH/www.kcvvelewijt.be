/**
 * The staff page over plain data (#3993, ADR 0003): the sections the loader's
 * data switches on and the JSON-LD the page emits. The reads are
 * `loader.test.ts`'s job; here the data is handed in as the loader returns it.
 * The children render for real.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import type { StaffPageData } from "./loader";
import { staffVM } from "./staff.fixtures";
import { StaffPageView } from "./view";

const data = (over: Partial<StaffPageData> = {}): StaffPageData => ({
  slug: "10049",
  member: staffVM(),
  fullName: "Dennis Thyssens",
  bio: [],
  hasRoles: false,
  hasContentBelowHero: false,
  relatedRowItems: [],
  ...over,
});

const jsonLd = (): unknown[] =>
  [...document.querySelectorAll('script[type="application/ld+json"]')].map(
    (script): unknown => JSON.parse(script.textContent ?? ""),
  );

describe("StaffPageView", () => {
  it("heads the page with the member's name, and a way back to the help page", () => {
    render(<StaffPageView {...data()} />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(
      "Dennis",
    );
    expect(screen.getByTestId("up-link").getAttribute("href")).toBe("/hulp");
  });

  it("emits the breadcrumb and the Person record, titled by the first position", () => {
    render(
      <StaffPageView
        {...data({
          member: staffVM({
            organigramPositions: [
              { _id: "node-1", title: "Voorzitter" },
              { _id: "node-2", title: "Secretaris" },
            ],
          }),
          hasRoles: true,
          hasContentBelowHero: true,
        })}
      />,
    );

    expect(jsonLd()).toMatchObject([
      { "@type": "BreadcrumbList" },
      {
        "@type": "Person",
        name: "Dennis Thyssens",
        url: expect.stringMatching(/\/staf\/10049$/),
        jobTitle: "Voorzitter",
      },
    ]);
  });

  it("shows the roles section when the member has positions or responsibilities", () => {
    const { unmount } = render(<StaffPageView {...data()} />);
    expect(screen.queryByText("Ziekte melden")).toBeNull();
    unmount();

    render(
      <StaffPageView
        {...data({
          member: staffVM({
            responsibilityPaths: [
              { title: "Ziekte melden", slug: "ziekte-melden" },
            ],
          }),
          hasRoles: true,
          hasContentBelowHero: true,
        })}
      />,
    );
    expect(screen.getByText("Ziekte melden")).toBeTruthy();
  });

  it("lists the related items", () => {
    render(
      <StaffPageView
        {...data({
          hasContentBelowHero: true,
          relatedRowItems: [
            { title: "U15", href: "/ploegen/kcvve-u15", badge: "PLOEG" },
          ],
        })}
      />,
    );

    expect(screen.getByRole("link", { name: /U15/ }).getAttribute("href")).toBe(
      "/ploegen/kcvve-u15",
    );
  });
});
