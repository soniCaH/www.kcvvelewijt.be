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
    // The loader's first batch reaches the view (#3991): the grid holds an
    // article of its own, not the empty state.
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Nieuwsarchief",
    );
    await expect(
      page.locator('main article a[href^="/nieuws/"]').first(),
    ).toBeAttached();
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

  test("/galerij", async ({ page }) => {
    await smokeTest(page, { path: "/galerij" });
    // The loader's galleries reach the view (#3994): a gallery card, not the
    // empty state. The pinned fixture is the oldest, so it may sit past the
    // first window: any gallery will do.
    await expect(page.locator('a[href^="/galerij/"]').first()).toBeAttached();
    await expect(page.getByText("Nog geen fotogalerijen")).toHaveCount(0);
  });

  test("/kalender", async ({ page }) => {
    await smokeTest(page, { path: "/kalender" });
    // The loader's teams reach the view (#3992): the subscribe panel starts with
    // every team as a removable chip, which an empty teams list renders none of.
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Wedstrijdkalender",
    );
    await page.getByRole("button", { name: /Abonneer/ }).click();
    await expect(
      page.getByRole("button", { name: /^Verwijder / }).first(),
    ).toBeVisible();
  });

  test("/evenementen", async ({ page }) => {
    await smokeTest(page, { path: "/evenementen" });
    // The loader's feed reaches the view (#3992): the pinned event's ticket,
    // not the empty state.
    await expect(
      page.locator(`main a[href="/evenementen/${FIXTURES.eventSlug}"]`),
    ).toBeAttached();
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

  test("/club/contact", async ({ page }) => {
    await smokeTest(page, { path: "/club/contact" });
    // A key-contact card (#4110): the pinned staging `JVZ` node. The
    // fixed cards already render jeugd@, sponsoring@ and kevin@, so the card is
    // found by its role title, not by a `mailto:`.
    await expect(
      page
        .getByRole("main")
        .getByText(FIXTURES.keyContactRoleTitle, { exact: true })
        .first(),
    ).toBeVisible();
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
      // The loader's article reaches the view (#3991): its own headline, and
      // the way back to the listing.
      await expect(page.locator("h1").first()).not.toBeEmpty();
      await expect(page.getByTestId("up-link")).toHaveAttribute(
        "href",
        "/nieuws",
      );
    });
  }

  test("/spelers/[slug]", async ({ page }) => {
    await smokeTest(page, { path: `/spelers/${FIXTURES.playerSlug}` });
    // The loader's player reaches the view (#3993): their own name, and the
    // way back to the teams.
    await expect(page.getByTestId("player-hero")).toBeAttached();
    await expect(page.locator("h1").first()).toContainText("Breugelmans");
    await expect(page.getByTestId("up-link")).toHaveAttribute(
      "href",
      "/ploegen",
    );
  });

  // No such player is a real 404 from the same-segment layout, not a soft one
  // (#2968).
  test("/spelers/[slug] answers 404 for a player that does not exist", async ({
    page,
  }) => {
    await smokeTest(page, {
      path: "/spelers/e2e-no-such-player",
      expectedStatus: 404,
    });
  });

  // The segment's layout answers an unknown team with a real 404 for the
  // detail page and for its fixture list alike (#2968, #4126).
  test("/ploegen/[slug] and /ploegen/[slug]/wedstrijden answer 404 for a team that does not exist", async ({
    page,
  }) => {
    await smokeTest(page, {
      path: "/ploegen/e2e-no-such-team",
      expectedStatus: 404,
    });
    await smokeTest(page, {
      path: "/ploegen/e2e-no-such-team/wedstrijden",
      expectedStatus: 404,
    });
  });

  test("/ploegen/[slug]", async ({ page }) => {
    await smokeTest(page, { path: `/ploegen/${FIXTURES.teamSlug}` });
    // The loader's team reaches the view (#3990): its own heading, not a fallback.
    await expect(page.locator("h1").first()).toBeAttached();
    await expect(page.locator("h1").first()).not.toBeEmpty();
  });

  test("/staf/[slug]", async ({ page }) => {
    await smokeTest(page, { path: `/staf/${FIXTURES.staffSlug}` });
    // The loader's member reaches the view (#3993): their own name, and the
    // way back to the help page.
    await expect(page.getByTestId("staff-hero")).toBeAttached();
    await expect(page.locator("h1").first()).toContainText("Thyssens");
    await expect(page.getByTestId("up-link")).toHaveAttribute("href", "/hulp");
  });

  test("/staf/[slug] answers 404 for a staff member that does not exist", async ({
    page,
  }) => {
    await smokeTest(page, {
      path: "/staf/e2e-no-such-member",
      expectedStatus: 404,
    });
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

  // The legacy Gatsby URLs are live: an old link resolves its name-slug to the
  // person's PSD id and lands on the canonical profile (#2227, #3993). The
  // landing is asserted as some PSD id, not the pinned one: the pinned
  // documents are not seeded, so no other document of that name is ruled out.
  test("/player/[slug] redirects a name-slug to /spelers/[psdId]", async ({
    page,
  }) => {
    await smokeTest(page, { path: `/player/${FIXTURES.playerLegacySlug}` });
    await expect(page).toHaveURL(/\/spelers\/\d+$/);
  });

  test("/players/[slug] redirects a name-slug to /spelers/[psdId]", async ({
    page,
  }) => {
    await smokeTest(page, { path: `/players/${FIXTURES.playerLegacySlug}` });
    await expect(page).toHaveURL(/\/spelers\/\d+$/);
  });

  test("/staff/[slug] redirects a name-slug to /staf/[psdId]", async ({
    page,
  }) => {
    await smokeTest(page, { path: `/staff/${FIXTURES.staffLegacySlug}` });
    await expect(page).toHaveURL(/\/staf\/\d+$/);
  });

  // The redirect is a permanent one (308), read off the response itself (#4126).
  test("/player/[slug], /players/[slug] and /staff/[slug] answer a name-slug with a 308", async ({
    request,
  }) => {
    const cases = [
      { path: `/player/${FIXTURES.playerLegacySlug}`, to: /\/spelers\/\d+$/ },
      { path: `/players/${FIXTURES.playerLegacySlug}`, to: /\/spelers\/\d+$/ },
      { path: `/staff/${FIXTURES.staffLegacySlug}`, to: /\/staf\/\d+$/ },
    ];
    for (const { path, to } of cases) {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status(), path).toBe(308);
      expect(response.headers()["location"], path).toMatch(to);
    }
  });

  test("/player/[slug], /players/[slug] and /staff/[slug] answer 404 for a name nobody has", async ({
    page,
  }) => {
    await smokeTest(page, {
      path: "/player/e2e-no-such-person",
      expectedStatus: 404,
    });
    await smokeTest(page, {
      path: "/players/e2e-no-such-person",
      expectedStatus: 404,
    });
    await smokeTest(page, {
      path: "/staff/e2e-no-such-person",
      expectedStatus: 404,
    });
  });

  // The legacy youth URL is live: an old age token resolves to the team that
  // now holds it, as a permanent redirect (#2227, #3996). The redirect is read
  // off the response itself, not followed: the team page needs the BFF.
  test("/jeugd/[age] redirects an age token to /ploegen/[slug] with a 308", async ({
    request,
  }) => {
    const response = await request.get(`/jeugd/${FIXTURES.youthLegacyToken}`, {
      maxRedirects: 0,
    });
    expect(response.status()).toBe(308);
    expect(response.headers()["location"]).toMatch(
      new RegExp(`/ploegen/${FIXTURES.youthLegacyTeamSlug}$`),
    );
  });

  test("/jeugd/[age] answers 404 for an age no youth team has", async ({
    page,
  }) => {
    await smokeTest(page, { path: "/jeugd/u99", expectedStatus: 404 });
  });

  // No such event is a real 404 from the same-segment layout, not a soft one
  // (#2968, #3996).
  test("/evenementen/[slug] answers 404 for an event that does not exist", async ({
    page,
  }) => {
    await smokeTest(page, {
      path: "/evenementen/e2e-no-such-event",
      expectedStatus: 404,
    });
  });

  test("/evenementen/[slug]", async ({ page }) => {
    // The legacy `/events/[slug]` → `/evenementen/[slug]` redirect is
    // covered by next.config.test.ts.
    await smokeTest(page, { path: `/evenementen/${FIXTURES.eventSlug}` });
    // The loader's event reaches the view (#3992): its own title and the
    // agenda CTA, not the not-found page.
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Zet in agenda" }),
    ).toBeVisible();
  });

  test("/galerij/[slug]", async ({ page }) => {
    await smokeTest(page, { path: `/galerij/${FIXTURES.gallerySlug}` });
  });

  // No such gallery is a real 404 from the same-segment layout, not a soft one
  // (#2968, #4126).
  test("/galerij/[slug] answers 404 for a gallery that does not exist", async ({
    page,
  }) => {
    await smokeTest(page, {
      path: "/galerij/e2e-no-such-gallery",
      expectedStatus: 404,
    });
  });

  test("/club/[slug]", async ({ page }) => {
    await smokeTest(page, { path: `/club/${FIXTURES.clubPageSlug}` });
    // The loader's page reaches the view (#3994): its own body, not a fallback.
    await expect(page.getByText("Dit is een vaste E2E-fixture")).toBeAttached();
  });

  // No such page is a real 404 from the same-segment layout, not a soft one
  // (#2968).
  test("/club/[slug] answers 404 for a CMS page that does not exist", async ({
    page,
  }) => {
    await smokeTest(page, {
      path: "/club/e2e-no-such-cms-page",
      expectedStatus: 404,
    });
  });
});

// The route handlers that read through the loaders (#3995): no page to smoke,
// so each answers its own contract over `request`.
test.describe("route handlers", () => {
  test("/sitemap.xml lists the site's routes as valid XML", async ({
    request,
  }) => {
    const response = await request.get("/sitemap.xml");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("xml");
    const xml = await response.text();
    expect(xml).toContain("<urlset");
    // The Sanity reads reached the file: at least one article is in it.
    expect(xml).toMatch(/<loc>[^<]*\/nieuws\/[^<]+<\/loc>/);
    // Next writes `<loc>` unescaped: a bare `&` makes the file invalid (#3672).
    expect(xml).not.toMatch(/<loc>[^<]*&(?!amp;|lt;)/);
  });

  test("/api/search answers a lexical query with its results", async ({
    request,
  }) => {
    const response = await request.get("/api/search?q=kcvv");
    expect(response.status()).toBe(200);
    const body: unknown = await response.json();
    expect(body).toEqual(
      expect.objectContaining({
        query: "kcvv",
        count: expect.any(Number),
        results: expect.any(Array),
      }),
    );
    // Public and CDN-cacheable per query (`searchCacheControl`, #4126).
    expect(response.headers()["cache-control"]).toBe(
      "public, s-maxage=60, stale-while-revalidate=300",
    );
  });

  test("/api/calendar.ics serves the matches and the club activities as one feed", async ({
    request,
  }) => {
    const response = await request.get("/api/calendar.ics?events=1");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/calendar");
    const body = await response.text();
    expect(body).toContain("BEGIN:VCALENDAR");
    // The pinned staging event is upcoming (see `evenementen.spec.ts`), so the
    // club-activities half of the feed holds at least it.
    expect(body).toContain("BEGIN:VEVENT");
    // The with-activities filename and the public 15 minute cache
    // (`composeCalendar`, `calendarCacheControl`, #4126).
    expect(response.headers()["content-disposition"]).toBe(
      'attachment; filename="kcvv-wedstrijden-en-activiteiten.ics"',
    );
    expect(response.headers()["cache-control"]).toBe(
      "max-age=900, s-maxage=900",
    );
  });

  test("/api/calendar.ics without the events flag names the matches-only file", async ({
    request,
  }) => {
    const response = await request.get("/api/calendar.ics");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-disposition"]).toBe(
      'attachment; filename="kcvv-wedstrijden.ics"',
    );
  });

  test("/api/matches/upcoming serves the BFF list to any origin", async ({
    request,
  }) => {
    const response = await request.get("/api/matches/upcoming");
    expect(response.status()).toBe(200);
    expect(response.headers()["access-control-allow-origin"]).toBe("*");
    expect(Array.isArray(await response.json())).toBe(true);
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
