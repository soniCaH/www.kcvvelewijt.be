/**
 * The player page over plain data (#3993, ADR 0003): the sections the loader's
 * data switches on, the JSON-LD the page emits, the analytics it mounts. The
 * reads are `loader.test.ts`'s job; here the data is handed in as the loader
 * returns it. The children render for real.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import type { PortableTextBlock } from "@portabletext/react";
import type { PlayerPageData } from "./loader";
import { bioWithPullquotes as sanityBio, playerVM } from "./player.fixtures";

// The loader widens the Sanity bio to the renderer's type (`loadPlayerPage`); so does this.
const bioWithPullquotes = (...marked: string[]) =>
  sanityBio(...marked) as PortableTextBlock[];
import { PlayerPageView } from "./view";

const data = (over: Partial<PlayerPageData> = {}): PlayerPageData => ({
  slug: "778",
  player: playerVM({ number: 7 }),
  fullName: "Glenn Breugelmans",
  personJsonLdEnabled: false,
  bio: undefined,
  hasBioPullquote: false,
  hasQuotesBlock: false,
  relatedRowItems: [],
  ...over,
});

const jsonLd = (): unknown[] =>
  [...document.querySelectorAll('script[type="application/ld+json"]')].map(
    (script): unknown => JSON.parse(script.textContent ?? ""),
  );

describe("PlayerPageView", () => {
  it("heads the page with the player's name, and a way back to the teams", () => {
    render(<PlayerPageView {...data()} />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(
      "Glenn",
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(
      "Breugelmans",
    );
    expect(screen.getByTestId("up-link").getAttribute("href")).toBe("/ploegen");
  });

  it("always emits the breadcrumb, and the Person record for an adult only", () => {
    const { unmount } = render(<PlayerPageView {...data()} />);
    expect(jsonLd()).toMatchObject([{ "@type": "BreadcrumbList" }]);
    unmount();

    render(<PlayerPageView {...data({ personJsonLdEnabled: true })} />);
    expect(jsonLd()).toMatchObject([
      { "@type": "BreadcrumbList" },
      {
        "@type": "Person",
        name: "Glenn Breugelmans",
        url: expect.stringMatching(/\/spelers\/778$/),
        jobTitle: "Middenvelder",
      },
    ]);
  });

  it("shows the bio, and the second marked run as its own quote block", () => {
    const bio = bioWithPullquotes("Een echte leider.", "Wint elk duel.");
    render(
      <PlayerPageView
        {...data({ bio, hasBioPullquote: true, hasQuotesBlock: true })}
      />,
    );

    expect(screen.getByTestId("quotesblock").textContent).toContain(
      "Wint elk duel.",
    );
    expect(document.body.textContent).toContain("Een echte leider.");
  });

  it("has no quote block when the bio marks fewer than two runs", () => {
    render(
      <PlayerPageView
        {...data({
          bio: bioWithPullquotes("Een echte leider."),
          hasBioPullquote: true,
        })}
      />,
    );

    expect(screen.queryByTestId("quotesblock")).toBeNull();
  });

  it("lists the related items, and nothing when there are none", () => {
    const { unmount } = render(<PlayerPageView {...data()} />);
    expect(screen.queryByText("Blijf nog even hangen.")).toBeNull();
    unmount();

    render(
      <PlayerPageView
        {...data({
          relatedRowItems: [
            {
              title: "A-ploeg",
              href: "/ploegen/eerste-elftallen-a",
              badge: "PLOEG",
            },
          ],
        })}
      />,
    );
    expect(
      screen.getByRole("link", { name: /A-ploeg/ }).getAttribute("href"),
    ).toBe("/ploegen/eerste-elftallen-a");
  });
});
