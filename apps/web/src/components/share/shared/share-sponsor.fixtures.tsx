import type { Decorator } from "@storybook/nextjs-vite";
import { type ShareSponsor, ShareSponsorContext } from "./ShareSponsor";

/**
 * A Matchbal sponsor for stories (#3925). The logo is a flat 2:1 block on
 * white, as a Sanity logo is: the VR rule allows no real logo or photo.
 */
export const STORY_MATCHBAL: ShareSponsor = {
  id: "sponsor-story",
  name: "Bakkerij Peeters",
  logoUrl: `data:image/svg+xml;base64,${btoa(
    "<svg xmlns='http://www.w3.org/2000/svg' width='200' height='100'><rect width='200' height='100' fill='#fff'/><rect x='40' y='30' width='120' height='40' fill='#b3262d'/></svg>",
  )}`,
};

/** Story decorator: draws the card with this Matchbal (#3925). */
export const withMatchbal = (
  sponsor: ShareSponsor = STORY_MATCHBAL,
): Decorator => {
  const WithMatchbal: Decorator = (Story) => (
    <ShareSponsorContext.Provider value={sponsor}>
      <Story />
    </ShareSponsorContext.Provider>
  );
  return WithMatchbal;
};
