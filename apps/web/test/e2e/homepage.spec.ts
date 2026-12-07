import { expect, test } from "@playwright/test";
import { gotoBounded } from "./helpers/goto";

// Phase 4.D.2 (#1681) + Phase 4.5.C.1 (#1754) — Playwright e2e
// regression for the assembled homepage. The carousel was retired in
// 4.5.C.1: the hero is now a single static `<EditorialHero>` plus a
// 3-up `<FeaturedUitgelichtRow>`. Auto-rotation, thumb-strip, and
// pause-button tests have been removed; the integration here covers
// (a) page renders 200 with the new spine order, (b) sponsor-logo
// greyscale/hover. UpcomingMatches expand-collapse lives in
// `UpcomingMatches.test.tsx` only: it reads PSD matches, which staging cannot
// pin, and a duplicate assertion is a defect (#3131 §0.4). The hover-overflow
// guard (#2912) is not here either: E2E asserts no geometry (R15, #4008). The
// `overflow-x-clip` pair is held by `test/design/design-rules.test.ts` (R144),
// the hover by the `HoverOpensNoSidewaysScroll*` plays of
// `EditorialHero.stories.tsx` and the sticky header by `SiteHeader.stories.tsx`.
//
// The component-level Vitest + Storybook test-runner suites cover the
// behaviour of each homepage section in isolation. This spec exercises
// the **integration**: that page.tsx wires every section in the right
// order on `/` and that the cross-component interactions work against
// real CMS data.
//
// Section selectors lean on aria labels and roles set inside each
// component so the suite stays robust if the visual chrome shifts. A
// section that is missing fails the test, it never skips it: the suite
// runs against the pinned `staging` dataset, so missing data is a
// regression (#3087 §6, #3149).

test.describe("/ homepage integration (Phase 4.5.C.1)", () => {
  test.beforeEach(async ({ page }) => {
    await gotoBounded(page, "/");
  });

  test("renders the page without console errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await gotoBounded(page, "/");
    await expect(page.locator("h1")).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test("renders the R4.B spine ordering — clubshop closes the page after sponsors", async ({
    page,
  }) => {
    // Sections are identified by their aria-labels (set inside each
    // component). The R4.B-locked ordering on `/` is:
    //   hero → uitgelicht → event band → banner → news → upcoming →
    //   banner → youth → banner → sponsors → clubshop
    const sponsorsRegion = page.getByRole("region", { name: /onze sponsors/i });
    const clubshopRegion = page
      .getByRole("region", { name: /^clubshop$/i })
      .first();

    await expect(sponsorsRegion, "sponsors section").toBeVisible();
    await expect(clubshopRegion, "clubshop banner").toBeVisible();

    const sponsorsIndex = await sponsorsRegion.evaluate((el) =>
      Array.from(document.querySelectorAll("section, [role='region']")).indexOf(
        el,
      ),
    );
    const clubshopIndex = await clubshopRegion.evaluate((el) =>
      Array.from(document.querySelectorAll("section, [role='region']")).indexOf(
        el,
      ),
    );
    expect(sponsorsIndex).toBeGreaterThanOrEqual(0);
    expect(clubshopIndex).toBeGreaterThan(sponsorsIndex);
  });

  test("sponsors block: logo tiles greyscale by default and resolve to colour on hover", async ({
    page,
  }) => {
    const sponsorsSection = page.getByRole("region", {
      name: /onze sponsors/i,
    });
    await expect(sponsorsSection, "sponsors section").toBeVisible();
    const firstLogo = sponsorsSection
      .locator("img")
      .filter({ hasNot: page.locator("[data-decorative]") })
      .first();
    await expect(
      firstLogo,
      "sponsor logos render as italic fallback — no images to hover",
      // Count, not visibility: the logo is `loading="lazy"` below the fold,
      // so it reads as hidden until the hover below scrolls it into view.
    ).toHaveCount(1);

    // Default state: the image carries the `grayscale` class.
    await expect(firstLogo).toHaveClass(/grayscale/);

    // Hover the wrapping anchor (the `group`) — the image inherits
    // `group-hover:grayscale-0`. We assert via the computed filter style
    // rather than the class string because Tailwind's group-hover utility
    // only changes the runtime filter property, not the class list.
    const anchor = firstLogo.locator("xpath=ancestor::a[1]");
    await anchor.hover();
    await expect
      .poll(() =>
        firstLogo.evaluate((el) => window.getComputedStyle(el).filter),
      )
      .not.toContain("grayscale(1)");
  });
});
