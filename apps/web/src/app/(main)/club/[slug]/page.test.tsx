import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { Effect, Layer, Schema as S } from "effect";
import {
  PageRepository,
  type PageVM,
} from "@/lib/repositories/page.repository";

// Mock runtime to provide the PageRepository layer
vi.mock("@/lib/effect/runtime", () => ({
  runPromise: <A,>(effect: Effect.Effect<A, never, PageRepository>) =>
    Effect.runPromise(Effect.provide(effect, testLayer)),
}));

// Mock next/navigation
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  usePathname: () => "/club/downloads",
}));

const mockFindBySlug = vi.fn<(slug: string) => Effect.Effect<PageVM | null>>();
const testLayer = Layer.succeed(PageRepository, {
  // `/inhoud` reads the page list (#2622); this route never calls it.
  findAll: () => Effect.succeed([]),
  findBySlug: (slug) => mockFindBySlug(slug),
});

// Dynamic import after mocks are set up
const { default: DynamicClubPage } = await import("./page");

const makePage = (overrides: Partial<PageVM> = {}): PageVM => {
  return {
    id: "page-1",
    title: "Downloads",
    slug: "downloads",
    heroImageUrl: null,
    metaDescription: null,
    ogImageUrl: null,
    closingCta: null,
    body: [
      {
        _type: "block" as const,
        _key: "k1",
        children: [
          {
            _type: "span" as const,
            _key: "s1",
            text: "Page content",
            marks: [] as string[],
          },
        ],
        style: "normal" as const,
        markDefs: [],
        fileUrl: null,
        fileSize: null,
        fileMimeType: null,
        fileOriginalFilename: null,
        asset: null,
      },
    ],
    ...overrides,
  };
};

describe("/club/[slug] page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders the PageHero (typographic state) when heroImage is not set", async () => {
    mockFindBySlug.mockReturnValue(Effect.succeed(makePage()));

    const page = await DynamicClubPage({
      params: Promise.resolve({ slug: "downloads" }),
    });
    const { container } = render(page);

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

  it("renders the PageHero with an image when heroImage is set", async () => {
    mockFindBySlug.mockReturnValue(
      Effect.succeed(
        makePage({
          heroImageUrl:
            "https://cdn.sanity.io/images/proj/dataset/abc.jpg?w=1600&q=80&fm=webp&fit=max",
        }),
      ),
    );

    const page = await DynamicClubPage({
      params: Promise.resolve({ slug: "downloads" }),
    });
    render(page);

    // PageHero renders the title and the image (split state)
    expect(screen.getByText("Downloads")).toBeInTheDocument();
    expect(screen.getByTestId("page-hero")).toHaveAttribute(
      "data-state",
      "image",
    );
  });

  it("renders the up-link to /club above the hero, in place of the dropped kicker", async () => {
    mockFindBySlug.mockReturnValue(Effect.succeed(makePage()));

    const page = await DynamicClubPage({
      params: Promise.resolve({ slug: "downloads" }),
    });
    render(page);

    const upLink = screen.getByTestId("up-link");
    expect(upLink).toHaveAttribute("href", "/club");
    expect(upLink).toHaveTextContent("De club");
  });

  it("renders the body through <ArticleBody>", async () => {
    mockFindBySlug.mockReturnValue(Effect.succeed(makePage()));

    const page = await DynamicClubPage({
      params: Promise.resolve({ slug: "downloads" }),
    });
    const { container } = render(page);

    // The Phase-5 body column renders the page body (first paragraph as the
    // drop-cap), so the body text is on the page.
    expect(screen.getByText("Page content")).toBeInTheDocument();
    expect(
      container.querySelector('[data-article-body="true"]'),
    ).toBeInTheDocument();
  });

  it("renders an articleImage body block as a captioned figure", async () => {
    mockFindBySlug.mockReturnValue(
      Effect.succeed(
        makePage({
          body: [
            {
              _key: "img-1",
              _type: "articleImage" as const,
              width: "prose" as const,
              alt: "Sportpark Elewijt",
              fileUrl: null,
              fileSize: null,
              fileMimeType: null,
              fileOriginalFilename: null,
              asset: {
                url: "https://cdn.sanity.io/images/proj/dataset/ground.jpg?w=800&q=80&fm=webp&fit=max",
                title: null,
                description: "De ingang van Sportpark Elewijt",
                creditLine: null,
                metadata: { dimensions: null, lqip: null },
              },
            },
          ],
        }),
      ),
    );

    const page = await DynamicClubPage({
      params: Promise.resolve({ slug: "praktische-info" }),
    });
    const { container } = render(page);

    const img = container.querySelector("img");
    expect(img).toBeInTheDocument();
    expect(img).toHaveAttribute("alt", "Sportpark Elewijt");
    // Caption pulled from `asset.description` by the <ArticleBody> renderer.
    expect(
      screen.getByText("De ingang van Sportpark Elewijt"),
    ).toBeInTheDocument();
  });

  it("adds a 'Naar het formulier' CTA to /club/word-lid on the praktische-informatie page", async () => {
    mockFindBySlug.mockReturnValue(
      Effect.succeed(
        makePage({
          slug: "praktische-informatie",
          title: "Praktische Informatie",
        }),
      ),
    );

    const page = await DynamicClubPage({
      params: Promise.resolve({ slug: "praktische-informatie" }),
    });
    render(page);

    expect(
      screen.getByRole("link", { name: /naar het formulier/i }),
    ).toHaveAttribute("href", "/club/word-lid");
  });

  it("does not add the membership CTA on other club pages", async () => {
    mockFindBySlug.mockReturnValue(
      Effect.succeed(makePage({ slug: "downloads" })),
    );

    const page = await DynamicClubPage({
      params: Promise.resolve({ slug: "downloads" }),
    });
    render(page);

    expect(
      screen.queryByRole("link", { name: /naar het formulier/i }),
    ).not.toBeInTheDocument();
  });

  describe("closingCta (#3911)", () => {
    const closingCta = {
      heading: "Staat je vraag er niet bij?",
      emphasis: "er niet bij",
      lead: "Op de hulppagina vind je altijd de juiste persoon.",
      buttonLabel: "Naar de hulppagina",
      href: "/hulp",
    };

    it("renders the shared <CtaBand> after the body, with the emphasis and the button", async () => {
      mockFindBySlug.mockReturnValue(Effect.succeed(makePage({ closingCta })));

      const page = await DynamicClubPage({
        params: Promise.resolve({ slug: "downloads" }),
      });
      const { container } = render(page);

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

    it("renders only its own band on the membership page, never both", async () => {
      mockFindBySlug.mockReturnValue(
        Effect.succeed(
          makePage({
            slug: "praktische-informatie",
            title: "Praktische Informatie",
            closingCta,
          }),
        ),
      );

      const page = await DynamicClubPage({
        params: Promise.resolve({ slug: "praktische-informatie" }),
      });
      render(page);

      expect(
        screen.getByRole("region", { name: "Staat je vraag er niet bij?" }),
      ).toBeInTheDocument();
      expect(screen.getAllByRole("region")).toHaveLength(1);
      expect(
        screen.queryByRole("link", { name: /naar het formulier/i }),
      ).not.toBeInTheDocument();
    });

    it("trims the emphasis before it reaches the heading", async () => {
      mockFindBySlug.mockReturnValue(
        Effect.succeed(
          makePage({
            closingCta: { ...closingCta, emphasis: "  er niet bij " },
          }),
        ),
      );

      const page = await DynamicClubPage({
        params: Promise.resolve({ slug: "downloads" }),
      });
      const { container } = render(page);

      const accent = container.querySelector(
        '[aria-label="Staat je vraag er niet bij?"] em',
      );
      expect(accent?.textContent).toBe("er niet bij");
    });

    it("renders no band when the page has none", async () => {
      mockFindBySlug.mockReturnValue(Effect.succeed(makePage()));

      const page = await DynamicClubPage({
        params: Promise.resolve({ slug: "downloads" }),
      });
      const { container } = render(page);

      expect(screen.queryByRole("region")).not.toBeInTheDocument();
      expect(
        container.querySelector('[data-article-body="true"]')!.className,
      ).not.toContain("pb-10");
    });

    it("renders no band from a half-filled object", async () => {
      mockFindBySlug.mockReturnValue(
        Effect.succeed(
          makePage({
            closingCta: {
              heading: "Alleen een kop",
              emphasis: null,
              lead: null,
              buttonLabel: null,
              href: null,
            },
          }),
        ),
      );

      const page = await DynamicClubPage({
        params: Promise.resolve({ slug: "downloads" }),
      });
      render(page);

      expect(screen.queryByRole("region")).not.toBeInTheDocument();
    });
  });

  it("drops the drop cap and the EINDE ARTIKEL closer on a page of document cards (#3911)", async () => {
    const documentGroup = {
      _type: "documentGroup" as const,
      _key: "g1",
      title: "Samen veilig en respectvol",
      documents: [],
      fileUrl: null,
      fileSize: null,
      fileMimeType: null,
      fileOriginalFilename: null,
      asset: null,
    };
    const plain = makePage();
    mockFindBySlug.mockReturnValue(
      Effect.succeed(makePage({ body: [...plain.body!, documentGroup] })),
    );

    const page = await DynamicClubPage({
      params: Promise.resolve({ slug: "reglementen" }),
    });
    const { container } = render(page);

    expect(screen.getByText("Page content")).toBeInTheDocument();
    expect(
      container.querySelector('[data-article-body="true"] p[data-tone="ink"]'),
    ).toBeNull();
    expect(screen.queryByText("EINDE ARTIKEL")).not.toBeInTheDocument();
  });

  it("drops the drop cap on a page of file rows (a document index too)", async () => {
    const fileRow = {
      _type: "fileAttachment" as const,
      _key: "f1",
      label: "Ongevalsaangifte",
      fileUrl: "https://cdn.sanity.io/files/a/b/aangifte.pdf",
      fileSize: 1000,
      fileMimeType: "application/pdf",
      fileOriginalFilename: "aangifte.pdf",
      asset: null,
    };
    mockFindBySlug.mockReturnValue(
      Effect.succeed(makePage({ body: [...makePage().body!, fileRow] })),
    );

    const page = await DynamicClubPage({
      params: Promise.resolve({ slug: "downloads" }),
    });
    const { container } = render(page);

    expect(screen.getByText("Page content")).toBeInTheDocument();
    expect(
      container.querySelector('[data-article-body="true"] p[data-tone="ink"]'),
    ).toBeNull();
  });

  it("keeps the drop cap and the closer on an ordinary page (#3911)", async () => {
    mockFindBySlug.mockReturnValue(Effect.succeed(makePage()));

    const page = await DynamicClubPage({
      params: Promise.resolve({ slug: "downloads" }),
    });
    const { container } = render(page);

    expect(screen.getByText("EINDE ARTIKEL")).toBeInTheDocument();
    expect(
      container.querySelector('[data-article-body="true"] p[data-tone="ink"]'),
    ).not.toBeNull();
  });

  it("corrects the breadcrumb JSON-LD parent label from 'Club' to 'De club' (#2570)", async () => {
    mockFindBySlug.mockReturnValue(Effect.succeed(makePage()));

    const page = await DynamicClubPage({
      params: Promise.resolve({ slug: "downloads" }),
    });
    const { container } = render(page);

    const script = container.querySelector(
      'script[type="application/ld+json"]',
    );
    const data = S.decodeUnknownSync(
      S.fromJsonString(
        S.Struct({ itemListElement: S.Array(S.Struct({ name: S.String })) }),
      ),
    )(script?.innerHTML ?? "{}");
    expect(data.itemListElement.map((item) => item.name)).toEqual([
      "Home",
      "De club",
      "Downloads",
    ]);
  });

  it("does not render SanityArticleBody / InteriorPageHero artefacts", async () => {
    mockFindBySlug.mockReturnValue(Effect.succeed(makePage()));

    const page = await DynamicClubPage({
      params: Promise.resolve({ slug: "downloads" }),
    });
    const { container } = render(page);

    // The legacy renderer wrapped the body in `.prose`; the new ArticleBody
    // ships a `data-article-body` cream shell instead.
    expect(container.querySelector(".prose")).not.toBeInTheDocument();
  });
});
