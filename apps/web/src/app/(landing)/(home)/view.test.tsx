/**
 * The homepage view over plain data (#3994, ADR 0003): every band renders for
 * real, nothing is mocked. The loader's own test pins which data each read
 * produces; this one pins what each band says for it.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { Match } from "@kcvv/api-contract";
import { mapMatchesToUpcomingMatches } from "@/lib/mappers";
import { pickMatchbalBand, toFeaturedEventBandEvent } from "@/components/home";
import { toEditorialHeroProps } from "@/components/article/editorial-hero";
import type { ArticleVM } from "@/lib/repositories/article.repository";
import { HomePageView } from "./view";
import type { HomePageData } from "./loader";

// A literal future date is a time bomb — it silently starts failing once the
// calendar catches up to it. Freeze the clock and date the fixtures relative to
// it, so `<FeaturedEventBand>`'s own drop-if-past guard (it reads
// `DateTime.now()`) can never see the event as past.
const NOW = new Date("2026-09-15T12:00:00.000Z");

const homepage = (over: Partial<HomePageData> = {}): HomePageData => ({
  isEmpty: false,
  heroProps: null,
  uitgelichtArticles: [],
  newsGridArticles: [],
  upcomingMatches: [],
  upcomingMatchesReadFailed: false,
  firstTeams: [],
  firstTeamsReadFailed: false,
  now: NOW,
  placeholder: null,
  matchbalBand: null,
  featuredEvent: null,
  featuredEventReadFailed: false,
  banners: { bannerSlotA: null, bannerSlotB: null, bannerSlotC: null },
  youthStats: null,
  sponsors: [],
  ...over,
});

const match = (
  id: number,
  kcvvTeamId: number,
  opponent: string,
  over: Partial<Match> = {},
) =>
  ({
    id,
    date: new Date("2026-09-20T20:00:00Z"),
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
    ...over,
  }) as unknown as Match;

describe("HomePageView", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe("an empty page", () => {
    it("says the content cannot be loaded, and nothing else", () => {
      render(<HomePageView {...homepage({ isEmpty: true })} />);

      expect(
        screen.getByRole("heading", {
          level: 1,
          name: "Welkom bij KCVV Elewijt",
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/Inhoud kan momenteel niet worden geladen/),
      ).toBeInTheDocument();
      expect(screen.queryByRole("region")).not.toBeInTheDocument();
    });
  });

  describe("the hero", () => {
    const article: ArticleVM = {
      id: "art-1",
      title: "Groenwit wint van Londerzeel",
      slug: "groenwit-wint-van-londerzeel",
      publishedAt: "2026-09-01T10:00:00Z",
      featured: true,
      coverImageUrl: "https://cdn.example.com/cover.jpg",
      tags: [],
      articleType: null,
      subjects: null,
      firstTransferFact: null,
      firstEventFact: null,
    };

    it("is the page's one h1, in place of the sr-only club name", () => {
      render(
        <HomePageView
          {...homepage({ heroProps: toEditorialHeroProps(article) })}
        />,
      );

      const headings = screen.getAllByRole("heading", { level: 1 });
      expect(headings).toHaveLength(1);
      expect(headings[0]).toHaveTextContent("Groenwit wint van Londerzeel");
      expect(headings[0]).not.toHaveClass("sr-only");
    });
  });

  describe("the Uitgelicht row", () => {
    const uitgelichtArticles = [
      {
        href: "/nieuws/een",
        title: "Eerste uitgelicht",
        date: "1 september 2026",
        articleType: null,
      },
    ];
    const seams = (container: HTMLElement) =>
      container.querySelectorAll('[data-color-pair="cream-jersey-deep"]')
        .length;

    it("renders the cards it is given", () => {
      render(<HomePageView {...homepage({ uitgelichtArticles })} />);

      expect(
        screen.getByRole("link", { name: /Eerste uitgelicht/ }),
      ).toHaveAttribute("href", "/nieuws/een");
    });

    // Its cream field is the identity band's lower edge. Without the row the
    // band closes with a seam of its own, or it would run into the next dark
    // band.
    it("has the identity band close with its own seam only when the row is empty", () => {
      const withRow = render(
        <HomePageView {...homepage({ uitgelichtArticles })} />,
      );
      const withRowSeams = seams(withRow.container);
      withRow.unmount();

      const withoutRow = render(<HomePageView {...homepage()} />);

      expect(seams(withoutRow.container)).toBe(withRowSeams + 1);
    });
  });

  describe("the page heading", () => {
    it("is the sr-only club name when there is no hero, so the page has exactly one h1", () => {
      render(<HomePageView {...homepage()} />);

      const headings = screen.getAllByRole("heading", { level: 1 });
      expect(headings).toHaveLength(1);
      expect(headings[0]).toHaveTextContent("KCVV Elewijt");
      expect(headings[0]).toHaveClass("sr-only");
    });
  });

  describe("the first teams band holds its shape on a failed read (#2399)", () => {
    it("names the outage when a first-team read failed", () => {
      render(<HomePageView {...homepage({ firstTeamsReadFailed: true })} />);

      const band = screen.getByRole("region", {
        name: /^Eerste ploegen\s*\.$/,
      });
      expect(
        within(band).getByText(/even niet beschikbaar/i),
      ).toBeInTheDocument();
    });

    it("shows the authored notice instead, when the reads succeeded (#2505 finding 1)", () => {
      render(
        <HomePageView
          {...homepage({
            placeholder: {
              announcementText:
                "Groenwit maakt zich klaar voor het nieuwe seizoen.",
            },
          })}
        />,
      );

      expect(
        screen.getByText("Groenwit maakt zich klaar voor het nieuwe seizoen."),
      ).toBeInTheDocument();
    });

    it("falls back to the nothing-authored copy, not the outage copy, without a placeholder", () => {
      render(<HomePageView {...homepage()} />);

      expect(
        screen.getByText("Nog geen wedstrijden ingepland."),
      ).toBeInTheDocument();
      expect(
        screen.queryByText(/even niet beschikbaar/i),
      ).not.toBeInTheDocument();
    });
  });

  describe("the agenda (#2505 finding 3, #3429)", () => {
    it("lists every team's next fixture, A and B included", () => {
      const upcomingMatches = mapMatchesToUpcomingMatches([
        match(501, 101, "City Pirates"),
        match(502, 102, "Racing Mechelen"),
        match(503, 215, "SK Londerzeel"),
      ]);
      render(<HomePageView {...homepage({ upcomingMatches })} />);

      const agenda = screen.getByRole("region", {
        name: "Komende wedstrijden",
      });
      for (const opponent of [
        "City Pirates",
        "Racing Mechelen",
        "SK Londerzeel",
      ]) {
        expect(within(agenda).getByText(opponent)).toBeInTheDocument();
      }
    });

    it("claims the outage when its own read failed", () => {
      render(
        <HomePageView
          {...homepage({
            upcomingMatchesReadFailed: true,
            firstTeamsReadFailed: true,
          })}
        />,
      );

      // `<FirstTeamsBlock>` renders an "even niet beschikbaar" sentence too:
      // scope to the agenda region so this is about its own notice.
      const agenda = screen.getByRole("region", {
        name: "Komende wedstrijden",
      });
      expect(
        within(agenda).getByText("even niet beschikbaar").closest("p"),
      ).toHaveTextContent(
        "Komende wedstrijden zijn even niet beschikbaar. Probeer het later opnieuw.",
      );
    });

    it("drops silently when the feed is empty and nothing failed", () => {
      render(<HomePageView {...homepage()} />);

      expect(
        screen.queryByRole("region", { name: "Komende wedstrijden" }),
      ).not.toBeInTheDocument();
    });

    it("does not claim the outage when only a senior team's own read failed", () => {
      render(<HomePageView {...homepage({ firstTeamsReadFailed: true })} />);

      expect(
        screen.queryByText(/Komende wedstrijden zijn even niet beschikbaar/i),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("region", { name: "Komende wedstrijden" }),
      ).not.toBeInTheDocument();
    });
  });

  describe("Laatste nieuws (#3696)", () => {
    it("renders the cards in the order the loader gave", () => {
      render(
        <HomePageView
          {...homepage({
            newsGridArticles: [
              {
                href: "/nieuws/new-regular",
                title: "new-regular",
                date: "30 oktober",
              },
              {
                href: "/nieuws/old-featured",
                title: "old-featured",
                date: "17 april",
              },
            ],
          })}
        />,
      );

      const hrefs = screen
        .getAllByRole("link")
        .map((link) => link.getAttribute("href") ?? "")
        .filter((href) => href.startsWith("/nieuws/"));
      expect([...new Set(hrefs)]).toEqual([
        "/nieuws/new-regular",
        "/nieuws/old-featured",
      ]);
    });

    it("has no news band without articles", () => {
      render(<HomePageView {...homepage()} />);

      expect(screen.queryByText("Laatste nieuws")).not.toBeInTheDocument();
    });
  });

  describe("the featured-event band holds its shape on a failed read (#2944)", () => {
    it("holds the band open and names the reason when the event read failed", () => {
      render(<HomePageView {...homepage({ featuredEventReadFailed: true })} />);

      expect(
        screen.getByRole("region", { name: "Aanstaand evenement" }),
      ).toBeInTheDocument();
      expect(screen.getByText(/even niet beschikbaar/i)).toBeInTheDocument();
    });

    it("drops the band silently when there is genuinely no upcoming event", () => {
      render(<HomePageView {...homepage()} />);

      expect(
        screen.queryByRole("region", { name: "Aanstaand evenement" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId("featured-event-band"),
      ).not.toBeInTheDocument();
    });

    it("shows the event, with no notice, when it was read", () => {
      render(
        <HomePageView
          {...homepage({
            featuredEvent: toFeaturedEventBandEvent({
              id: "event-1",
              title: "Mosselfestijn",
              slug: "mosselfestijn",
              eventType: null,
              dateStart: "2026-09-20T18:00:00.000Z",
              dateEnd: null,
              location: null,
              featuredOnHome: true,
              href: "#",
              coverImageUrl: "https://cdn.example/cover.jpg",
            }),
          })}
        />,
      );

      const region = screen.getByRole("region", {
        name: "Aanstaand evenement",
      });
      expect(
        within(region).queryByText(/even niet beschikbaar/i),
      ).not.toBeInTheDocument();
      expect(
        within(region).getByRole("heading", { level: 2 }),
      ).toBeInTheDocument();
    });
  });

  describe("the Matchbal band (#3918)", () => {
    it("names the match, its team and the sponsor", () => {
      const band = pickMatchbalBand(
        [
          match(900, 215, "Racing Mechelen", {
            date: new Date("2026-09-20T15:00:00Z"),
            time: "15:00",
            kcvv_team_label: "U21",
          }),
        ],
        [
          {
            matchId: "900",
            sponsor: {
              id: "sponsor-1",
              name: "Alupoort",
              url: "https://www.alupoort.be",
              logoUrl: "https://cdn.sanity.io/images/p/d/logo.png",
            },
          },
        ],
        NOW,
      );
      render(<HomePageView {...homepage({ matchbalBand: band })} />);

      const el = screen.getByTestId("matchbal-band");
      expect(within(el).getByText("U21")).toBeInTheDocument();
      expect(within(el).getByText(/Matchbal · /)).toHaveTextContent("15:00");
      expect(within(el).getByText(/aangeboden door/)).toHaveTextContent(
        "Alupoort",
      );
    });

    it("renders no band without one", () => {
      render(<HomePageView {...homepage()} />);

      expect(screen.queryByTestId("matchbal-band")).not.toBeInTheDocument();
    });
  });

  describe("the sponsor wall sends no section-level impression (#3650)", () => {
    // The per-tile dwell impression lives in <SponsorWallTracker>; a
    // <TrackInView eventName="sponsor_impression"> around the section would
    // count the wall again, without a sponsor id.
    it("wraps no section in a sponsor_impression in-view tracker", () => {
      const { container } = render(
        <HomePageView
          {...homepage({
            sponsors: [
              {
                id: "s1",
                name: "Hoofdsponsor BV",
                logo: "https://cdn.example.com/logo.png",
                tier: "hoofdsponsor",
              },
            ],
          })}
        />,
      );

      expect(
        container.querySelector('[data-track-event="sponsor_impression"]'),
      ).toBeNull();
      expect(container.querySelector("[data-sponsor-id]")).not.toBeNull();
    });
  });

  describe("the banners", () => {
    it("renders a slot with its image and link, and none for a null slot", () => {
      render(
        <HomePageView
          {...homepage({
            banners: {
              bannerSlotA: {
                imageUrl: "https://cdn.sanity.io/banner-a.webp",
                imageWidth: 1920,
                imageHeight: 427,
                alt: "Banner A alt",
                href: "https://example.com/a",
              },
              bannerSlotB: null,
              bannerSlotC: null,
            },
          })}
        />,
      );

      expect(screen.getByAltText("Banner A alt")).toBeInTheDocument();
      expect(screen.getAllByRole("img", { name: /^Banner / })).toHaveLength(1);
    });
  });
});
