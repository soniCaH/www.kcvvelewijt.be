/**
 * The word-lid view over plain data (#3995, ADR 0003): the real form renders.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WordLidPageView } from "./view";

const LEAD =
  "Speler, jeugdspeler, vrijwilliger, trainer of scheidsrechter — vul het formulier in en we nemen binnenkort contact met je op. Dit is een aanvraag: sommige ploegen zitten vol, dus een plekje is niet altijd gegarandeerd.";

describe("WordLidPageView", () => {
  it("keeps the page lead as it was", () => {
    render(<WordLidPageView contacts={{}} />);
    expect(screen.getByText(LEAD)).toBeInTheDocument();
  });

  it("renders the membership form under the hero", () => {
    const { container } = render(
      <WordLidPageView
        contacts={{
          speler: { name: "An Peeters", functionTitle: "Voorzitter" },
        }}
      />,
    );
    expect(container.querySelector("form")).not.toBeNull();
  });
});
