import type { StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { settle } from "./settle";

/** A classic Windows scrollbar is 15-17px; 15px is the one Chrome ships. */
const SCROLLBAR_PX = 15;

/**
 * A `play` that fails when a breakout would scroll the page sideways under a
 * CLASSIC scrollbar (#4028). `100vw` counts the bar, the content box does
 * not, so a breakout sized in `vw` is one bar-width too wide. Overlay
 * scrollbars (macOS) and headless Chromium take no width, which is why every
 * capture looked fine. Forcing `::-webkit-scrollbar{width:15px}` does not
 * help: headless Chromium still hides it (measured: `innerWidth -
 * clientWidth` stays 0). So when the run has no bar of its own, one is stood
 * in for by `html` padding that takes the same 15px: the viewport keeps its
 * width, `<body>` loses 15px, which is the whole arithmetic of a real bar. A
 * run that already has a bar (headed, or "always show scrollbars") is
 * measured as it is. Sideways overflow shows as `<body>` content wider than
 * `<body>`.
 */
export const expectNoSidewaysScroll = async (): Promise<void> => {
  const { body, documentElement } = document;
  const stand = document.createElement("style");
  try {
    if (window.innerWidth - documentElement.clientWidth === 0) {
      stand.textContent = `html{padding-right:${SCROLLBAR_PX}px}`;
      document.head.append(stand);
    }
    await settle();
    // Guard: if nothing takes width, the assertion below proves nothing.
    expect(window.innerWidth - body.clientWidth).toBeGreaterThanOrEqual(
      SCROLLBAR_PX,
    );
    expect(body.scrollWidth).toBeLessThanOrEqual(body.clientWidth);
  } finally {
    stand.remove();
  }
};

/**
 * The fields every sideways-scroll story shares: a `play` only, so no `vr`
 * capture, at one of the `kcvvBreakout*` viewports from `.storybook/preview.ts`.
 */
export const noSidewaysScrollStory = (
  viewport: "kcvvBreakout768" | "kcvvBreakout900" | "kcvvBreakout1040",
): Pick<StoryObj, "tags" | "globals" | "play"> => ({
  tags: ["!vr"],
  globals: { viewport: { value: viewport } },
  play: expectNoSidewaysScroll,
});
