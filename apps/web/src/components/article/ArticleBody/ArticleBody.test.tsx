import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { PortableTextBlock } from "@portabletext/react";
import { ArticleBody } from "./ArticleBody";

const paragraph = (text: string, key = text.slice(0, 8)): PortableTextBlock => {
  return {
    _type: "block",
    _key: key,
    style: "normal",
    children: [{ _type: "span", _key: `${key}-c`, text, marks: [] }],
    markDefs: [],
  } as PortableTextBlock;
};

const heading = (
  text: string,
  level: "h2" | "h3" = "h2",
): PortableTextBlock => {
  return {
    _type: "block",
    _key: `${level}-${text.slice(0, 8)}`,
    style: level,
    children: [{ _type: "span", _key: `${level}-c`, text, marks: [] }],
    markDefs: [],
  } as PortableTextBlock;
};

const transferFactBlock = (
  overrides: {
    _key?: string;
    direction?: "incoming" | "outgoing" | "extension";
    playerName?: string;
    otherClubName?: string;
    kcvvContext?: string;
    until?: string;
  } = {},
): PortableTextBlock => {
  return {
    _type: "transferFact",
    _key: overrides._key ?? `tf-${overrides.playerName ?? "x"}`,
    direction: overrides.direction ?? "incoming",
    playerName: overrides.playerName ?? "Joren De Smet",
    otherClubName: overrides.otherClubName ?? "Diest",
    kcvvContext: overrides.kcvvContext ?? "#14",
    until: overrides.until,
  } as unknown as PortableTextBlock;
};

const paragraphWithAccent = (
  plain: string,
  accented: string,
): PortableTextBlock => {
  return {
    _type: "block",
    _key: "accent-block",
    style: "normal",
    children: [
      { _type: "span", _key: "c1", text: plain, marks: [] },
      { _type: "span", _key: "c2", text: accented, marks: ["accent"] },
    ],
    markDefs: [],
  } as PortableTextBlock;
};

const paragraphWithLink = (text: string, href: string): PortableTextBlock => {
  return {
    _type: "block",
    _key: "link-block",
    style: "normal",
    children: [{ _type: "span", _key: "lc", text, marks: ["lk"] }],
    markDefs: [{ _type: "link", _key: "lk", href }],
  } as PortableTextBlock;
};

const paragraphWithTeamLink = (
  text: string,
  reference: { slug: string; archived?: boolean | null },
): PortableTextBlock => {
  return {
    _type: "block",
    _key: "team-link-block",
    style: "normal",
    children: [{ _type: "span", _key: "tc", text, marks: ["tl"] }],
    markDefs: [
      {
        _type: "internalLink",
        _key: "tl",
        reference: { _type: "team", ...reference },
      },
    ],
  } as PortableTextBlock;
};

describe("<ArticleBody>", () => {
  describe("DropCap injection", () => {
    it("wraps the first normal paragraph in <DropCapParagraph>", () => {
      const content = [
        paragraph("Hier begint het verhaal."),
        paragraph("Een tweede alinea volgt."),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const dropcap = container.querySelector('[data-tone="ink"]');
      expect(dropcap).toBeTruthy();
      expect(dropcap?.textContent).toBe("Hier begint het verhaal.");
    });

    it("does not apply DropCap to subsequent paragraphs", () => {
      const content = [
        paragraph("First paragraph."),
        paragraph("Second paragraph."),
        paragraph("Third paragraph."),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const dropcaps = container.querySelectorAll('[data-tone="ink"]');
      expect(dropcaps.length).toBe(1);
    });

    it("renders without DropCap when the body has no normal paragraphs", () => {
      const content = [heading("Een titel zonder body")];
      const { container } = render(<ArticleBody content={content} />);
      expect(container.querySelector('[data-tone="ink"]')).toBeNull();
    });

    it("skips DropCap when dropCap is false (#3911)", () => {
      const content = [
        paragraph("Eerste alinea."),
        paragraph("Tweede alinea."),
      ];
      const { container } = render(
        <ArticleBody content={content} dropCap={false} />,
      );
      expect(container.querySelector('[data-tone="ink"]')).toBeNull();
      expect(screen.getByText("Eerste alinea.")).toBeInTheDocument();
    });

    it("omits the EndMark when endMark is false (#3911)", () => {
      const content = [paragraph("Een alinea.")];
      const { rerender } = render(<ArticleBody content={content} />);
      expect(screen.getByText("EINDE ARTIKEL")).toBeInTheDocument();
      rerender(<ArticleBody content={content} endMark={false} />);
      expect(screen.queryByText("EINDE ARTIKEL")).not.toBeInTheDocument();
    });

    it("renders the page-only document blocks (#3911)", () => {
      const content = [
        {
          _type: "infoBox",
          _key: "ib",
          headline: "Elk kind moet zich veilig voelen.",
        },
        {
          _type: "documentGroup",
          _key: "dg",
          title: "Samen veilig",
          documents: [
            {
              _key: "d1",
              title: "Trots op 55",
              audience: "Iedereen",
              pageCount: 1,
              fileUrl: "https://cdn.sanity.io/files/a/b/trots.pdf",
            },
          ],
        },
      ] as unknown as PortableTextBlock[];
      render(<ArticleBody content={content} />);
      expect(
        screen.getByText("Elk kind moet zich veilig voelen."),
      ).toBeInTheDocument();
      expect(screen.getByText("Trots op 55.")).toBeInTheDocument();
    });

    it("counts a populated infoBox and documentGroup as renderable, an empty one not (EndMark)", () => {
      const infoBox = (headline: string) =>
        [
          { _type: "infoBox", _key: "ib", headline },
        ] as unknown as PortableTextBlock[];
      const group = (fileUrl: string | null) =>
        [
          {
            _type: "documentGroup",
            _key: "dg",
            title: "Groep",
            documents: [{ _key: "d", title: "Doc", fileUrl }],
          },
        ] as unknown as PortableTextBlock[];

      const populatedBox = render(<ArticleBody content={infoBox("Kop")} />);
      expect(populatedBox.queryByText("EINDE ARTIKEL")).not.toBeNull();
      populatedBox.unmount();
      const emptyBox = render(<ArticleBody content={infoBox("")} />);
      expect(emptyBox.queryByText("EINDE ARTIKEL")).toBeNull();
      emptyBox.unmount();

      const populatedGroup = render(
        <ArticleBody
          content={group("https://cdn.sanity.io/files/a/b/doc.pdf")}
        />,
      );
      expect(populatedGroup.queryByText("EINDE ARTIKEL")).not.toBeNull();
      populatedGroup.unmount();
      const emptyGroup = render(<ArticleBody content={group(null)} />);
      expect(emptyGroup.queryByText("EINDE ARTIKEL")).toBeNull();
    });

    it("skips DropCap when the body is empty", () => {
      const { container } = render(<ArticleBody content={[]} />);
      expect(container.querySelector('[data-tone="ink"]')).toBeNull();
    });

    it("preserves heading blocks that precede the first paragraph", () => {
      const content = [heading("Heading first"), paragraph("Then the body.")];
      const { container } = render(<ArticleBody content={content} />);
      // Heading renders via <QASectionDivider> (a real <h2>); the DropCap
      // paragraph follows it in DOM order.
      const dropcap = container.querySelector('[data-tone="ink"]');
      const sectionHeading = screen.getByRole("heading", {
        level: 2,
        name: "Heading first",
      });
      expect(dropcap).toBeTruthy();
      const cmp = sectionHeading.compareDocumentPosition(dropcap!);
      // Node.DOCUMENT_POSITION_FOLLOWING = 4
      expect(cmp & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
  });

  describe("accent mark serializer", () => {
    it("renders accent spans as italic + jersey-deep <em>", () => {
      const content = [
        paragraph("First paragraph, plain (DropCap target)."),
        paragraphWithAccent("Een ", "groene cursief"),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const accentEm = container.querySelector(
        "em.font-display.text-jersey-deep.font-black.italic",
      );
      expect(accentEm).toBeTruthy();
      expect(accentEm?.textContent).toBe("groene cursief");
    });

    it("keeps the marks of the first paragraph inside the drop cap", () => {
      const content = [paragraphWithAccent("Een ", "groene cursief")];
      const { container } = render(<ArticleBody content={content} />);
      const dropcap = container.querySelector('[data-tone="ink"]');
      expect(dropcap?.className).toContain("first-letter:[initial-letter:3]");
      expect(dropcap?.textContent).toBe("Een groene cursief");
      expect(
        dropcap?.querySelector("em.text-jersey-deep.font-black.italic")
          ?.textContent,
      ).toBe("groene cursief");
    });

    it("keeps a link in the first paragraph, with its href, inside the drop cap", () => {
      const content = [
        paragraphWithLink("Reglementen en beleid", "/club/reglementen"),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const dropcap = container.querySelector('[data-tone="ink"]');
      expect(dropcap?.className).toContain("first-letter:[initial-letter:3]");
      const link = dropcap?.querySelector("a");
      expect(link).toHaveAttribute("href", "/club/reglementen");
      expect(link?.textContent).toBe("Reglementen en beleid");
    });
  });

  describe("social link affordance (CMS-2)", () => {
    it("renders a Facebook link as a bordered icon affordance, not .prose-link", () => {
      const content = [
        paragraph("First paragraph, plain (DropCap target)."),
        paragraphWithLink("Volg ons", "https://facebook.com/KCVVElewijt/"),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const link = container.querySelector('a[data-article-link="social"]');
      expect(link).toBeTruthy();
      expect(link?.getAttribute("href")).toBe(
        "https://facebook.com/KCVVElewijt/",
      );
      expect(link?.getAttribute("target")).toBe("_blank");
      expect(link?.className).not.toContain("prose-link");
      expect(link?.querySelector("svg")).toBeTruthy(); // brand icon present
      expect(link?.textContent).toContain("Volg ons");
    });

    it("renders a bullet list of only social links as a row, not bullets", () => {
      const item = (key: string, text: string, href: string) =>
        ({
          ...paragraphWithLink(text, href),
          _key: key,
          listItem: "bullet",
          level: 1,
        }) as PortableTextBlock;
      const social = render(
        <ArticleBody
          content={[
            paragraph("First paragraph, plain (DropCap target)."),
            item("fb", "Facebook", "https://facebook.com/KCVVElewijt/"),
            item("ig", "Instagram", "https://instagram.com/kcvvelewijt/"),
          ]}
        />,
      );
      const row = social.container.querySelector("ul");
      expect(row?.getAttribute("data-article-list")).toBe("social");
      expect(row?.className).not.toContain("list-disc");

      const mixed = render(
        <ArticleBody
          content={[
            paragraph("First paragraph, plain (DropCap target)."),
            item("fb", "Facebook", "https://facebook.com/KCVVElewijt/"),
            item("web", "Website", "https://example.com/"),
          ]}
        />,
      );
      expect(mixed.container.querySelector("ul")?.className).toContain(
        "list-disc",
      );

      const nested = render(
        <ArticleBody
          content={[
            paragraph("First paragraph, plain (DropCap target)."),
            item("fb", "Facebook", "https://facebook.com/KCVVElewijt/"),
            {
              ...paragraph("Een gewone sub-bullet"),
              _key: "sub",
              listItem: "bullet",
              level: 2,
            } as PortableTextBlock,
          ]}
        />,
      );
      expect(nested.container.querySelector("ul")?.className).toContain(
        "list-disc",
      );
    });

    it("recognises social subdomains (m.facebook.com) but not look-alikes", () => {
      const content = [
        paragraph("First paragraph, plain (DropCap target)."),
        paragraphWithLink("Mobiel", "https://m.facebook.com/KCVVElewijt"),
      ];
      const { container } = render(<ArticleBody content={content} />);
      expect(
        container.querySelector('a[data-article-link="social"]'),
      ).toBeTruthy();

      const lookalike = render(
        <ArticleBody
          content={[
            paragraph("First paragraph, plain (DropCap target)."),
            paragraphWithLink("Nep", "https://notfacebook.com/x"),
          ]}
        />,
      );
      expect(
        lookalike.container.querySelector('a[data-article-link="social"]'),
      ).toBeNull();
    });

    it("renders a repointed /spelers/<psdId> link as internal — no target, no external mark (#2482)", () => {
      // What the repoint-legacy-player-links migration writes: a relative
      // href, not the absolute https://www.kcvvelewijt.be/player/<slug>
      // the article used to store. The serializer's isExternal test is
      // `href.startsWith("http")` — relative is load-bearing here.
      const content = [
        paragraph("First paragraph, plain (DropCap target)."),
        paragraphWithLink("Maxim Breugelmans", "/spelers/1673"),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const link = container.querySelector('a[data-article-link="internal"]');
      expect(link).toBeTruthy();
      expect(link?.getAttribute("href")).toBe("/spelers/1673");
      expect(link?.getAttribute("target")).toBeNull();
      expect(link?.querySelector("svg")).toBeNull();
      expect(link?.className).toContain("prose-link");
    });

    it("links an internal team reference to /ploegen/<slug>", () => {
      const content = [
        paragraph("First paragraph, plain (DropCap target)."),
        paragraphWithTeamLink("de U9", { slug: "kcvve-u9", archived: false }),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const link = container.querySelector('a[data-article-link="internal"]');
      expect(link?.getAttribute("href")).toBe("/ploegen/kcvve-u9");
    });

    // A team PSD retired has no page any more (#3000) — keep the words,
    // drop the link rather than send the reader to "Team niet gevonden".
    it("renders an archived team reference as plain text", () => {
      const content = [
        paragraph("First paragraph, plain (DropCap target)."),
        paragraphWithTeamLink("de U9P", { slug: "kcvve-u9p", archived: true }),
      ];
      const { container } = render(<ArticleBody content={content} />);
      expect(
        container.querySelector('a[data-article-link="internal"]'),
      ).toBeNull();
      expect(screen.getByText("de U9P")).toBeInTheDocument();
    });

    it("keeps the .prose-link marker for non-social external links", () => {
      const content = [
        paragraph("First paragraph, plain (DropCap target)."),
        paragraphWithLink("Bekijk", "https://www.voetbalvlaanderen.be"),
      ];
      const { container } = render(<ArticleBody content={content} />);
      expect(
        container.querySelector('a[data-article-link="social"]'),
      ).toBeNull();
      expect(container.querySelector("a.prose-link")).toBeTruthy();
    });
  });

  describe("external mark (#2547 rules 3+4)", () => {
    it("announces a non-social external link in Dutch, not English", () => {
      const content = [
        paragraph("First paragraph, plain (DropCap target)."),
        paragraphWithLink("Bekijk", "https://www.voetbalvlaanderen.be"),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const link = container.querySelector("a.prose-link");
      expect(link?.textContent).toContain("(opent in een nieuw tabblad)");
      expect(link?.textContent).not.toContain("opens in new tab");
      expect(link?.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    });

    // #2547's own resolution comment, "Consequence for rule 4 worth
    // flagging": a social link is exempt from the mark by rule 1 (the brand
    // icon already names the destination), so under rule 4 — the sentence
    // goes where the box goes — it loses its announcement rather than
    // having it translated. No mark, no sentence, in any language.
    it("carries no announcement at all on a social link — no box, no sentence, in either language", () => {
      const content = [
        paragraph("First paragraph, plain (DropCap target)."),
        paragraphWithLink("Volg ons", "https://facebook.com/KCVVElewijt/"),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const link = container.querySelector('a[data-article-link="social"]');
      expect(link?.textContent).not.toContain("opens in new tab");
      expect(link?.textContent).not.toContain("opent in een nieuw tabblad");
    });
  });

  describe("h2 block serializer", () => {
    // h2 body headings delegate to <QASectionDivider> per the 5.d3 lock —
    // tests assert the delegation produces the divider's heading + title
    // structure rather than the inline-h2 geometry from the earlier draft.
    it("renders the section-break treatment via <QASectionDivider>", () => {
      const content = [
        paragraph("Body opens."),
        heading("Het seizoen."),
        paragraph("Body continues."),
      ];
      render(<ArticleBody content={content} />);
      const sectionHeading = screen.getByRole("heading", {
        level: 2,
        name: "Het seizoen.",
      });
      expect(sectionHeading.tagName.toLowerCase()).toBe("h2");
      expect(screen.queryByRole("separator")).toBeNull();
    });

    it("renders the h2 text inside the divider's title slot", () => {
      const content = [paragraph("Body opens."), heading("Het seizoen.")];
      const { container } = render(<ArticleBody content={content} />);
      const titleSlot = container.querySelector('[data-divider="title"]');
      expect(titleSlot).toBeTruthy();
      expect(titleSlot?.textContent).toBe("Het seizoen.");
    });

    it("preserves accent decorator marks on h2 text", () => {
      const accentHeading: PortableTextBlock = {
        _type: "block",
        _key: "h-accent",
        style: "h2",
        children: [
          { _type: "span", _key: "h-c1", text: "Het ", marks: [] },
          {
            _type: "span",
            _key: "h-c2",
            text: "vertrouwen",
            marks: ["accent"],
          },
          { _type: "span", _key: "h-c3", text: " keert terug.", marks: [] },
        ],
        markDefs: [],
      } as PortableTextBlock;
      const content = [paragraph("Body opens."), accentHeading];
      const { container } = render(<ArticleBody content={content} />);
      const accentSpan = container.querySelector('[data-divider="accent"]');
      expect(accentSpan).toBeTruthy();
      expect(accentSpan?.textContent).toBe("vertrouwen");
    });

    it("renders a qaSectionDivider object block (not just an h2 style)", () => {
      const divider = {
        _type: "qaSectionDivider",
        _key: "qsd-1",
        title: [
          {
            _type: "block",
            _key: "qsd-t",
            style: "normal",
            markDefs: [],
            children: [
              { _type: "span", _key: "qsd-s", text: "De overstap.", marks: [] },
            ],
          },
        ],
        kicker: "AKTE 02",
      } as unknown as PortableTextBlock;
      const content = [paragraph("Body opens."), divider];
      const { container } = render(<ArticleBody content={content} />);
      const titleSlot = container.querySelector('[data-divider="title"]');
      expect(titleSlot).toBeTruthy();
      expect(titleSlot?.textContent).toBe("De overstap.");
    });
  });

  describe("container", () => {
    it("renders on a cream surface at --container-prose width, stepping up to text-body-lg from sm (#3253)", () => {
      const content = [paragraph("Body content.")];
      const { container } = render(<ArticleBody content={content} />);
      const outer = container.firstElementChild as HTMLElement;
      expect(outer.className).toContain("bg-cream");
      const inner = outer.firstElementChild as HTMLElement;
      expect(inner.style.maxWidth).toBe("var(--container-prose)");
      expect(inner.className).toContain("text-body-md");
      expect(inner.className).toContain("sm:text-body-lg");
    });

    // #3274 review round 2: the drop-cap paragraph carries no font-size of
    // its own any more — it inherits the wrapper's `text-body-md
    // sm:text-body-lg` above, so it steps up with the rest of the body
    // instead of a second, independently-pinned size that could drift from
    // the wrapper's.
    it("lets the drop-cap paragraph inherit the wrapper's size instead of pinning its own", () => {
      const content = [
        paragraph("First body paragraph is the drop cap."),
        paragraph("Second body paragraph follows it."),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const dropCap = container.querySelector('[data-tone="ink"]');
      expect(dropCap).not.toBeNull();
      expect(dropCap?.className).not.toMatch(/\btext-body-/);
    });
  });

  describe("trailing gap ownership (#2531)", () => {
    const shell = (c: HTMLElement) =>
      c.querySelector('[data-article-body="true"]') as HTMLElement;

    it("keeps its own py-12 sm:py-16 by default", () => {
      const { container } = render(
        <ArticleBody content={[paragraph("Body.")]} />,
      );
      expect(shell(container)).toHaveClass("py-12", "sm:py-16");
    });

    it("drops the bottom padding when <EndMark> renders and owns the gap", () => {
      const { container } = render(
        <ArticleBody content={[paragraph("Body.")]} endMarkOwnsTrailingGap />,
      );
      expect(shell(container)).toHaveClass("pt-12", "sm:pt-16");
      expect(shell(container).className).not.toMatch(/(^|\s)(sm:)?py-/);
      expect(shell(container).className).not.toMatch(/(^|\s)(sm:)?pb-/);
    });

    it("keeps its padding when no <EndMark> renders, so the next block is never flush", () => {
      const { container } = render(
        <ArticleBody content={[paragraph("")]} endMarkOwnsTrailingGap />,
      );
      expect(container.querySelector('[data-endmark="star"]')).toBeNull();
      expect(shell(container)).toHaveClass("py-12", "sm:py-16");
    });
  });

  describe("EndMark closer", () => {
    it("renders <EndMark> after the last body block when content is non-empty", () => {
      const content = [paragraph("Body content.")];
      const { container } = render(<ArticleBody content={content} />);
      const endmark = container.querySelector('[data-endmark="star"]');
      expect(endmark).not.toBeNull();
    });

    it("does not render <EndMark> when content is empty", () => {
      const { container } = render(<ArticleBody content={[]} />);
      expect(container.querySelector('[data-endmark="star"]')).toBeNull();
    });

    it("does not render <EndMark> when content contains only empty paragraphs", () => {
      // Defensive: a non-empty `content` array whose blocks all render
      // nothing must not orphan the closer above blank space.
      const emptyParagraph = paragraph("");
      const { container } = render(<ArticleBody content={[emptyParagraph]} />);
      expect(container.querySelector('[data-endmark="star"]')).toBeNull();
    });

    it("does not render <EndMark> when content contains only an empty pullQuote", () => {
      const emptyPullQuote = {
        _type: "pullQuote",
        _key: "empty-pq",
        body: [],
      } as unknown as PortableTextBlock;
      const { container } = render(<ArticleBody content={[emptyPullQuote]} />);
      expect(container.querySelector('[data-endmark="star"]')).toBeNull();
    });

    it("places <EndMark> after the DropCap paragraph in DOM order", () => {
      const content = [paragraph("First."), paragraph("Second.")];
      const { container } = render(<ArticleBody content={content} />);
      const endmark = container.querySelector('[data-endmark="star"]');
      const dropcap = container.querySelector('[data-tone="ink"]');
      expect(endmark).not.toBeNull();
      expect(dropcap).not.toBeNull();
      const cmp = dropcap!.compareDocumentPosition(endmark!);
      // Node.DOCUMENT_POSITION_FOLLOWING = 4
      expect(cmp & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
  });

  describe("pullQuote PT serializer", () => {
    // `pullQuote.body` is itself constrained Portable Text (one Normal
    // block, no lists, an optional `accent`-marked span) — not a plain
    // string. `accented`, when given, must be a literal substring of `text`.
    const quoteBodyPT = (
      text: string,
      accented?: string,
    ): PortableTextBlock[] => {
      const key = `pq-body-${text.slice(0, 8).replace(/\s/g, "-")}`;
      if (!accented) {
        return [
          {
            _type: "block",
            _key: key,
            style: "normal",
            children: [{ _type: "span", _key: `${key}-c`, text, marks: [] }],
            markDefs: [],
          } as PortableTextBlock,
        ];
      }
      const idx = text.indexOf(accented);
      const before = idx >= 0 ? text.slice(0, idx) : text;
      const after = idx >= 0 ? text.slice(idx + accented.length) : "";
      return [
        {
          _type: "block",
          _key: key,
          style: "normal",
          children: [
            { _type: "span", _key: `${key}-c1`, text: before, marks: [] },
            {
              _type: "span",
              _key: `${key}-c2`,
              text: accented,
              marks: ["accent"],
            },
            { _type: "span", _key: `${key}-c3`, text: after, marks: [] },
          ],
          markDefs: [],
        } as PortableTextBlock,
      ];
    };

    const pullQuoteBlock = (
      overrides: Record<string, unknown> = {},
    ): PortableTextBlock => {
      return {
        _type: "pullQuote",
        _key: `pq-${Math.random().toString(36).slice(2, 8)}`,
        body: quoteBodyPT(
          "Een tribune die zingt is meer waard dan welke aanwinst dan ook.",
        ),
        ...overrides,
      } as unknown as PortableTextBlock;
    };

    it("renders nothing when body is missing or empty", () => {
      const { container } = render(
        <ArticleBody
          content={[
            paragraph("First."),
            pullQuoteBlock({ body: [] }),
            paragraph("Second."),
          ]}
        />,
      );
      expect(container.querySelector("[data-pull-quote-tone]")).toBeNull();
    });

    it("renders only the first block when legacy/malformed data carries more than one (#2517 review — schema caps at .max(1), renderer defends it too)", () => {
      const content = [
        pullQuoteBlock({
          body: [
            ...quoteBodyPT("Eerste alinea."),
            ...quoteBodyPT("Tweede alinea die er niet had mogen bijkomen."),
          ],
        }),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const blockquote = container.querySelector("blockquote");
      expect(blockquote?.textContent).toBe("Eerste alinea.");
      expect(blockquote?.textContent).not.toContain("Tweede alinea");
    });

    it("renders <PullQuote> with avatar slot when the `speaker` reference resolves to a player", () => {
      const content = [
        paragraph("First."),
        pullQuoteBlock({
          speaker: {
            _type: "player",
            firstName: "Maxim",
            lastName: "Breugelmans",
            position: "Aanvaller",
            psdImageUrl: "https://example.com/maxim.jpg",
          },
        }),
      ];
      const { container } = render(<ArticleBody content={content} />);
      expect(
        container.querySelector('[data-pull-quote-tone="cream"]'),
      ).not.toBeNull();
      expect(
        container.querySelector('[data-round-avatar="photo"]'),
      ).not.toBeNull();
      const displayName = container.querySelector(
        '[data-pull-quote-name="display"]',
      );
      expect(displayName?.textContent).toBe("Maxim Breugelmans");
    });

    it("falls back to monogram avatar when the resolved staffMember speaker has no photo", () => {
      const content = [
        paragraph("First."),
        pullQuoteBlock({
          speaker: {
            _type: "staffMember",
            firstName: "Anouk",
            lastName: "De Wit",
            functionTitle: "BESTUUR",
            photoUrl: null,
            psdImageUrl: null,
          },
        }),
      ];
      const { container } = render(<ArticleBody content={content} />);
      expect(
        container.querySelector('[data-round-avatar="monogram"]'),
      ).not.toBeNull();
    });

    it("falls back to inline mono-caps attribution for external-source quotes", () => {
      const content = [
        paragraph("First."),
        pullQuoteBlock({
          externalName: "Het Nieuwsblad",
          externalSource: "23 MEI 2026",
        }),
      ];
      const { container } = render(<ArticleBody content={content} />);
      // No avatar slot.
      expect(container.querySelector("[data-round-avatar]")).toBeNull();
      // No display-name span (that only renders in the avatar layout).
      expect(
        container.querySelector('[data-pull-quote-name="display"]'),
      ).toBeNull();
    });

    it("stays in the default flow placement (cream) — the pullQuote block never carries a tone (decision #2515)", () => {
      const content = [
        paragraph("First."),
        pullQuoteBlock({ externalName: "Coach" }),
      ];
      const { container } = render(<ArticleBody content={content} />);
      expect(
        container.querySelector('[data-pull-quote-tone="cream"]'),
      ).not.toBeNull();
      expect(
        container.querySelector('[data-pull-quote-placement="flow"]'),
      ).not.toBeNull();
    });

    it("omits the attribution row for a nameless quote — no resolved speaker and no externalName (#2515 rule 1)", () => {
      const content = [paragraph("First."), pullQuoteBlock({})];
      const { container } = render(<ArticleBody content={content} />);
      const wrapper = container.querySelector("[data-pull-quote-tone]");
      expect(wrapper).not.toBeNull();
      // QuoteMark + blockquote only — no third (attribution) child.
      expect(wrapper?.children).toHaveLength(2);
    });

    it("renders an accent-marked phrase in the quote text with the site's existing accent emphasis style", () => {
      const content = [
        pullQuoteBlock({
          externalName: "Coach",
          body: quoteBodyPT(
            "We hebben de kleedkamer wakker gekregen — samen knokken voor elkaar.",
            "samen knokken voor elkaar",
          ),
        }),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const em = container.querySelector("blockquote em");
      expect(em).not.toBeNull();
      expect(em?.textContent).toBe("samen knokken voor elkaar");
      expect(em?.className).toContain("text-jersey-deep");
    });

    it("resolves an unresolvable speaker reference (deleted document) by falling back to no attribution", () => {
      const content = [
        pullQuoteBlock({
          speaker: { _type: "player" }, // no firstName/lastName — unresolvable
        }),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const wrapper = container.querySelector("[data-pull-quote-tone]");
      expect(wrapper).not.toBeNull();
      expect(
        container.querySelector('[data-pull-quote-name="display"]'),
      ).toBeNull();
    });

    it("refuses a speaker reference together with an externalName at the render layer too (reference wins)", () => {
      // Studio validation refuses this combination at author time (#2517);
      // the renderer still needs a deterministic behaviour for legacy /
      // pre-migration data. The resolved reference takes precedence.
      const content = [
        pullQuoteBlock({
          speaker: {
            _type: "player",
            firstName: "Maxim",
            lastName: "Breugelmans",
            psdImageUrl: "https://example.com/maxim.jpg",
          },
          externalName: "Onbekend",
        }),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const displayName = container.querySelector(
        '[data-pull-quote-name="display"]',
      );
      expect(displayName?.textContent).toBe("Maxim Breugelmans");
    });
  });

  describe("blockquote PT style serializer (#2566, decision #2515 rule 2)", () => {
    const blockquoteBlock = (text: string): PortableTextBlock => {
      return {
        _type: "block",
        _key: `bq-${Math.random().toString(36).slice(2, 8)}`,
        style: "blockquote",
        children: [{ _type: "span", _key: "bq-c", text, marks: [] }],
        markDefs: [],
      } as PortableTextBlock;
    };

    it("renders a CMS blockquote as the full <PullQuote> taped card, not the deleted <BodyQuote>", () => {
      const content = [
        paragraph("First."),
        blockquoteBlock("Hier kan ik tonen wat ik in mij heb."),
      ];
      const { container } = render(<ArticleBody content={content} />);
      expect(
        screen.getByText("Hier kan ik tonen wat ik in mij heb."),
      ).toBeInTheDocument();
      expect(container.querySelector("[data-pull-quote-tone]")).not.toBeNull();
      expect(container.querySelector("[data-body-quote]")).toBeNull();
    });

    it("renders the blockquote card with the default flow placement (cream), same register everywhere — rule 2, one register", () => {
      const content = [blockquoteBlock("Compagnie.")];
      const { container } = render(<ArticleBody content={content} />);
      expect(
        container.querySelector('[data-pull-quote-tone="cream"]'),
      ).not.toBeNull();
    });

    it("omits the attribution row for a blockquote (editor blockquotes carry no structured attribution)", () => {
      const content = [blockquoteBlock("Compagnie.")];
      const { container } = render(<ArticleBody content={content} />);
      const wrapper = container.querySelector("[data-pull-quote-tone]");
      expect(wrapper?.children).toHaveLength(2);
    });

    it("groups consecutive blockquote blocks into ONE card, not one per block (code review finding 8)", () => {
      // Reproduces the production shape of `2024-03-25-kopzorgen-het-voetbal`,
      // whose editor pressed Enter between paragraphs of one continuous
      // statement, producing 5 sibling blockquote-style blocks — not 5
      // separate quotations. A quotation is one object (#2515 rule 2).
      const content = [
        paragraph("Intro."),
        blockquoteBlock("Eerste alinea van de quote."),
        blockquoteBlock("Tweede alinea van de quote."),
        paragraph("Slot."),
      ];
      const { container } = render(<ArticleBody content={content} />);

      // Exactly one card, not two.
      const cards = container.querySelectorAll("[data-pull-quote-tone]");
      expect(cards).toHaveLength(1);
      // Exactly one QuoteMark inside it (the card's single gesture, #2515
      // rule 3) — asserted structurally via the merged card's own child
      // count: QuoteMark + blockquote body + (no attribution row).
      expect(cards[0]?.children).toHaveLength(2);
      // Both paragraphs' text made it into the single merged card.
      expect(
        screen.getByText("Eerste alinea van de quote."),
      ).toBeInTheDocument();
      expect(
        screen.getByText("Tweede alinea van de quote."),
      ).toBeInTheDocument();
    });

    it("does not group blockquotes separated by a normal paragraph", () => {
      const content = [
        blockquoteBlock("Losstaande quote één."),
        paragraph("Tussenzin."),
        blockquoteBlock("Losstaande quote twee."),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const cards = container.querySelectorAll("[data-pull-quote-tone]");
      expect(cards).toHaveLength(2);
    });

    it("renders inline marks (e.g. accent) inside a grouped blockquote", () => {
      const marked: PortableTextBlock = {
        _type: "block",
        _key: "bq-marked",
        style: "blockquote",
        children: [
          { _type: "span", _key: "c1", text: "Normale tekst en ", marks: [] },
          {
            _type: "span",
            _key: "c2",
            text: "geaccentueerd",
            marks: ["accent"],
          },
          { _type: "span", _key: "c3", text: ".", marks: [] },
        ],
        markDefs: [],
      } as unknown as PortableTextBlock;
      const content = [blockquoteBlock("Eerste alinea."), marked];
      const { container } = render(<ArticleBody content={content} />);
      expect(screen.getByText("geaccentueerd").tagName).toBe("EM");
      expect(container.querySelectorAll("[data-pull-quote-tone]")).toHaveLength(
        1,
      );
    });
  });

  describe("transferFact adjacency grouping", () => {
    it("renders an isolated transferFact as a 1-up single group", () => {
      const content = [
        paragraph("Lead-in paragraph."),
        transferFactBlock({ playerName: "Joren De Smet" }),
        paragraph("Closing paragraph."),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const groups = container.querySelectorAll("[data-transfer-fact-group]");
      expect(groups.length).toBe(1);
      expect(groups[0]?.getAttribute("data-transfer-fact-group")).toBe(
        "single",
      );
      expect(
        container.querySelectorAll('[data-transfer-fact-card="true"]').length,
      ).toBe(1);
    });

    it("renders two consecutive transferFacts as a 2-up grid group", () => {
      const content = [
        paragraph("Lead-in paragraph."),
        transferFactBlock({ _key: "tf-a", playerName: "Joren De Smet" }),
        transferFactBlock({ _key: "tf-b", playerName: "Bram Vanhoutte" }),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const groups = container.querySelectorAll("[data-transfer-fact-group]");
      expect(groups.length).toBe(1);
      expect(groups[0]?.getAttribute("data-transfer-fact-group")).toBe("grid");
      expect(groups[0]?.getAttribute("data-transfer-fact-count")).toBe("2");
      const cards = container.querySelectorAll(
        '[data-transfer-fact-card="true"]',
      );
      expect(cards.length).toBe(2);
      // Neither card should span both columns when the count is even.
      const spans = container.querySelectorAll(".md\\:col-span-2");
      expect(spans.length).toBe(0);
    });

    it("flags the trailing odd card with md:col-span-2 in a 3-up group", () => {
      const content = [
        paragraph("Lead-in."),
        transferFactBlock({ _key: "tf-a", playerName: "A" }),
        transferFactBlock({ _key: "tf-b", playerName: "B" }),
        transferFactBlock({ _key: "tf-c", playerName: "C" }),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const group = container.querySelector(
        '[data-transfer-fact-group="grid"]',
      );
      expect(group?.getAttribute("data-transfer-fact-count")).toBe("3");
      const children = Array.from(group?.children ?? []);
      // First two siblings render at single-column width, last spans both.
      expect(children[0]?.className).not.toContain("md:col-span-2");
      expect(children[1]?.className).not.toContain("md:col-span-2");
      expect(children[2]?.className).toContain("md:col-span-2");
    });

    it("splits a paragraph-separated transferFact pair into two isolated groups", () => {
      const content = [
        paragraph("Lead-in."),
        transferFactBlock({ _key: "tf-a", playerName: "A" }),
        paragraph("Mid-paragraph interrupts the run."),
        transferFactBlock({ _key: "tf-b", playerName: "B" }),
      ];
      const { container } = render(<ArticleBody content={content} />);
      const groups = container.querySelectorAll("[data-transfer-fact-group]");
      expect(groups.length).toBe(2);
      expect(groups[0]?.getAttribute("data-transfer-fact-group")).toBe(
        "single",
      );
      expect(groups[1]?.getAttribute("data-transfer-fact-group")).toBe(
        "single",
      );
    });

    it("skips empty-playerName transferFact blocks (no hollow card shell)", () => {
      const content = [
        paragraph("Lead-in."),
        transferFactBlock({ _key: "tf-empty", playerName: "" }),
        paragraph("Closing."),
      ];
      const { container } = render(<ArticleBody content={content} />);
      expect(container.querySelector("[data-transfer-fact-group]")).toBeNull();
      expect(
        container.querySelector('[data-transfer-fact-card="true"]'),
      ).toBeNull();
    });

    it("renders <EndMark> for a body that contains only a non-empty transferFact", () => {
      const content = [transferFactBlock({ playerName: "Solo transfer" })];
      const { container } = render(<ArticleBody content={content} />);
      expect(container.querySelector('[data-endmark="label"]')).not.toBeNull();
    });

    it("omits <EndMark> for an article whose only transferFact has no playerName", () => {
      const content = [transferFactBlock({ playerName: "" })];
      const { container } = render(<ArticleBody content={content} />);
      expect(container.querySelector('[data-endmark="label"]')).toBeNull();
    });
  });
});
