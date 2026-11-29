/**
 * `/` (homepage) — failed-section regressions for #2505 review findings 1 + 3.
 *
 * Mocks each repository/service's `*Live` Layer directly (not `runPromise`
 * itself), so the real `degradeSection` / `Effect.catchAll` pipelines in
 * `page.tsx` actually run — the point of these tests is that the correct
 * guard is in place, not that the page can render at all.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { Effect, Layer } from "effect";
import { HttpBadGateway, HttpNotFound, type Match } from "@kcvv/api-contract";
import type { ArticleVM } from "@/lib/repositories/article.repository";
import type { TeamNavVM } from "@/lib/repositories/team.repository";
import type { EventVM } from "@/lib/repositories/event.repository";

const minimalArticle: ArticleVM = {
  id: "art-1",
  title: "Groenwit wint van Londerzeel",
  slug: "groenwit-wint-van-londerzeel",
  publishedAt: "2026-05-01T10:00:00Z",
  featured: false,
  coverImageUrl: "https://cdn.example.com/cover.jpg",
  tags: [],
  articleType: null,
  subjects: null,
  firstTransferFact: null,
  firstEventFact: null,
};

// `<SponsorsSection>` is its own async Server Component (reads
// `SponsorRepository` internally) — react-dom's `render()` cannot resolve an
// async component below the root the way the real RSC renderer does, so it
// throws "Only Server Components can be async at the moment" the moment
// `HomePage()`'s tree is rendered. Irrelevant to these two findings, so it
// is stubbed to a plain sync placeholder rather than pulled into these
// mocks' scope.
vi.mock("@/components/home/SponsorsSection/SponsorsSection", () => ({
  SponsorsSection: () => null,
}));

const { mockArticlesFindAll } = vi.hoisted(() => ({
  mockArticlesFindAll: vi.fn(),
}));

const { mockFindAllMatchbal } = vi.hoisted(() => ({
  mockFindAllMatchbal: vi.fn(),
}));

// No Matchbal band unless a test opts one in (#3918).
beforeEach(() => {
  mockArticlesFindAll.mockReturnValue(Effect.succeed([minimalArticle]));
  mockGetUpcomingMatches.mockReturnValue(Effect.succeed([]));
  mockFindAllMatchbal.mockReturnValue(Effect.succeed([]));
});

vi.mock("@/lib/repositories/sponsor.repository", async (importOriginal) => {
  const mod =
    await importOriginal<
      typeof import("@/lib/repositories/sponsor.repository")
    >();
  return {
    ...mod,
    SponsorRepositoryLive: Layer.succeed(mod.SponsorRepository, {
      findAll: () => Effect.die("not used by this suite"),
      findMatchbal: () => Effect.die("not used by this suite"),
      findAllMatchbal: mockFindAllMatchbal,
    }),
  };
});

vi.mock("@/lib/repositories/article.repository", async (importOriginal) => {
  const mod =
    await importOriginal<
      typeof import("@/lib/repositories/article.repository")
    >();
  return {
    ...mod,
    ArticleRepositoryLive: Layer.succeed(mod.ArticleRepository, {
      findForShare: () => Effect.die("not used by this suite"),
      // At least one article so the page's "nothing at all" early return
      // (`articles.length === 0 && matches.length === 0`) doesn't fire —
      // these tests are about the FirstTeamsBlock/agenda sections, not that
      // fallback screen.
      findAll: () => mockArticlesFindAll(),
      findBySlug: () => Effect.die("not used by this suite"),
      findPaginated: () => Effect.die("not used by this suite"),
      findTags: () => Effect.die("not used by this suite"),
      findRelated: () => Effect.die("not used by this suite"),
      findRelatedByPerson: () => Effect.die("not used by this suite"),
      findByLinkedMatch: () => Effect.die("not used by this suite"),
    }),
  };
});

const { mockGetNextMatches, mockGetMatches, mockGetUpcomingMatches } =
  vi.hoisted(() => ({
    mockGetNextMatches: vi.fn(),
    // The cached "coming matches, all teams" list behind the Matchbal band (#3918).
    mockGetUpcomingMatches: vi.fn(),
    // Backs the per-senior-team fan-out (`getTeamMatches`, via `lib/server/
    // match-data.ts`) — each describe block sets its own default in
    // `beforeEach` and overrides it per-test to discriminate finding 3 from
    // finding 1's combined `firstTeamsReadFailed`.
    mockGetMatches: vi.fn(),
  }));

vi.mock("@/lib/effect/services/BffService", async (importOriginal) => {
  const mod =
    await importOriginal<typeof import("@/lib/effect/services/BffService")>();
  return {
    ...mod,
    BffServiceLive: Layer.succeed(mod.BffService, {
      getMatches: mockGetMatches,
      getNextMatches: mockGetNextMatches,
      getMatchesWindow: () => Effect.die("not used by this suite"),
      getUpcomingMatches: mockGetUpcomingMatches,
      getMatchDetail: () => Effect.die("not used by this suite"),
      getRanking: () => Effect.die("not used by this suite"),
      getRelated: () => Effect.die("not used by this suite"),
      getOpponentHistory: () => Effect.die("not used by this suite"),
      getPlayerStats: () => Effect.die("not used by this suite"),
    }),
  };
});

// `getHomepage` is the single merged read (#2858) — banners and the
// placeholder now come back from one Effect, so a "placeholder read fails"
// case is simulated by making the whole `getHomepage()` call die/succeed;
// the banners half of the mocked return value is fixed to all-null slots,
// same as the pre-merge `getBanners` mock, so these tests still isolate the
// placeholder half.
const { mockGetHomepage } = vi.hoisted(() => ({
  mockGetHomepage: vi.fn(),
}));

vi.mock("@/lib/repositories/homepage.repository", async (importOriginal) => {
  const mod =
    await importOriginal<
      typeof import("@/lib/repositories/homepage.repository")
    >();
  return {
    ...mod,
    HomepageRepositoryLive: Layer.succeed(mod.HomepageRepository, {
      getHomepage: mockGetHomepage,
    }),
  };
});

// A `vi.fn()`, not a fixed `Effect.succeed(null)`, so the #2944 suite below
// can discriminate a failed read from a genuinely empty calendar — both of
// which the pre-fix code degraded to the same `null` (that collapse was the
// bug). Every other describe block sets its own default in `beforeEach`.
const { mockFindNextFeatured } = vi.hoisted(() => ({
  mockFindNextFeatured: vi.fn(),
}));

vi.mock("@/lib/repositories/event.repository", async (importOriginal) => {
  const mod =
    await importOriginal<
      typeof import("@/lib/repositories/event.repository")
    >();
  return {
    ...mod,
    EventRepositoryLive: Layer.succeed(mod.EventRepository, {
      findForShare: () => Effect.die("not used by this suite"),
      findAll: () => Effect.die("not used by this suite"),
      findUpcomingForList: () => Effect.die("not used by this suite"),
      findNextFeatured: mockFindNextFeatured,
      findBySlug: () => Effect.die("not used by this suite"),
    }),
  };
});

const { mockTeamsFindAll } = vi.hoisted(() => ({
  // Each describe block sets its own default in `beforeEach` — empty (no
  // senior teams, so no per-team BFF fan-out via `getTeamMatches`) unless a
  // test opts one in (finding 3's discriminating case below).
  mockTeamsFindAll: vi.fn(),
}));

vi.mock("@/lib/repositories/team.repository", async (importOriginal) => {
  const mod =
    await importOriginal<typeof import("@/lib/repositories/team.repository")>();
  return {
    ...mod,
    TeamRepositoryLive: Layer.succeed(mod.TeamRepository, {
      findAll: mockTeamsFindAll,
      findHiddenPsdIds: () => Effect.die("not used by this suite"),
      findBySlug: () => Effect.die("not used by this suite"),
      findAllForLanding: () => Effect.die("not used by this suite"),
      findByMemberId: () => Effect.die("not used by this suite"),
    }),
  };
});

// Imported at module scope — see CLAUDE.md "Import the module under test at
// module scope". The mock factories above close over hoisted `vi.fn()`s, so
// a dynamic `await import()` is unnecessary here (no TDZ risk: nothing in
// these factories reads a module-scope `const`).
const { default: HomePage } = await import("./page");

describe("/ — a failed placeholder read keeps the page (#2505 review finding 1)", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mockGetNextMatches.mockReturnValue(Effect.succeed([]));
    mockTeamsFindAll.mockReturnValue(Effect.succeed([]));
    mockFindNextFeatured.mockReturnValue(Effect.succeed(null));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("survives a placeholder read that dies (real Sanity defect shape) and falls back to the nothing-authored copy", async () => {
    mockGetHomepage.mockReturnValue(
      Effect.die(new Error("Sanity is unreachable")),
    );

    const element = await HomePage();
    render(element);

    // The band rendered at all (no rejection reached the caller) and picked
    // the honest "nothing authored" fallback — not the outage copy, since
    // the match reads themselves succeeded.
    expect(
      screen.getByText("Nog geen wedstrijden ingepland."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/even niet beschikbaar/i),
    ).not.toBeInTheDocument();
  });

  it("still renders the authored notice when the placeholder read succeeds", async () => {
    mockGetHomepage.mockReturnValue(
      Effect.succeed({
        banners: { bannerSlotA: null, bannerSlotB: null, bannerSlotC: null },
        placeholder: {
          announcementText:
            "Groenwit maakt zich klaar voor het nieuwe seizoen.",
        },
      }),
    );

    const element = await HomePage();
    render(element);

    expect(
      screen.getByText("Groenwit maakt zich klaar voor het nieuwe seizoen."),
    ).toBeInTheDocument();
  });
});

describe("/ — the sponsor wall sends no section-level impression (#3650)", () => {
  beforeEach(() => {
    mockGetNextMatches.mockReturnValue(Effect.succeed([]));
    mockTeamsFindAll.mockReturnValue(Effect.succeed([]));
    mockFindNextFeatured.mockReturnValue(Effect.succeed(null));
    mockGetHomepage.mockReturnValue(
      Effect.succeed({
        banners: { bannerSlotA: null, bannerSlotB: null, bannerSlotC: null },
        placeholder: null,
      }),
    );
  });

  // The per-tile dwell impression lives in <SponsorWallTracker>; a
  // <TrackInView eventName="sponsor_impression"> around the section would
  // count the wall again, without a sponsor id.
  it("wraps no section in a sponsor_impression in-view tracker", async () => {
    const element = await HomePage();
    const { container } = render(element);

    expect(
      container.querySelector('[data-track-event="sponsor_impression"]'),
    ).toBeNull();
  });
});

// One senior team, so the per-team fan-out (`getTeamMatches` → `bff.getMatches`)
// actually fires — needed to discriminate `upcomingMatchesReadFailed` from
// the combined `firstTeamsReadFailed` (#2505 round-3 review finding M2: with zero
// senior teams, `firstTeamsMatches` is always `[]` and the two booleans are
// provably equal, so a suite that never gives the fan-out anything to fail
// cannot tell the fix from a revert).
const seniorTeamFixture: TeamNavVM = {
  id: "team-a",
  name: "KCVV Elewijt",
  displayName: "A-ploeg",
  slug: "a-ploeg",
  age: null,
  psdId: "101",
  division: "3e Nationale",
  divisionFull: "3e Nationale",
  teamImageUrl: null,
};

// One upcoming match per team: A-ploeg (`kcvv_team_id` matches
// `seniorTeamFixture.psdId`), B-ploeg and a youth side. Since #3429 the agenda
// keeps every one of them — enough fields for `matchRowKind` +
// `mapMatchToUpcomingMatch`, with a distinct opponent per row to find it by.
const agendaMatch = (id: number, kcvvTeamId: number, opponent: string) =>
  ({
    id,
    date: new Date("2026-07-15T20:00:00Z"),
    time: "20:00",
    venue: null,
    home_team: { id: 1235, name: "KCVV Elewijt", logo: null, score: null },
    away_team: { id: id + 1000, name: opponent, logo: null, score: null },
    status: "scheduled",
    competition: "3e Nationale",
    competitionType: "league",
    kcvv_team_id: kcvvTeamId,
    kcvv_team_label: null,
    is_placeholder: false,
  }) as unknown as Match;
const seniorTeamMatchFixture = agendaMatch(501, 101, "City Pirates");

describe("/ — the agenda's outage signal is its own read (#2505 review finding 3)", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mockGetHomepage.mockReturnValue(
      Effect.succeed({
        banners: { bannerSlotA: null, bannerSlotB: null, bannerSlotC: null },
        placeholder: null,
      }),
    );
    mockTeamsFindAll.mockReturnValue(Effect.succeed([]));
    mockGetMatches.mockReturnValue(Effect.die("not used by this suite"));
    mockFindNextFeatured.mockReturnValue(Effect.succeed(null));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("does not claim the agenda is unavailable when getNextMatches succeeds empty", async () => {
    // No senior teams in this suite, so `firstTeamsMatches` is always `[]`
    // and can never itself flip `firstTeamsReadFailed` — this isolates the one
    // signal under test: `matchesResult === null` vs. `[]`.
    mockGetNextMatches.mockReturnValue(Effect.succeed([]));

    const element = await HomePage();
    render(element);

    // The agenda section drops (genuinely empty, not unavailable) — its
    // failure notice must not appear anywhere on the page.
    expect(
      screen.queryByText(/Komende wedstrijden zijn even niet beschikbaar/i),
    ).not.toBeInTheDocument();
  });

  it("does claim the agenda is unavailable when its own getNextMatches read fails", async () => {
    mockGetNextMatches.mockReturnValue(
      Effect.fail(new HttpBadGateway({ error: "upstream is down" })),
    );

    const element = await HomePage();
    render(element);

    // `<FirstTeamsBlock>` also renders an "even niet beschikbaar" sentence
    // in this scenario (its own `unavailable` is `matchesResult === null`
    // too, since there are no senior teams to diverge on) — scope to the
    // agenda region so this assertion is about its own notice specifically.
    const agenda = screen.getByRole("region", { name: "Komende wedstrijden" });
    // Accented substring lands in its own text node (`<AccentEm>`), so this
    // reads the notice paragraph's full text content rather than matching
    // the (split-across-nodes) full sentence directly.
    expect(
      within(agenda).getByText("even niet beschikbaar").closest("p"),
    ).toHaveTextContent(
      "Komende wedstrijden zijn even niet beschikbaar. Probeer het later opnieuw.",
    );
  });

  it("does not claim the agenda is unavailable when only a senior team's own fan-out fails", async () => {
    // The discriminating case: the agenda's own read (getNextMatches)
    // succeeds empty, while a senior team's per-team fetch (getMatches, via
    // getTeamMatches) fails. That flips the combined `firstTeamsReadFailed`
    // (and so <FirstTeamsBlock>'s own `unavailable`) without the agenda's own
    // signal (`matchesResult === null`) ever going true. The agenda must be
    // empty for this to discriminate: `<UpcomingMatches>` only reads
    // `unavailable` when it has no rows. Reverting `upcomingMatchesReadFailed`
    // back to `firstTeamsReadFailed` turns this test red: the agenda would
    // wrongly print the outage notice.
    mockTeamsFindAll.mockReturnValue(Effect.succeed([seniorTeamFixture]));
    mockGetMatches.mockReturnValue(
      Effect.fail(new HttpBadGateway({ error: "upstream is down" })),
    );
    mockGetNextMatches.mockReturnValue(Effect.succeed([]));

    const element = await HomePage();
    render(element);

    // <FirstTeamsBlock> DOES claim the outage — its `unavailable` still
    // reads the combined signal, correctly, since its own rows come from
    // the failed per-team fan-out.
    const firstTeams = screen.getByRole("region", {
      name: /^Eerste ploegen\s*\.$/,
    });
    expect(
      within(firstTeams).getByText(/even niet beschikbaar/i),
    ).toBeInTheDocument();

    // The agenda must NOT: its own read succeeded empty, so it drops
    // silently — no outage notice, and no "Komende wedstrijden" region.
    expect(
      screen.queryByText(/Komende wedstrijden zijn even niet beschikbaar/i),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Komende wedstrijden" }),
    ).not.toBeInTheDocument();
  });
});

describe("/ — the agenda lists every team, A and B included (#3429)", () => {
  beforeEach(() => {
    mockGetHomepage.mockReturnValue(
      Effect.succeed({
        banners: { bannerSlotA: null, bannerSlotB: null, bannerSlotC: null },
        placeholder: null,
      }),
    );
    mockTeamsFindAll.mockReturnValue(Effect.succeed([seniorTeamFixture]));
    mockGetMatches.mockReturnValue(Effect.succeed([]));
    mockFindNextFeatured.mockReturnValue(Effect.succeed(null));
  });

  it("keeps senior and youth matches in the agenda", async () => {
    mockGetNextMatches.mockReturnValue(
      Effect.succeed([
        seniorTeamMatchFixture,
        agendaMatch(502, 102, "Racing Mechelen"),
        agendaMatch(503, 215, "SK Londerzeel"),
      ]),
    );

    const element = await HomePage();
    render(element);

    const agenda = screen.getByRole("region", { name: "Komende wedstrijden" });
    for (const opponent of [
      "City Pirates",
      "Racing Mechelen",
      "SK Londerzeel",
    ]) {
      expect(within(agenda).getByText(opponent)).toBeInTheDocument();
    }
  });
});

describe("/ — Laatste nieuws is sorted by date, regardless of featured (#3696)", () => {
  beforeEach(() => {
    mockGetHomepage.mockReturnValue(
      Effect.succeed({
        banners: { bannerSlotA: null, bannerSlotB: null, bannerSlotC: null },
        placeholder: null,
      }),
    );
    mockTeamsFindAll.mockReturnValue(Effect.succeed([]));
    mockGetMatches.mockReturnValue(Effect.succeed([]));
    mockGetNextMatches.mockReturnValue(Effect.succeed([]));
    mockFindNextFeatured.mockReturnValue(Effect.succeed(null));
  });

  it("renders a fifth featured article below newer regular articles", async () => {
    const article = (
      slug: string,
      publishedAt: string,
      featured: boolean,
    ): ArticleVM => ({
      ...minimalArticle,
      id: slug,
      slug,
      title: slug,
      publishedAt,
      featured,
    });
    mockArticlesFindAll.mockReturnValue(
      Effect.succeed([
        article("hero", "2026-10-18T10:00:00Z", true),
        article("row-1", "2026-10-01T10:00:00Z", true),
        article("row-2", "2026-07-08T10:00:00Z", true),
        article("row-3", "2026-04-27T10:00:00Z", true),
        article("old-featured", "2026-04-17T10:00:00Z", true),
        article("new-regular", "2026-10-30T10:00:00Z", false),
        article("old-regular", "2026-04-25T10:00:00Z", false),
      ]),
    );

    const element = await HomePage();
    render(element);

    const articleHrefs = screen
      .getAllByRole("link")
      .map((link) => link.getAttribute("href") ?? "")
      .filter((href) => href.startsWith("/nieuws/"));
    expect([...new Set(articleHrefs)]).toEqual([
      "/nieuws/hero",
      "/nieuws/row-1",
      "/nieuws/row-2",
      "/nieuws/row-3",
      "/nieuws/new-regular",
      "/nieuws/old-regular",
      "/nieuws/old-featured",
    ]);
  });
});

// A literal future date is a time bomb — it silently starts failing once the
// calendar catches up to it, with no code change and no one touching this
// file. Freeze the clock instead (mirrors `TeamMatchesSection.test.tsx`'s
// `NOW` + `vi.setSystemTime` pattern) and date the fixture relative to that
// frozen `NOW`, so `<FeaturedEventBand>`'s own drop-if-empty guard (which
// reads `DateTime.now()` — no `now` prop is threaded through from
// `page.tsx`) can never see it as "past".
const NOW = new Date("2026-09-15T12:00:00.000Z");

/** Only the fields `toFeaturedEventBandEvent` reads — mirrors the fixture in
 *  `to-featured-event.test.ts`. */
const featuredEventFixture: EventVM = {
  id: "event-1",
  title: "Mosselfestijn",
  slug: "mosselfestijn",
  dateStart: "2026-09-20T18:00:00.000Z", // 5 days after the frozen `NOW`
  dateEnd: null,
  eventType: null,
  location: null,
  coverImageUrl: "https://cdn.example/cover.jpg",
  href: "#",
  featuredOnHome: true,
} as unknown as EventVM;

describe("/ — the featured-event band holds its shape on a failed read (#2944)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mockGetNextMatches.mockReturnValue(Effect.succeed([]));
    mockTeamsFindAll.mockReturnValue(Effect.succeed([]));
    mockGetHomepage.mockReturnValue(
      Effect.succeed({
        banners: { bannerSlotA: null, bannerSlotB: null, bannerSlotC: null },
        placeholder: null,
      }),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("holds the featured-event band open and names the reason when the event read fails", async () => {
    // Every other read succeeds — mirrors the isolation comment at
    // page.test.tsx:208: the failure must be attributable to THIS read, not
    // to a shared flag another band can flip.
    mockFindNextFeatured.mockReturnValue(
      Effect.die(new Error("Sanity is unreachable")),
    );

    const element = await HomePage();
    render(element);

    expect(screen.getByText(/even niet beschikbaar/i)).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Aanstaand evenement" }),
    ).toBeInTheDocument();
  });

  it("drops the featured-event band silently when there is genuinely no upcoming event", async () => {
    // `findNextFeatured` resolves to `null` (empty calendar), no failure —
    // this is a guard against over-correcting into hold-always: before the
    // fix this passed vacuously (the band was absent either way), so it's
    // meaningless on its own without the sibling test above also failing
    // pre-fix.
    mockFindNextFeatured.mockReturnValue(Effect.succeed(null));

    const element = await HomePage();
    render(element);

    expect(
      screen.queryByRole("region", { name: "Aanstaand evenement" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("featured-event-band")).not.toBeInTheDocument();
  });

  it("does not claim the featured-event band is unavailable when only an unrelated read fails", async () => {
    // Isolation, mirroring the #2505 round-3 finding M2 pattern above: a
    // shared or mis-derived flag must not let another band's own failure
    // (here, the agenda's `getNextMatches`) trip this band's notice too.
    mockFindNextFeatured.mockReturnValue(Effect.succeed(featuredEventFixture));
    mockGetNextMatches.mockReturnValue(
      Effect.fail(new HttpBadGateway({ error: "upstream is down" })),
    );

    const element = await HomePage();
    render(element);

    const featuredEventRegion = screen.getByRole("region", {
      name: "Aanstaand evenement",
    });
    expect(
      within(featuredEventRegion).queryByText(/even niet beschikbaar/i),
    ).not.toBeInTheDocument();
    expect(
      within(featuredEventRegion).getByRole("heading", { level: 2 }),
    ).toBeInTheDocument();
  });
});

describe("/ — the Matchbal band names the next Matchbal match of any team (#3918)", () => {
  const matchbalSponsor = {
    id: "sponsor-1",
    name: "Alupoort",
    url: "https://www.alupoort.be",
    logoUrl: "https://cdn.sanity.io/images/p/d/logo.png",
  };
  // 15:00 Brussels on Sun 6 Dec 2026 (the BFF writes the wall clock as UTC).
  const upcoming = (id: number, date: string) =>
    ({
      ...agendaMatch(id, 215, "Racing Mechelen"),
      date: new Date(date),
      time: "15:00",
      kcvv_team_label: "U21",
    }) as Match;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T09:00:00Z"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mockGetHomepage.mockReturnValue(
      Effect.succeed({
        banners: { bannerSlotA: null, bannerSlotB: null, bannerSlotC: null },
        placeholder: null,
      }),
    );
    mockTeamsFindAll.mockReturnValue(Effect.succeed([]));
    mockGetNextMatches.mockReturnValue(Effect.succeed([]));
    mockFindNextFeatured.mockReturnValue(Effect.succeed(null));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("shows the band for a coming match that has a Matchbal, with its team in the tag", async () => {
    mockGetUpcomingMatches.mockReturnValue(
      Effect.succeed([upcoming(900, "2026-12-06T15:00:00Z")]),
    );
    mockFindAllMatchbal.mockReturnValue(
      Effect.succeed([{ matchId: "900", sponsor: matchbalSponsor }]),
    );

    render(await HomePage());

    const band = screen.getByTestId("matchbal-band");
    expect(within(band).getByText("U21")).toBeInTheDocument();
    expect(
      within(band).getByText("Matchbal · Zo 6 december · 15:00"),
    ).toBeInTheDocument();
    expect(within(band).getByText(/aangeboden door/)).toHaveTextContent(
      "Alupoort",
    );
  });

  it("shows no band once that match has started", async () => {
    mockGetUpcomingMatches.mockReturnValue(
      Effect.succeed([upcoming(900, "2026-12-04T10:00:00Z")]), // 10:00 Brussels, now 10:00+
    );
    mockFindAllMatchbal.mockReturnValue(
      Effect.succeed([{ matchId: "900", sponsor: matchbalSponsor }]),
    );
    vi.setSystemTime(new Date("2026-12-04T09:30:00Z"));

    render(await HomePage());

    expect(screen.queryByTestId("matchbal-band")).not.toBeInTheDocument();
  });

  it("shows no band when no coming match has a Matchbal", async () => {
    mockGetUpcomingMatches.mockReturnValue(
      Effect.succeed([upcoming(900, "2026-12-06T15:00:00Z")]),
    );

    render(await HomePage());

    expect(screen.queryByTestId("matchbal-band")).not.toBeInTheDocument();
  });

  it("shows no band when the match list is permanently unavailable (HttpNotFound)", async () => {
    mockGetUpcomingMatches.mockReturnValue(
      Effect.fail(new HttpNotFound({ error: "no such list" })),
    );
    mockFindAllMatchbal.mockReturnValue(
      Effect.succeed([{ matchId: "900", sponsor: matchbalSponsor }]),
    );

    render(await HomePage());

    expect(screen.queryByTestId("matchbal-band")).not.toBeInTheDocument();
  });

  it("keeps the page and shows no band when the match list read fails", async () => {
    mockGetUpcomingMatches.mockReturnValue(
      Effect.fail(new HttpBadGateway({ error: "upstream is down" })),
    );
    mockFindAllMatchbal.mockReturnValue(
      Effect.succeed([{ matchId: "900", sponsor: matchbalSponsor }]),
    );

    render(await HomePage());

    expect(screen.queryByTestId("matchbal-band")).not.toBeInTheDocument();
    expect(
      screen.getByText("Nog geen wedstrijden ingepland."),
    ).toBeInTheDocument();
  });
});
