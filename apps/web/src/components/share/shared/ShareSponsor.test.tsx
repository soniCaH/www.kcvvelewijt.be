import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  type ShareSponsor,
  ShareSponsorContext,
  SponsorPlate,
} from "./ShareSponsor";

const BAKKER: ShareSponsor = {
  id: "sponsor-1",
  name: "Bakkerij Peeters",
  logoUrl: "https://cdn.sanity.io/images/p/d/logo.png?w=400&q=80&fm=webp",
};

const plate = (sponsor: ShareSponsor | null, square = false) =>
  render(
    <ShareSponsorContext.Provider value={sponsor}>
      <SponsorPlate size={80} square={square} fallback={<span>KCVV</span>} />
    </ShareSponsorContext.Provider>,
  );

describe("SponsorPlate (#3925)", () => {
  it("draws the fallback, and no plate, without a Matchbal", () => {
    plate(null);
    expect(screen.getByText("KCVV")).toBeInTheDocument();
    expect(screen.queryByTestId("share-sponsor")).not.toBeInTheDocument();
  });

  it("a story plate says Matchbal before the logo, through the same-origin image route", () => {
    plate(BAKKER);
    expect(screen.getByText("Matchbal")).toBeInTheDocument();
    const logo = screen.getByRole("img", { name: /Bakkerij Peeters/ });
    expect(logo.getAttribute("src")).toMatch(/^\/_next\/image\?url=/);
    expect(screen.queryByText("KCVV")).not.toBeInTheDocument();
  });

  it("a square plate shows the logo only", () => {
    plate(BAKKER, true);
    expect(screen.queryByText("Matchbal")).not.toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: /Bakkerij Peeters/ }),
    ).toBeInTheDocument();
  });

  it("a Sponsor without a logo shows its name in the plate", () => {
    plate({ ...BAKKER, logoUrl: null }, true);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByTestId("share-sponsor")).toHaveTextContent(
      "Bakkerij Peeters",
    );
  });

  it("a long name without a logo wraps inside the logo's width limit", () => {
    const name = "Garage en Carrosserie Van den Broeck-Vanderstraeten";
    plate({ ...BAKKER, name, logoUrl: null });
    const text = screen.getByText(name);
    expect(text.style.maxWidth).toBe("400px");
    expect(text.style.whiteSpace).not.toBe("nowrap");
  });
});
