import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { PlakboekLook } from "./PlakboekLook";
import type { ShareFormat } from "./look-parts";
import { buildMatchContent } from "./share-content";
import { type ShareSponsor, ShareSponsorContext } from "../shared/ShareSponsor";

const BAKKER: ShareSponsor = {
  id: "sponsor-1",
  name: "Bakkerij Peeters",
  logoUrl: null,
};

const draw = (format: ShareFormat, sponsor: ShareSponsor | null) =>
  render(
    <ShareSponsorContext.Provider value={sponsor}>
      <PlakboekLook
        content={buildMatchContent({
          template: "kickoff",
          matchName: "KCVV Elewijt — FC Opponent",
          score: "",
          minute: "",
          mood: "win",
          competition: "3de Provinciale B",
          dateTime: "Zaterdag · 20:00",
          squad: "A",
        })}
        format={format}
        theme="licht"
        wash="normaal"
        coverMode="foto"
        blocks={{}}
        fallbackIndex={0}
      />
    </ShareSponsorContext.Provider>,
  );

describe("PlakboekLook Matchbal plate (#3925)", () => {
  it("a story card says Matchbal before the sponsor", () => {
    draw("story", BAKKER);
    const plate = screen.getByTestId("share-sponsor");
    expect(plate).toHaveTextContent("Matchbal");
    expect(plate).toHaveTextContent("Bakkerij Peeters");
  });

  it("a square card shows the sponsor only, once", () => {
    draw("square", BAKKER);
    const plate = screen.getByTestId("share-sponsor");
    expect(plate).toHaveTextContent("Bakkerij Peeters");
    expect(plate).not.toHaveTextContent("Matchbal");
  });

  it.each(["story", "square"] as const)(
    "a %s card without a Matchbal has no plate",
    (format) => {
      draw(format, null);
      expect(screen.queryByTestId("share-sponsor")).not.toBeInTheDocument();
    },
  );
});
