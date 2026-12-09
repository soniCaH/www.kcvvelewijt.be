/**
 * The `/share` view with plain data (#3995, ADR 0003): no Sanity, no BFF, no
 * runtime. The deep link picks the tool's first item.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ShareItem } from "@/components/share";
import { SharePageView } from "./view";

const ARTICLE: ShareItem = {
  kind: "article",
  slug: "mosselfestijn",
  type: "announcement",
  title: "Mosselfestijn",
  spans: [{ text: "Mosselfestijn", accent: false }],
  date: "zaterdag 12 december",
  day: "12",
  month: "dec",
  time: "",
  location: "Sporthal",
  cover: null,
};

describe("SharePageView", () => {
  beforeEach(() => {
    // The tool keeps its story in localStorage (#3536): start on a fresh phone.
    localStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  it("renders the story generator over the data", () => {
    render(
      <SharePageView
        pageKey="share"
        matches={[]}
        players={[]}
        articles={[]}
        events={[]}
        initial={undefined}
      />,
    );

    expect(screen.getByRole("button", { name: "Inhoud" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Bewaar PNG" }),
    ).toBeInTheDocument();
  });

  it("opens a deep-linked article in the tool", () => {
    render(
      <SharePageView
        pageKey="a:mosselfestijn"
        matches={[]}
        players={[]}
        articles={[]}
        events={[]}
        initial={{ kind: "article", item: ARTICLE }}
      />,
    );

    expect(screen.getByTestId("share-preview")).toHaveTextContent(
      /Mosselfestijn/,
    );
  });

  it("starts the tool afresh when the deep link changes", () => {
    const { rerender } = render(
      <SharePageView
        pageKey="share"
        matches={[]}
        players={[]}
        articles={[]}
        events={[]}
        initial={undefined}
      />,
    );
    expect(screen.getByTestId("share-preview")).not.toHaveTextContent(
      /Mosselfestijn/,
    );

    rerender(
      <SharePageView
        pageKey="a:mosselfestijn"
        matches={[]}
        players={[]}
        articles={[]}
        events={[]}
        initial={{ kind: "article", item: ARTICLE }}
      />,
    );

    expect(screen.getByTestId("share-preview")).toHaveTextContent(
      /Mosselfestijn/,
    );
  });
});
