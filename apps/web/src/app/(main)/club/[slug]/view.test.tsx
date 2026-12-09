/**
 * A club CMS page's view over plain data (#3994, ADR 0003): the real hero, the
 * real `<ArticleBody>` and the real bands render.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Schema as S } from "effect";
import type { PortableTextBlock } from "@portabletext/react";
import { customBlock } from "@test-fixtures/portable-text";
import { ClubPageView } from "./view";
import type { ClubPageData } from "./loader";

const block = (text: string): PortableTextBlock => ({
  _type: "block",
  _key: `k-${text}`,
  children: [{ _type: "span", _key: `s-${text}`, text, marks: [] }],
  style: "normal",
  markDefs: [],
});

const data = (over: Partial<ClubPageData> = {}): ClubPageData => {
  const body = [block("Page content")];
  return {
    slug: "downloads",
    page: {
      id: "page-1",
      title: "Downloads",
      slug: "downloads",
      heroImageUrl: null,
      metaDescription: null,
      ogImageUrl: null,
      closingCta: null,
      body: null,
    },
    body,
    isDocumentIndex: false,
    closingCta: null,
    showMembershipBand: false,
    ...over,
  };
};

const closingCta = {
  heading: "Staat je vraag er niet bij?",
  emphasis: "er niet bij",
  lead: "Op de hulppagina vind je altijd de juiste persoon.",
  buttonLabel: "Naar de hulppagina",
  href: "/hulp",
};

describe("ClubPageView", () => {
  it("renders the PageHero (typographic state) when heroImage is not set", () => {
    const { container } = render(<ClubPageView {...data()} />);

    // PageHero renders the title; no kicker — the up-link below already
    // names the parent (#2442 rule 6).
    expect(screen.getByText("Downloads")).toBeInTheDocument();
    // No hero image → typographic state (no img element)
    expect(container.querySelector("img")).not.toBeInTheDocument();
    expect(screen.getByTestId("page-hero")).toHaveAttribute(
      "data-state",
      "typographic",
    );
  });

  it("renders the PageHero with an image when heroImage is set", () => {
    const base = data();
    render(
      <ClubPageView
        {...base}
        page={{
          ...base.page,
          heroImageUrl:
            "https://cdn.sanity.io/images/proj/dataset/abc.jpg?w=1600&q=80&fm=webp&fit=max",
        }}
      />,
    );

    expect(screen.getByText("Downloads")).toBeInTheDocument();
    expect(screen.getByTestId("page-hero")).toHaveAttribute(
      "data-state",
      "image",
    );
  });

  it("renders the up-link to /club above the hero, in place of the dropped kicker", () => {
    render(<ClubPageView {...data()} />);

    const upLink = screen.getByTestId("up-link");
    expect(upLink).toHaveAttribute("href", "/club");
    expect(upLink).toHaveTextContent("De club");
  });

  it("renders the body through <ArticleBody>", () => {
    const { container } = render(<ClubPageView {...data()} />);

    // The Phase-5 body column renders the page body (first paragraph as the
    // drop-cap), so the body text is on the page.
    expect(screen.getByText("Page content")).toBeInTheDocument();
    expect(
      container.querySelector('[data-article-body="true"]'),
    ).toBeInTheDocument();
  });

  it("renders an articleImage body block as a captioned figure", () => {
    const articleImage = customBlock({
      _key: "img-1",
      _type: "articleImage",
      width: "prose",
      alt: "Sportpark Elewijt",
      asset: {
        url: "https://cdn.sanity.io/images/proj/dataset/ground.jpg?w=800&q=80&fm=webp&fit=max",
        title: null,
        description: "De ingang van Sportpark Elewijt",
        creditLine: null,
        metadata: { dimensions: null, lqip: null },
      },
    });
    const { container } = render(
      <ClubPageView {...data({ body: [articleImage] })} />,
    );

    const img = container.querySelector("img");
    expect(img).toBeInTheDocument();
    expect(img).toHaveAttribute("alt", "Sportpark Elewijt");
    // Caption pulled from `asset.description` by the <ArticleBody> renderer.
    expect(
      screen.getByText("De ingang van Sportpark Elewijt"),
    ).toBeInTheDocument();
  });

  it("adds a 'Naar het formulier' CTA to /club/word-lid when the data says so", () => {
    render(<ClubPageView {...data({ showMembershipBand: true })} />);

    expect(
      screen.getByRole("link", { name: /naar het formulier/i }),
    ).toHaveAttribute("href", "/club/word-lid");
  });

  it("adds no membership CTA otherwise", () => {
    render(<ClubPageView {...data()} />);

    expect(
      screen.queryByRole("link", { name: /naar het formulier/i }),
    ).not.toBeInTheDocument();
  });

  describe("closingCta (#3911)", () => {
    it("renders the shared <CtaBand> after the body, with the emphasis and the button", () => {
      const { container } = render(<ClubPageView {...data({ closingCta })} />);

      const band = screen.getByRole("region", {
        name: "Staat je vraag er niet bij?",
      });
      expect(band).toHaveTextContent(closingCta.lead);
      expect(
        screen.getByRole("link", { name: /naar de hulppagina/i }),
      ).toHaveAttribute("href", "/hulp");
      expect(band).toHaveTextContent("er niet bij");
      // After the body, and the body gives back its bottom step above the band.
      const body = container.querySelector('[data-article-body="true"]')!;
      expect(
        body.compareDocumentPosition(band) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(body.className).toContain("pb-10");
    });

    it("renders the heading plain when the band has no emphasis", () => {
      const { container } = render(
        <ClubPageView
          {...data({ closingCta: { ...closingCta, emphasis: undefined } })}
        />,
      );

      const band = screen.getByRole("region", {
        name: "Staat je vraag er niet bij?",
      });
      expect(band).toHaveTextContent(closingCta.lead);
      expect(container.querySelector("[aria-label] em")).toBeNull();
    });

    it("renders no band when the page has none", () => {
      const { container } = render(<ClubPageView {...data()} />);

      expect(screen.queryByRole("region")).not.toBeInTheDocument();
      expect(
        container.querySelector('[data-article-body="true"]')!.className,
      ).not.toContain("pb-10");
    });
  });

  it("drops the drop cap and the EINDE ARTIKEL closer on a document index (#3911)", () => {
    const { container } = render(
      <ClubPageView {...data({ isDocumentIndex: true })} />,
    );

    expect(screen.getByText("Page content")).toBeInTheDocument();
    expect(
      container.querySelector('[data-article-body="true"] p[data-tone="ink"]'),
    ).toBeNull();
    expect(screen.queryByText("EINDE ARTIKEL")).not.toBeInTheDocument();
  });

  it("keeps the drop cap and the closer on an ordinary page (#3911)", () => {
    const { container } = render(<ClubPageView {...data()} />);

    expect(screen.getByText("EINDE ARTIKEL")).toBeInTheDocument();
    expect(
      container.querySelector('[data-article-body="true"] p[data-tone="ink"]'),
    ).not.toBeNull();
  });

  it("corrects the breadcrumb JSON-LD parent label from 'Club' to 'De club' (#2570)", () => {
    const { container } = render(<ClubPageView {...data()} />);

    const script = container.querySelector(
      'script[type="application/ld+json"]',
    );
    const parsed = S.decodeUnknownSync(
      S.fromJsonString(
        S.Struct({ itemListElement: S.Array(S.Struct({ name: S.String })) }),
      ),
    )(script?.innerHTML ?? "{}");
    expect(parsed.itemListElement.map((item) => item.name)).toEqual([
      "Home",
      "De club",
      "Downloads",
    ]);
  });

  it("points the breadcrumb at the route's own slug", () => {
    const { container } = render(
      <ClubPageView {...data({ slug: "cashless/voorwaarden" })} />,
    );

    expect(
      container.querySelector('script[type="application/ld+json"]')?.innerHTML,
    ).toContain("/club/cashless/voorwaarden");
  });

  it("does not render SanityArticleBody / InteriorPageHero artefacts", () => {
    const { container } = render(<ClubPageView {...data()} />);

    // The legacy renderer wrapped the body in `.prose`; the new ArticleBody
    // ships a `data-article-body` cream shell instead.
    expect(container.querySelector(".prose")).not.toBeInTheDocument();
  });
});
