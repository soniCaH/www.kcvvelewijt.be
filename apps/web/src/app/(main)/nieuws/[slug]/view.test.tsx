/**
 * The article view over plain data (#3991, ADR 0003): the hero variant per
 * article type, the body and its absence, the optional blocks and the JSON-LD.
 * The loader's reads are `loader.test.ts`'s job; here the data is handed in as
 * the loader returns it, and the real child components render.
 */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { PortableTextBlock } from "@portabletext/react";
import type { EventFactValue } from "@/components/article/detail";
import { articleVM, paragraph } from "./article.fixtures";
import { splitArticleBody } from "./utils";
import { ArticlePageView, type ArticlePageViewProps } from "./view";

const props = (
  over: Partial<ArticlePageViewProps> = {},
): ArticlePageViewProps => {
  const article = over.article ?? articleVM();
  return {
    article,
    primaryCategory: article.tags[0],
    shareConfig: {
      url: `https://www.kcvvelewijt.be/nieuws/${article.slug}`,
      title: article.title,
    },
    readingTime: "2 min lezen",
    publishedDate: "20 maart 2026",
    firstTransferFact: null,
    firstEventFact: null,
    heroMatch: null,
    matchGoals: null,
    bodyLayout: splitArticleBody(null, undefined),
    showsCredits: false,
    creditsCarryTopGap: true,
    relatedRowItems: [],
    about: undefined,
    eventJsonLd: undefined,
    matchSportsEvent: undefined,
    hasSubject: false,
    subjectKind: undefined,
    subjectCount: 0,
    ...over,
  };
};

const jsonLdTypes = (container: HTMLElement) =>
  [...container.querySelectorAll('script[type="application/ld+json"]')].map(
    (s) => String(JSON.parse(s.textContent ?? "{}")["@type"]),
  );

describe("ArticlePageView", () => {
  it("opens with the up-link to /nieuws and the article's own title as the h1", () => {
    render(<ArticlePageView {...props()} />);

    expect(screen.getByRole("link", { name: /Nieuws/ })).toHaveAttribute(
      "href",
      "/nieuws",
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Zege tegen Perk",
    );
  });

  it("shows the publication date and the reading time", () => {
    render(<ArticlePageView {...props()} />);

    expect(screen.getByText("20 maart 2026")).toBeInTheDocument();
    expect(screen.getByText("2 min lezen")).toBeInTheDocument();
  });

  it("describes the page as a Home > Nieuws > article breadcrumb and a NewsArticle", () => {
    const { container } = render(<ArticlePageView {...props()} />);

    expect(jsonLdTypes(container)).toEqual(["BreadcrumbList", "NewsArticle"]);
  });

  it("leaves the NewsArticle out of an article that is not published yet (preview)", () => {
    const { container } = render(
      <ArticlePageView
        {...props({ article: articleVM({ publishedAt: null }) })}
      />,
    );

    expect(jsonLdTypes(container)).toEqual(["BreadcrumbList"]);
  });

  describe("the body", () => {
    it("renders the in-flow body when it has content", () => {
      const article = articleVM({
        body: [paragraph("p1", "KCVV won verdiend van Perk.")],
      });
      render(
        <ArticlePageView
          {...props({
            article,
            bodyLayout: splitArticleBody(
              article.body as PortableTextBlock[] | null,
              undefined,
            ),
          })}
        />,
      );

      expect(
        screen.getByText("KCVV won verdiend van Perk."),
      ).toBeInTheDocument();
    });

    it("renders no body shell for an empty body", () => {
      const { container } = render(<ArticlePageView {...props()} />);

      expect(container.querySelector(".article-body")).toBeNull();
    });
  });

  describe("the hero per article type", () => {
    it("falls back to the announcement hero, with the first tag as category, for a legacy untyped article", () => {
      render(
        <ArticlePageView
          {...props({ article: articleVM({ articleType: null }) })}
        />,
      );

      expect(screen.getByText("A-Ploeg")).toBeInTheDocument();
    });

    it("draws the score bar of a match hero from the match data", () => {
      render(
        <ArticlePageView
          {...props({
            article: articleVM({
              articleType: "matchRecap",
              linkedMatch: "12345",
              coverImageUrl: "https://cdn.sanity.io/cover.webp",
            }),
            heroMatch: {
              homeTeam: { name: "KCVV Elewijt", logo: undefined },
              awayTeam: { name: "FC Perk", logo: undefined },
              kcvvSide: "home",
              homeScore: 2,
              awayScore: 1,
              kickoffTime: "15:00",
              status: "finished",
              competition: "3e Provinciale",
              matchDate: "zondag 15 maart",
            },
          })}
        />,
      );

      const bar = screen.getByTestId("hero-match-score-bar");
      expect(bar).toHaveTextContent("2 – 1");
      expect(bar).toHaveTextContent("3e Provinciale · zondag 15 maart");
    });
  });

  describe("the other hero variants", () => {
    it("draws the credit chip of each subject on an interview hero", () => {
      render(
        <ArticlePageView
          {...props({
            article: articleVM({
              articleType: "interview",
              subjects: [
                {
                  _key: "k1",
                  kind: "custom",
                  playerRef: null,
                  staffRef: null,
                  customName: "Jan Peeters",
                  customRole: "Trainer",
                  customPhotoUrl: null,
                },
              ],
            }),
          })}
        />,
      );

      expect(screen.getByTestId("interview-hero")).toBeInTheDocument();
      expect(screen.getByTestId("hero-credit-chip")).toHaveTextContent(
        "Jan Peeters",
      );
    });

    it("names the transferred player in the h1 of a transfer hero, over the article title", () => {
      render(
        <ArticlePageView
          {...props({
            article: articleVM({ articleType: "transfer" }),
            firstTransferFact: {
              _type: "transferFact",
              direction: "incoming",
              playerName: "Lukas Vermeulen",
              otherClubName: "FC Perk",
            },
          })}
        />,
      );

      expect(screen.getByTestId("transfer-hero")).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Lukas Vermeulen",
      );
      expect(screen.getByRole("heading", { level: 1 })).not.toHaveTextContent(
        "Zege tegen Perk",
      );
    });

    it("draws the score bar of a match preview from the match data", () => {
      render(
        <ArticlePageView
          {...props({
            article: articleVM({
              articleType: "matchPreview",
              linkedMatch: "12345",
              coverImageUrl: "https://cdn.sanity.io/cover.webp",
            }),
            heroMatch: {
              homeTeam: { name: "KCVV Elewijt", logo: undefined },
              awayTeam: { name: "FC Perk", logo: undefined },
              kcvvSide: "home",
              homeScore: undefined,
              awayScore: undefined,
              kickoffTime: "15:00",
              status: "scheduled",
              competition: "3e Provinciale",
              matchDate: "zondag 15 maart",
            },
          })}
        />,
      );

      expect(screen.getByTestId("matchPreview-hero")).toBeInTheDocument();
      expect(screen.getByTestId("hero-match-score-bar")).toHaveAttribute(
        "data-variant",
        "matchPreview",
      );
    });
  });

  describe("the Q&A tail", () => {
    // A `groupAtTail` qaBlock is hoisted out of the in-flow body.
    const tailQa = (key: string, question: string) => ({
      _type: "qaBlock",
      _key: key,
      groupAtTail: true,
      pairs: [
        {
          _key: `${key}-p`,
          tag: "standard",
          question,
          respondents: [
            {
              answer: [
                {
                  _type: "block",
                  _key: `${key}-b`,
                  style: "normal",
                  children: [
                    { _type: "span", _key: `${key}-s`, text: "Een antwoord." },
                  ],
                  markDefs: [],
                },
              ],
            },
          ],
        },
      ],
    });
    const layout = (blocks: unknown[]) =>
      splitArticleBody(blocks as PortableTextBlock[], undefined);

    it("renders the tail section after the body, with each hoisted block", () => {
      const { container } = render(
        <ArticlePageView
          {...props({
            bodyLayout: layout([
              paragraph("p1", "KCVV won verdiend van Perk."),
              tailQa("qa1", "Wat was de sleutel?"),
            ]),
          })}
        />,
      );

      expect(container.querySelector(".article-body")).not.toBeNull();
      expect(
        container.querySelector("[data-qa-tail-section]"),
      ).toBeInTheDocument();
      expect(screen.getAllByTestId("qa-block")).toHaveLength(1);
    });

    it("renders only the tail section when the in-flow body is empty", () => {
      const { container } = render(
        <ArticlePageView
          {...props({ bodyLayout: layout([tailQa("qa1", "Eerste?")]) })}
        />,
      );

      expect(container.querySelector(".article-body")).toBeNull();
      expect(
        container.querySelector("[data-qa-tail-section]"),
      ).toBeInTheDocument();
    });
  });

  describe("an event article", () => {
    const eventFact: EventFactValue = {
      _type: "eventFact",
      _key: "ef1",
      title: "Familiedag",
      date: "2099-06-13",
      startTime: "10:00",
      location: "Driesstraat",
    };

    it("hoists the event panel above the body and adds the Event JSON-LD", () => {
      const { container } = render(
        <ArticlePageView
          {...props({
            article: articleVM({ articleType: "event" }),
            firstEventFact: eventFact,
            eventJsonLd: {
              name: "Familiedag",
              startDate: "2099-06-13T10:00:00",
              location: "Driesstraat",
              url: "https://www.kcvvelewijt.be/nieuws/zege-tegen-perk",
            },
          })}
        />,
      );

      expect(screen.getAllByText(/Familiedag/).length).toBeGreaterThan(0);
      expect(jsonLdTypes(container)).toContain("Event");
    });
  });

  it("shows the credits only when the loader says so", () => {
    const article = articleVM({ author: "Tom De Smet" });
    const { rerender } = render(
      <ArticlePageView {...props({ article, showsCredits: false })} />,
    );
    expect(screen.queryByText("Tom De Smet")).not.toBeInTheDocument();

    rerender(<ArticlePageView {...props({ article, showsCredits: true })} />);
    expect(screen.getByText("Tom De Smet")).toBeInTheDocument();
  });

  it("shows the goalscorers of a recap when the loader hands them in", () => {
    render(
      <ArticlePageView
        {...props({
          article: articleVM({ articleType: "matchRecap" }),
          matchGoals: {
            homeTeamName: "KCVV Elewijt",
            awayTeamName: "FC Perk",
            events: [
              {
                id: 1,
                type: "goal",
                minute: 12,
                team: "home",
                player: "Jan Peeters",
              },
            ],
            kcvvSide: "home",
          },
        })}
      />,
    );

    expect(screen.getByText(/Jan Peeters/)).toBeInTheDocument();
  });

  it("lists the related items it was handed", () => {
    render(
      <ArticlePageView
        {...props({
          relatedRowItems: [
            {
              title: "Een ander verhaal",
              href: "/nieuws/een-ander-verhaal",
              badge: "ARTIKEL",
              analyticsId: "a2",
              analyticsSource: "ai",
              analyticsType: "article",
              analyticsTargetSlug: "een-ander-verhaal",
            },
          ],
        })}
      />,
    );

    expect(
      screen.getByRole("link", { name: /Een ander verhaal/ }),
    ).toHaveAttribute("href", "/nieuws/een-ander-verhaal");
  });
});
