import { expect, test } from "@playwright/test";
import { gotoBounded } from "./helpers/goto";
import { waitForHydrated } from "./helpers/hydration";

// #4036: the takeover's scroll lock sat on <body>, but <html> carries
// `overflow-x-clip` (#2912), so the root's overflow is not `visible` and
// <body>'s value is never propagated to the viewport — the page behind the
// open takeover kept scrolling. Only a real engine with real layout and a real
// wheel event can tell: happy-dom has no layout, and `window.scrollBy` moves
// a locked page anyway (programmatic scroll ignores `overflow: hidden`).

test.describe("NavTakeover scroll lock (#4036)", () => {
  test("the page behind the open takeover does not scroll, and the sticky header still sticks after close", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await gotoBounded(page, "/");

    const menu = page.getByRole("button", { name: "Open menu" });
    await waitForHydrated(menu);
    await menu.click();
    await expect(page.getByRole("dialog")).toBeVisible();

    await page.mouse.move(187, 400);
    await page.mouse.wheel(0, 600);
    // A wheel scroll is smooth; give a leaking one time to move.
    await page.waitForTimeout(400);
    expect(
      await page.evaluate(() => window.scrollY),
      "the page must not scroll behind the open takeover",
    ).toBe(0);

    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();

    await page.mouse.wheel(0, 600);
    await expect
      .poll(() => page.evaluate(() => window.scrollY), {
        message: "the page scrolls again once the takeover is closed",
      })
      .toBeGreaterThan(0);

    // Read the header in the same breath as the scroll position: a header at
    // y:0 passes whether it is sticky or not unless the page really scrolled.
    const headerTop = await page.evaluate(
      () => document.querySelector("header")?.getBoundingClientRect().top,
    );
    expect(headerTop, "the sticky header stays pinned after close").toBe(0);

    // The root's `overflow-x-clip` is back after the inline lock is released,
    // so the #2912 guard holds again.
    expect(
      await page.evaluate(
        () => getComputedStyle(document.documentElement).overflowX,
      ),
    ).toBe("clip");
  });
});
