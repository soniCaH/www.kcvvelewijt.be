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
 * clientWidth` stays 0). So the bar is stood in for by `html` padding that
 * takes the same 15px: the viewport keeps its width, `<body>` loses 15px,
 * which is the whole arithmetic of a real bar. Sideways overflow then shows
 * as `<body>` content wider than `<body>`.
 */
export const expectNoSidewaysScroll = async (): Promise<void> => {
  const stand = document.createElement("style");
  stand.textContent = `html{padding-right:${SCROLLBAR_PX}px}`;
  document.head.append(stand);
  try {
    await settle();
    const { body, documentElement } = document;
    // Guard: if the stand-in took no width, the assertion proves nothing.
    expect(window.innerWidth - body.clientWidth).toBeGreaterThanOrEqual(
      SCROLLBAR_PX,
    );
    expect(documentElement.clientWidth).toBe(window.innerWidth);
    expect(body.scrollWidth).toBeLessThanOrEqual(body.clientWidth);
  } finally {
    stand.remove();
  }
};
