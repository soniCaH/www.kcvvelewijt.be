import { expect, test } from "@playwright/test";
import {
  ARTICLE_TYPES,
  discoverMatchId,
  discoverOpponentId,
  FIXTURES,
} from "./helpers/fixtures";
import { smokeTest } from "./helpers/smoke";

// Page-level smoke contract per PRD `docs/prd/archive/2026/page-level-testing-rework.md`
// §Decisions item 3 (route list) and item 4 (per-route assertions).
//
// Dynamic routes test the pinned `staging` subjects in `helpers/fixtures.ts`
// (#3148). Only the match is read off `/sitemap.xml` — see `discoverMatchId`.

test.describe("static routes", () => {
  test("/", async ({ page }) => {
    await smokeTest(page, { path: "/" });
  });

  test("/nieuws", async ({ page }) => {
    await smokeTest(page, { path: "/nieuws" });
  });

  test("/ploegen", async ({ page }) => {
    await smokeTest(page, { path: "/ploegen" });
    // The loader's teams reach the view (#3990): the listing's own flagship
    // links to the team, not the header nav.
    await expect(
      page
        .getByTestId("team-flagship")
        .and(page.locator(`a[href="/ploegen/${FIXTURES.teamSlug}"]`)),
    ).toBeAttached();
  });

  test("/jeugd", async ({ page }) => {
    await smokeTest(page, { path: "/jeugd" });
  });

  test("/kalender", async ({ page }) => {
    await smokeTest(page, { path: "/kalender" });
  });

  test("/evenementen", async ({ page }) => {
    await smokeTest(page, { path: "/evenementen" });
  });

  test("/sponsors", async ({ page }) => {
    await smokeTest(page, { path: "/sponsors" });
    // The loader's rows reach the view (#3981): the wall, not its empty state.
    await expect(
      page.getByRole("heading", { level: 2, name: "Onze sponsors" }),
    ).toBeAttached();
    await expect(page.getByText("Nog geen sponsors")).toHaveCount(0);
  });

  test("/club/bestuur", async ({ page }) => {
    await smokeTest(page, { path: "/club/bestuur" });
  });

  test("/club/word-lid", async ({ page }) => {
    await smokeTest(page, { path: "/club/word-lid" });
  });

  test("/club/jeugdbestuur", async ({ page }) => {
    await smokeTest(page, { path: "/club/jeugdbestuur" });
  });

  test("/club/angels", async ({ page }) => {
    await smokeTest(page, { path: "/club/angels" });
  });

  test("/club/geschiedenis", async ({ page }) => {
    await smokeTest(page, { path: "/club/geschiedenis" });
  });

  test("/club/ultras", async ({ page }) => {
    await smokeTest(page, { path: "/club/ultras" });
  });

  test("/hulp", async ({ page }) => {
    await smokeTest(page, { path: "/hulp" });
  });

  // The finder must ship in the prerendered HTML. Rendered client-only, it
  // arrives ~1900px taller than its placeholder and shoves the rest of the
  // page down after hydration. Raw HTML, no browser JS: a unit test mocks
  // this seam away.
  test("/hulp prerenders the finder", async ({ request }) => {
    const html = await (await request.get("/hulp")).text();
    // Only the finder's own section: a bailout elsewhere on the page is not
    // this test's business.
    const section = html.slice(
      html.indexOf('id="hulp"'),
      html.indexOf('id="structuur"'),
    );
    expect(section).toContain('aria-label="Filter op categorie"');
    expect(section).toContain('aria-label="Filter op doelgroep"');
    expect(section).not.toContain("BAILOUT_TO_CLIENT_SIDE_RENDERING");
  });

  test("/zoeken", async ({ page }) => {
    await smokeTest(page, { path: "/zoeken" });
  });

  test("/privacy", async ({ page }) => {
    await smokeTest(page, { path: "/privacy" });
  });

  test("/inhoud", async ({ page }) => {
    await smokeTest(page, { path: "/inhoud" });
  });

  test("/darts", async ({ page }) => {
    await smokeTest(page, { path: "/darts" });
  });

  test("/scheurkalender", async ({ page }) => {
    await smokeTest(page, { path: "/scheurkalender" });
  });

  // A full-screen tool: `globals.css` hides the site chrome while `#share-tool`
  // is on the page, so there is no <h1>, <nav> or <footer> to see. The route's
  // skeleton carries the same `#share-tool` id and is briefly in the DOM
  // beside the tool (#4067), so the subject is the save button only the tool has;
  // `smokeTest` waits for it before its image and console checks (#4069).
  test("/share", async ({ page }) => {
    await smokeTest(page, {
      path: "/share",
      siteChrome: false,
      ready: page.getByRole("button", { name: /^(Bewaar|Deel) PNG$/ }),
    });
  });
});

test.describe("dynamic routes", () => {
  for (const articleType of ARTICLE_TYPES) {
    test(`/nieuws/[slug] articleType=${articleType}`, async ({ page }) => {
      await smokeTest(page, {
        path: `/nieuws/${FIXTURES.articleSlugByType[articleType]}`,
      });
    });
  }

  test("/spelers/[slug]", async ({ page }) => {
    await smokeTest(page, { path: `/spelers/${FIXTURES.playerSlug}` });
  });

  test("/ploegen/[slug]", async ({ page }) => {
    await smokeTest(page, { path: `/ploegen/${FIXTURES.teamSlug}` });
    // The loader's team reaches the view (#3990): its own heading, not a fallback.
    await expect(page.locator("h1").first()).toBeAttached();
    await expect(page.locator("h1").first()).not.toBeEmpty();
  });

  test("/staf/[slug]", async ({ page }) => {
    await smokeTest(page, { path: `/staf/${FIXTURES.staffSlug}` });
  });

  test("/tegenstander/[clubId]", async ({ page, request }) => {
    const id = await discoverOpponentId(request);
    expect(id, "no match page links to an opponent").not.toBeNull();
    await smokeTest(page, { path: `/tegenstander/${id}` });
    // The loader's squads reach the view (#3989): at least one squad section.
    await expect(
      page.getByRole("region").getByRole("heading", { level: 2 }).first(),
    ).toBeAttached();
  });

  test("/tegenstander/[clubId] answers 404 for an id that is not a strict PSD id", async ({
    page,
  }) => {
    // The layout and the page both refuse it before any BFF read (#3486).
    await smokeTest(page, {
      path: "/tegenstander/123abc",
      expectedStatus: 404,
    });
  });

  test("/wedstrijd/[matchId]", async ({ page, request }) => {
    const id = await discoverMatchId(request);
    expect(id, "no match ids in sitemap").not.toBeNull();
    await smokeTest(page, { path: `/wedstrijd/${id}` });
  });

  test("/evenementen/[slug]", async ({ page }) => {
    // The legacy `/events/[slug]` → `/evenementen/[slug]` redirect is
    // covered by next.config.test.ts.
    await smokeTest(page, { path: `/evenementen/${FIXTURES.eventSlug}` });
  });

  test("/galerij/[slug]", async ({ page }) => {
    await smokeTest(page, { path: `/galerij/${FIXTURES.gallerySlug}` });
  });
});

test("404 — unknown route", async ({ page }) => {
  // A one-segment path no real route owns lands in the short-link catch-all
  // (`app/[shortLink]`, #3573), which looks the name up and calls
  // `notFound()`. The status is the point: a `loading.tsx` or `Suspense`
  // boundary above that segment would stream the not-found page as a 200 (a
  // soft 404), and the page text alone would not show it. Unknown slugs under
  // SSG routes (e.g. /nieuws/[slug]) are served by Next as 200 with cached
  // not-found content per `x-nextjs-prerender: 1`, so they cannot stand in.
  await smokeTest(page, {
    path: "/totally-unknown-path-no-matching-route",
    expectedStatus: 404,
  });
});

test("404 — unknown two-segment route is not a short link", async ({
  page,
}) => {
  await smokeTest(page, {
    path: "/totally-unknown/path-no-matching-route",
    expectedStatus: 404,
  });
});
