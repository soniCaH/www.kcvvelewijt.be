import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type { PortableTextBlock } from "@portabletext/react";
import { InfoBox } from "./InfoBox";

// `useLinkStatus` is Next.js's own seam (the nearest `<Link>`'s pending state): the one thing faked, so a tap
// can be pending. The real `<Link>` stays.
const useLinkStatus = vi.fn(() => ({ pending: false }));
vi.mock("next/link", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/link")>()),
  useLinkStatus: () => useLinkStatus(),
}));

const body = [
  {
    _type: "block",
    _key: "b",
    style: "normal",
    markDefs: [
      { _type: "link", _key: "m", href: "mailto:api@kcvvelewijt.be" },
      { _type: "link", _key: "h", href: "/hulp?categorie=gedrag#hulp" },
    ],
    children: [
      { _type: "span", _key: "1", text: "Aanspreekpunt:", marks: ["strong"] },
      { _type: "span", _key: "2", text: " mail naar ", marks: [] },
      { _type: "span", _key: "3", text: "api@kcvvelewijt.be", marks: ["m"] },
      { _type: "span", _key: "4", text: ". Wie is onze API? ", marks: [] },
      { _type: "span", _key: "5", text: "Hier vind je ze", marks: ["h"] },
    ],
  },
] as PortableTextBlock[];

describe("<InfoBox>", () => {
  it("is a region named by its large line", () => {
    render(
      <InfoBox
        value={{ headline: "Elk kind moet zich veilig voelen.", body }}
      />,
    );
    expect(
      screen.getByRole("region", {
        name: "Elk kind moet zich veilig voelen.",
      }),
    ).toBeInTheDocument();
  });

  it("makes links visible on the dark surface: underlined and not the text colour", () => {
    render(<InfoBox value={{ headline: "Kop", body }} />);
    for (const name of ["api@kcvvelewijt.be", "Hier vind je ze"]) {
      const link = screen.getByRole("link", { name });
      expect(link.className).toContain("underline");
      expect(link.className).toContain("text-warm");
      expect(link.className).not.toContain("prose-link");
    }
    expect(
      screen.getByRole("link", { name: "api@kcvvelewijt.be" }),
    ).toHaveAttribute("href", "mailto:api@kcvvelewijt.be");
    expect(
      screen.getByRole("link", { name: "Hier vind je ze" }),
    ).toHaveAttribute("href", "/hulp?categorie=gedrag#hulp");
  });

  it("shows the light pending dots on an internal link: the default ones vanish on the dark surface", () => {
    vi.useFakeTimers();
    useLinkStatus.mockReturnValue({ pending: true });
    try {
      render(<InfoBox value={{ headline: "Kop", body }} />);
      act(() => {
        vi.advanceTimersByTime(150);
      });
      const dots = screen.getByRole("status", { hidden: true });
      expect(dots.className).toContain("[--spinner-dot:var(--color-cream)]");
      expect(
        screen.getByRole("link", { name: /Hier vind je ze/ }),
      ).toContainElement(dots);
    } finally {
      useLinkStatus.mockReturnValue({ pending: false });
      vi.useRealTimers();
    }
  });

  it("announces an external link that opens a new tab, in the dark tone too", () => {
    const external = [
      {
        _type: "block",
        _key: "x",
        style: "normal",
        markDefs: [
          {
            _type: "link",
            _key: "e",
            href: "https://www.voetbalvlaanderen.be",
          },
        ],
        children: [
          {
            _type: "span",
            _key: "1",
            text: "Voetbal Vlaanderen",
            marks: ["e"],
          },
        ],
      },
    ] as PortableTextBlock[];
    render(<InfoBox value={{ headline: "Kop", body: external }} />);
    const link = screen.getByRole("link", { name: /Voetbal Vlaanderen/ });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveTextContent("(opent in een nieuw tabblad)");
  });

  it("keeps the words and drops the link when a link annotation has no href", () => {
    const noHref = [
      {
        _type: "block",
        _key: "n",
        style: "normal",
        markDefs: [{ _type: "link", _key: "e" }],
        children: [
          { _type: "span", _key: "1", text: "Zonder adres", marks: ["e"] },
        ],
      },
    ] as PortableTextBlock[];
    render(<InfoBox value={{ headline: "Kop", body: noHref }} />);
    expect(screen.getByText("Zonder adres")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("drops the link of an unsafe href and keeps the words", () => {
    const unsafe = [
      {
        _type: "block",
        _key: "u",
        style: "normal",
        markDefs: [{ _type: "link", _key: "e", href: "javascript:alert(1)" }],
        children: [
          { _type: "span", _key: "1", text: "Gevaarlijk", marks: ["e"] },
        ],
      },
    ] as PortableTextBlock[];
    render(<InfoBox value={{ headline: "Kop", body: unsafe }} />);
    expect(screen.getByText("Gevaarlijk")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it.each(["//evil.example/pad", "/\\evil.example/pad", "/\tevil.example"])(
    "drops the link of the off-site path %j: a route is not protocol-relative",
    (href) => {
      const offSite = [
        {
          _type: "block",
          _key: "o",
          style: "normal",
          markDefs: [{ _type: "link", _key: "e", href }],
          children: [
            { _type: "span", _key: "1", text: "Elders", marks: ["e"] },
          ],
        },
      ] as PortableTextBlock[];
      render(<InfoBox value={{ headline: "Kop", body: offSite }} />);
      expect(screen.getByText("Elders")).toBeInTheDocument();
      expect(screen.queryByRole("link")).not.toBeInTheDocument();
    },
  );

  it("shows the shield by default and none for icon 'none'", () => {
    const { container, rerender } = render(
      <InfoBox value={{ headline: "Kop" }} />,
    );
    expect(container.querySelector("svg")).not.toBeNull();
    rerender(<InfoBox value={{ headline: "Kop", icon: "none" }} />);
    expect(container.querySelector("svg")).toBeNull();
  });

  it("renders nothing without a headline", () => {
    const { container } = render(<InfoBox value={{ headline: "", body }} />);
    expect(container).toBeEmptyDOMElement();
  });
});
