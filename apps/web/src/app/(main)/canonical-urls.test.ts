/**
 * Tests for canonical URL metadata on dynamic routes.
 *
 * Verifies that all public dynamic routes include
 * `alternates.canonical` in their metadata, and that noindex routes do NOT
 * include canonical tags.
 *
 * A route's `generateMetadata` is one call of its metadata function over the
 * read it shares with its layout and page (`articleMetadata`, `teamMetadata`,
 * `boardMetadata`, …). No test goes through the `ManagedRuntime` behind that
 * read (#4126): the test calls the metadata function with plain data, or with
 * the route's loader run over `SanityService.layerTest`.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { Effect } from "effect";
import { SITE_CONFIG, DEFAULT_OG_IMAGE } from "@/lib/constants";
import { SanityService } from "@/lib/sanity/sanity-service";
import { parsePsdId } from "@/lib/utils/psd-id";
import { PAGE_BY_SLUG_QUERY } from "@/lib/repositories/page.repository";
import { TEAM_BY_SLUG_QUERY } from "@/lib/repositories/team.repository";
import type { OpponentPageData } from "./tegenstander/[clubId]/opponent-data";
import type { OpponentRead } from "./tegenstander/[clubId]/read";
import { articleMetadata } from "./nieuws/[slug]/loader";
import { articleVM } from "./nieuws/[slug]/article.fixtures";
import { playerMetadata } from "./spelers/[slug]/loader";
import { playerVM } from "./spelers/[slug]/player.fixtures";
import { staffMetadata } from "./staf/[slug]/loader";
import { staffVM } from "./staf/[slug]/staff.fixtures";
import { teamMetadata } from "./ploegen/[slug]/(detail)/loader";
import { teamRow, teamVM } from "./ploegen/[slug]/team.fixtures";
import { buildMatchMetadata } from "./wedstrijd/[matchId]/utils";
import { createMatchDetail } from "./wedstrijd/[matchId]/match-detail.fixtures";
import { clubPageMetadata, loadClubPage } from "./club/[slug]/loader";
import { boardMetadata } from "./club/board-page/metadata";
import { loadBoardPage } from "./club/board-page/loader";
import { opponentMetadata } from "./tegenstander/[clubId]/read";

// Module scope is deliberate: Vitest charges an import inside an `it()` body
// against `testTimeout`, while these are paid during the untimed collect
// phase (#2362).
const nieuwsDetail = await import("./nieuws/[slug]/page");
const spelers = await import("./spelers/[slug]/page");
const staf = await import("./staf/[slug]/page");
const ploegen = await import("./ploegen/[slug]/(detail)/page");
const wedstrijd = await import("./wedstrijd/[matchId]/page");
const privacy = await import("./privacy/page");
const clubSlug = await import("./club/[slug]/page");
const home = await import("../(landing)/(home)/page");
const nieuwsIndex = await import("../(landing)/nieuws/page");
const tegenstander = await import("./tegenstander/[clubId]/page");
const share = await import("./share/page");

// ── Fixtures ───────────────────────────────────────────────────────

const opponentData: OpponentPageData = {
  opponentName: "KVV St-Denijs Sport",
  sections: [],
  unavailableSquads: [],
  squadOrder: [],
};

/** `readOpponentPage`, answering the read it is given. */
const opponentRead = (answer: OpponentRead) =>
  vi.fn((_clubId: number) => Promise.resolve(answer));

const BESTUUR = {
  slug: "bestuur",
  fallbackDescription: "Het bestuur van KCVV Elewijt",
  fallbackTitle: "Bestuur",
};

// ── Tests ──────────────────────────────────────────────────────────

describe("Canonical URLs on dynamic routes", () => {
  it("/nieuws/[slug] includes canonical URL", () => {
    expect(articleMetadata("test-article", articleVM())).toHaveProperty(
      "alternates.canonical",
      `${SITE_CONFIG.siteUrl}/nieuws/test-article`,
    );
  });

  it("/spelers/[slug] includes canonical URL", () => {
    expect(playerMetadata("123", playerVM())).toHaveProperty(
      "alternates.canonical",
      `${SITE_CONFIG.siteUrl}/spelers/123`,
    );
  });

  it("/staf/[slug] includes canonical URL", () => {
    expect(staffMetadata("456", staffVM())).toHaveProperty(
      "alternates.canonical",
      `${SITE_CONFIG.siteUrl}/staf/456`,
    );
  });

  it("/ploegen/[slug] includes canonical URL", () => {
    expect(teamMetadata("eerste-ploeg", teamVM())).toHaveProperty(
      "alternates.canonical",
      `${SITE_CONFIG.siteUrl}/ploegen/eerste-ploeg`,
    );
  });

  it("/wedstrijd/[matchId] includes canonical URL", () => {
    expect(
      buildMatchMetadata(createMatchDetail({ id: 12345 }), 12345),
    ).toHaveProperty(
      "alternates.canonical",
      `${SITE_CONFIG.siteUrl}/wedstrijd/12345`,
    );
  });
});

describe("Canonical URLs backfilled via buildPageMetadata", () => {
  it("static page (/privacy) includes canonical URL", () => {
    const { metadata } = privacy;
    expect(metadata).toHaveProperty(
      "alternates.canonical",
      `${SITE_CONFIG.siteUrl}/privacy`,
    );
  });

  it("/club/[slug] includes canonical URL", async () => {
    const data = await Effect.runPromise(
      loadClubPage("praktische-informatie").pipe(
        Effect.provide(
          SanityService.layerTest({
            [PAGE_BY_SLUG_QUERY]: {
              id: "page-1",
              title: "Praktische Informatie",
              slug: "praktische-informatie",
              heroImageUrl: null,
              metaDescription: null,
              ogImageUrl: null,
              closingCta: null,
              body: null,
            },
          }),
        ),
      ),
    );
    expect(clubPageMetadata("praktische-informatie", data)).toHaveProperty(
      "alternates.canonical",
      `${SITE_CONFIG.siteUrl}/club/praktische-informatie`,
    );
  });

  it("board page (/club/bestuur) includes canonical URL", async () => {
    const metadata = await boardMetadata(BESTUUR, (slug) =>
      Effect.runPromise(
        loadBoardPage(slug).pipe(
          Effect.orDie,
          Effect.provide(
            SanityService.layerTest({
              [TEAM_BY_SLUG_QUERY]: teamRow({ slug, name: "Bestuur" }),
            }),
          ),
        ),
      ),
    );
    expect(metadata).toHaveProperty(
      "alternates.canonical",
      `${SITE_CONFIG.siteUrl}/club/bestuur`,
    );
  });

  // The page hands `boardMetadata` its own hand-written config; read off the
  // source, because its read goes through the `ManagedRuntime` (#4116).
  it("the /club/bestuur page asks for the bestuur board", () => {
    const source = readFileSync(
      resolve(__dirname, "club/bestuur/page.tsx"),
      "utf8",
    );
    expect(source.match(/slug: "[^"]*"/g)).toEqual([`slug: "${BESTUUR.slug}"`]);
  });
});

describe("Static listing canonicals (#2228)", () => {
  it("/ (homepage) canonicalizes to the site root", async () => {
    const metadata = await home.generateMetadata();
    expect(metadata).toHaveProperty(
      "alternates.canonical",
      SITE_CONFIG.siteUrl,
    );
  });

  it("/nieuws canonicalizes to /nieuws for every ?categorie view", () => {
    // Static `metadata` (#3483): one canonical for all query strings.
    expect(nieuwsIndex.metadata).toHaveProperty(
      "alternates.canonical",
      `${SITE_CONFIG.siteUrl}/nieuws`,
    );
  });
});

describe("Noindex routes do NOT have canonical URLs", () => {
  it("/tegenstander/[clubId] has robots noindex and no canonical", async () => {
    const metadata = await opponentMetadata(
      parsePsdId("11001"),
      opponentRead({ _tag: "Found", data: opponentData }),
    );
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata).not.toHaveProperty("alternates");
  });

  it.each([
    ["/nieuws/[slug]", articleMetadata("unknown", null)],
    ["/ploegen/[slug]", teamMetadata("unknown", null)],
  ])(
    "an unknown %s has robots noindex and no canonical",
    (_route, metadata) => {
      expect(metadata.robots).toEqual({ index: false, follow: false });
      expect(metadata).not.toHaveProperty("alternates");
    },
  );

  it("/share has robots noindex and no canonical", () => {
    const { metadata } = share;
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata).not.toHaveProperty("alternates");
  });
});

describe("/tegenstander/[clubId] names the opponent (#2464)", () => {
  const found = () => opponentRead({ _tag: "Found", data: opponentData });

  it("title names the opponent and is distinct from the /wedstrijd 'vs' title", async () => {
    const metadata = await opponentMetadata(parsePsdId("11001"), found());
    expect(metadata.title).toContain(opponentData.opponentName);
    expect(metadata.title).not.toBe(
      `KCVV Elewijt vs ${opponentData.opponentName}`,
    );
  });

  it("description and openGraph name the opponent, and og:image is the site default", async () => {
    const metadata = await opponentMetadata(parsePsdId("11001"), found());
    expect(metadata.description).toContain(opponentData.opponentName);
    expect(metadata.openGraph?.title).toContain(opponentData.opponentName);
    expect(metadata.openGraph?.description).toContain(
      opponentData.opponentName,
    );
    expect(metadata.openGraph?.images).toEqual([DEFAULT_OG_IMAGE]);
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata).not.toHaveProperty("alternates");
  });

  it("a non-numeric clubId returns a not-found title that still carries robots", async () => {
    const read = found();
    const metadata = await opponentMetadata(parsePsdId("not-a-number"), read);
    expect(metadata.title).toBeTruthy();
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata).not.toHaveProperty("alternates");
    expect(read).not.toHaveBeenCalled();
  });

  it("an unknown clubId returns a not-found title that still carries robots", async () => {
    const read = opponentRead({ _tag: "NotFound" });
    const metadata = await opponentMetadata(parsePsdId("99999"), read);
    expect(metadata.title).toBeTruthy();
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata).not.toHaveProperty("alternates");
    expect(read).toHaveBeenCalledWith(99999);
  });
});

describe("the build reads no slug page (#3135, flake class H)", () => {
  // Every Sanity and BFF read leaves over `fetch`, the outer boundary.
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ["nieuws/[slug]", nieuwsDetail],
    ["staf/[slug]", staf],
    ["spelers/[slug]", spelers],
    ["ploegen/[slug]", ploegen],
    ["wedstrijd/[matchId]", wedstrijd],
    ["tegenstander/[clubId]", tegenstander],
    ["club/[slug]", clubSlug],
  ])("%s enumerates nothing and reads nothing", async (_route, page) => {
    expect(await page.generateStaticParams()).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("board metadata rethrows the build-time bailout instead of baking generic metadata", async () => {
    const { DynamicServerError } =
      await import("next/dist/client/components/hooks-server-context");
    const bailout = new DynamicServerError("connection");
    await expect(
      boardMetadata(BESTUUR, () => Promise.reject(bailout)),
    ).rejects.toBe(bailout);
  });
});
