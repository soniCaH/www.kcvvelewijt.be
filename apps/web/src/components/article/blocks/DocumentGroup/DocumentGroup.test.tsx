import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { PortableTextBlock } from "@portabletext/react";
import { DocumentGroup } from "./DocumentGroup";
import type { DocumentCardValue, DocumentGroupValue } from "./types";

const block = (
  key: string,
  text: string,
  extra: Partial<PortableTextBlock> = {},
): PortableTextBlock =>
  ({
    _type: "block",
    _key: key,
    style: "normal",
    markDefs: [],
    children: [{ _type: "span", _key: `${key}s`, text, marks: [] }],
    ...extra,
  }) as PortableTextBlock;

const card = (
  n: number,
  overrides: Partial<DocumentCardValue> = {},
): DocumentCardValue => ({
  _key: `c${n}`,
  title: `Document ${n}`,
  audience: `Voor ${n}`,
  intro: [block(`i${n}`, `Inleiding ${n}`)],
  pageCount: 1,
  fileUrl: `https://cdn.sanity.io/files/abc/production/doc-${n}.pdf`,
  fileMimeType: "application/pdf",
  fileOriginalFilename: `doc-${n}.pdf`,
  ...overrides,
});

const group = (documents: DocumentCardValue[]): DocumentGroupValue => ({
  _key: "g",
  title: "Samen veilig en respectvol",
  documents,
});

const spans = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("li[data-span]")).map((li) =>
    li.getAttribute("data-span"),
  );

describe("<DocumentGroup>", () => {
  it("names the section by its heading", () => {
    render(<DocumentGroup value={group([card(1), card(2)])} />);
    const section = screen.getByRole("region", {
      name: "Samen veilig en respectvol.",
    });
    expect(
      within(section).getByRole("heading", {
        level: 2,
        name: "Samen veilig en respectvol.",
      }),
    ).toBeInTheDocument();
    expect(within(section).getAllByRole("listitem")).toHaveLength(2);
  });

  it("two cards sit side by side, neither spans", () => {
    const { container } = render(
      <DocumentGroup value={group([card(1), card(2)])} />,
    );
    expect(spans(container)).toEqual(["half", "half"]);
  });

  it("a lone card spans both columns", () => {
    const { container } = render(<DocumentGroup value={group([card(1)])} />);
    expect(spans(container)).toEqual(["full"]);
    expect(container.querySelector("li")!.className).toContain("md:col-span-2");
  });

  it("the odd card out of three spans both columns", () => {
    const { container } = render(
      <DocumentGroup value={group([card(1), card(2), card(3)])} />,
    );
    expect(spans(container)).toEqual(["half", "half", "full"]);
  });

  it("a card with extra content spans the full width, and so do the cards that would be left alone around it", () => {
    const { container } = render(
      <DocumentGroup
        value={group([
          card(1),
          card(2, { extra: [block("e1", "Extra tekst")] }),
          card(3),
        ])}
      />,
    );
    expect(spans(container)).toEqual(["full", "full", "full"]);
  });

  it("leaves a card without a file out, before the rows are worked out", () => {
    const { container } = render(
      <DocumentGroup
        value={group([card(1), card(2, { fileUrl: null }), card(3)])}
      />,
    );
    expect(screen.queryByText("Document 2")).not.toBeInTheDocument();
    expect(spans(container)).toEqual(["half", "half"]);
  });

  it("renders nothing without a title or without showable cards", () => {
    const noTitle = render(
      <DocumentGroup value={{ ...group([card(1)]), title: "" }} />,
    );
    expect(noTitle.container).toBeEmptyDOMElement();
    const noCards = render(
      <DocumentGroup value={group([card(1, { fileUrl: null })])} />,
    );
    expect(noCards.container).toBeEmptyDOMElement();
  });
});

describe("<DocumentCard> through <DocumentGroup>", () => {
  it("shows the label, title, intro and the page count in the footer", () => {
    render(<DocumentGroup value={group([card(1, { pageCount: 1 })])} />);
    expect(screen.getByText("Voor 1")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: "Document 1." }),
    ).toBeInTheDocument();
    expect(screen.getByText("Inleiding 1")).toBeInTheDocument();
    expect(screen.getByText("PDF · 1 BLAD")).toBeInTheDocument();
  });

  it("renders a minimal card (title and file only): footer reads just PDF, no pill, no intro", () => {
    const { container } = render(
      <DocumentGroup
        value={group([
          {
            _key: "min",
            title: "Kaal document",
            fileUrl: "https://cdn.sanity.io/files/abc/production/kaal.pdf",
          },
        ])}
      />,
    );
    const li = container.querySelector("li")!;
    expect(
      screen.getByRole("heading", { level: 3, name: "Kaal document." }),
    ).toBeInTheDocument();
    expect(li.querySelector('[data-variant="pill-jersey-deep"]')).toBeNull();
    expect(li.querySelectorAll("p")).toHaveLength(0);
    expect(li.querySelector('[data-tone="muted"]')!.textContent).toBe("PDF");
    const link = screen.getByRole("link", {
      name: "Download Kaal document (PDF)",
    });
    expect(link).toHaveAttribute(
      "href",
      "https://cdn.sanity.io/files/abc/production/kaal.pdf",
    );
  });

  it("writes BLADEN for more than one page", () => {
    render(<DocumentGroup value={group([card(1, { pageCount: 34 })])} />);
    expect(screen.getByText("PDF · 34 BLADEN")).toBeInTheDocument();
  });

  it("opens the Sanity file from a Download button named after the document", () => {
    render(<DocumentGroup value={group([card(1, { pageCount: 4 })])} />);
    const link = screen.getByRole("link", {
      name: "Download Document 1 (PDF, 4 bladen)",
    });
    expect(link).toHaveAttribute(
      "href",
      "https://cdn.sanity.io/files/abc/production/doc-1.pdf",
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveTextContent("Download");
  });

  it("renders an internal link in the intro as a link", () => {
    const withLink = card(1, {
      intro: [
        {
          _type: "block",
          _key: "i",
          style: "normal",
          markDefs: [{ _type: "link", _key: "l", href: "/hulp#sportongeval" }],
          children: [
            { _type: "span", _key: "a", text: "Meld het: ", marks: [] },
            { _type: "span", _key: "b", text: "zo doe je dat", marks: ["l"] },
          ],
        } as PortableTextBlock,
      ],
    });
    render(<DocumentGroup value={group([withLink])} />);
    expect(screen.getByRole("link", { name: "zo doe je dat" })).toHaveAttribute(
      "href",
      "/hulp#sportongeval",
    );
  });

  it("renders the extra content: subheading, bullets and a closing paragraph", () => {
    const extra = [
      block("h", "De ethische code", { style: "h4" }),
      block("p", "We volgen de code:"),
      block("b1", "Eerste punt", { listItem: "bullet", level: 1 }),
      block("b2", "Tweede punt", { listItem: "bullet", level: 1 }),
      block("after", "Loyaal zijn betekent veel."),
    ];
    render(<DocumentGroup value={group([card(1, { extra })])} />);
    expect(
      screen.getByRole("heading", { level: 4, name: "De ethische code" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(3); // card + 2 bullets
    expect(screen.getByText("Tweede punt")).toBeInTheDocument();
    expect(screen.getByText("Loyaal zijn betekent veel.")).toBeInTheDocument();
  });
});
