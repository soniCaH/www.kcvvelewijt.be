/**
 * The sponsors view with plain data (#3981, ADR 0003): no Sanity, no runtime.
 */
import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import type { ImageProps } from "next/image";
import type { Sponsor } from "@/components/sponsors";
import { SponsorsPageView } from "./view";

vi.mock("next/image", () => ({
  default: ({ alt, src, ...props }: ImageProps) => (
    <img alt={alt} src={typeof src === "string" ? src : ""} {...props} />
  ),
}));

const sponsor = (over: Partial<Sponsor>): Sponsor => ({
  id: "s",
  name: "S",
  logo: "",
  featured: false,
  ...over,
});

const jsonLd = (container: HTMLElement) =>
  [...container.querySelectorAll('script[type="application/ld+json"]')].map(
    (script) => JSON.parse(script.textContent ?? "") as unknown,
  );

describe("SponsorsPageView", () => {
  it("lists only the sponsors that link out in the ItemList JSON-LD", () => {
    const { container } = render(
      <SponsorsPageView
        sponsors={[
          sponsor({ id: "a", name: "Alfa", url: "https://alfa.example" }),
          sponsor({ id: "b", name: "Beta" }),
        ]}
      />,
    );
    expect(jsonLd(container)).toContainEqual(
      expect.objectContaining({
        "@type": "ItemList",
        itemListElement: [
          expect.objectContaining({
            name: "Alfa",
            url: "https://alfa.example",
          }),
        ],
      }),
    );
  });

  it("has no ItemList when no sponsor links out, and keeps the breadcrumb", () => {
    const { container } = render(
      <SponsorsPageView sponsors={[sponsor({ name: "Beta" })]} />,
    );
    const types = jsonLd(container).map(
      (data) => (data as { "@type": string })["@type"],
    );
    expect(types).toEqual(["BreadcrumbList"]);
  });
});
